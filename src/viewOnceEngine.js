'use strict';

const fs = require('fs');
const path = require('path');
const {
    downloadMediaMessage,
    downloadContentFromMessage,
    normalizeMessageContent,
    getContentType
} = require('@whiskeysockets/baileys');
const {
    unwrapMessage: helperUnwrap,
    resolveSenderDigits
} = require('./mediaHelper');

const CACHE_DIR = path.join(__dirname, '..', 'tmp', 'viewonce');
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_RAW_ENTRIES = 150;
const MAX_MEDIA_RAM_ENTRIES = 25;
const MAX_MEDIA_TOTAL_ENTRIES = 80;
const MAX_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB cap
const MAX_FORWARDED_IDS = 300;
const RETRY_DELAYS_MS = [0, 1500];

const SILENT_LOGGER = {
    level: 'silent',
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    trace: () => {},
    child: () => SILENT_LOGGER
};

const WRAPPER_KEYS = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'deviceSentMessage',
    'associatedChildMessage',
    'editedMessage',
    'botInvokeMessage',
    'groupStatusMessage',
    'groupStatusMessageV2'
];

const MEDIA_SPECS = [
    { key: 'imageMessage', mediaType: 'image', dlType: 'image', defaultMime: 'image/jpeg' },
    { key: 'videoMessage', mediaType: 'video', dlType: 'video', defaultMime: 'video/mp4' },
    { key: 'audioMessage', mediaType: 'audio', dlType: 'audio', defaultMime: 'audio/ogg; codecs=opus' },
    { key: 'documentMessage', mediaType: 'document', dlType: 'document', defaultMime: 'application/octet-stream' }
];

const rawStore = new Map();
const mediaCache = new Map();
const processedForwardIds = new Map();
const inFlightIds = new Set();

const vvStats = {
    detected: 0,
    unavailableStubs: 0,
    cached: 0,
    autoForwarded: 0,
    resolvedByCmd: 0,
    downloadFailed: 0,
    forwardFailed: 0,
    lastCapturedAt: null,
    lastError: null
};

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function setBounded(map, key, val, maxSize, onEvict = null) {
    if (!key) return;
    if (map.has(key)) map.delete(key);
    while (map.size >= maxSize) {
        const oldestKey = map.keys().next().value;
        const oldestVal = map.get(oldestKey);
        map.delete(oldestKey);
        if (onEvict) {
            try { onEvict(oldestKey, oldestVal); } catch (_) {}
        }
    }
    map.set(key, val);
}

/**
 * Unwrap ephemeral, viewOnce, deviceSent, associatedChild, edited, and documentWithCaption layers.
 */
function inspectViewOnce(msgObj) {
    let cur = msgObj?.message || msgObj;
    let isViewOnce = false;
    const wrappers = [];

    for (let depth = 0; depth < 12; depth++) {
        if (!cur || typeof cur !== 'object') break;

        let matched = null;
        for (const wKey of WRAPPER_KEYS) {
            if (cur[wKey]?.message) {
                matched = wKey;
                break;
            }
        }
        if (matched) {
            if (matched.startsWith('viewOnce')) isViewOnce = true;
            wrappers.push(matched);
            cur = cur[matched].message;
            continue;
        }
        if (cur.protocolMessage?.editedMessage) {
            wrappers.push('protocolMessage.editedMessage');
            cur = cur.protocolMessage.editedMessage;
            continue;
        }
        break;
    }

    if (cur && typeof normalizeMessageContent === 'function') {
        try {
            const cType = getContentType(cur);
            const hasKnownMedia = MEDIA_SPECS.some((s) => Boolean(cur[s.key]));
            if (!hasKnownMedia && cType && !['conversation', 'extendedTextMessage'].includes(cType)) {
                const norm = normalizeMessageContent(cur);
                if (norm && norm !== cur) cur = norm;
            }
        } catch (_) {}
    }

    if ((!cur || typeof cur !== 'object') && msgObj) {
        cur = helperUnwrap(msgObj);
    }

    if (cur && typeof cur === 'object') {
        for (const spec of MEDIA_SPECS) {
            if (cur[spec.key]?.viewOnce === true) {
                isViewOnce = true;
                break;
            }
        }
    }

    return { cur, isViewOnce, wrappers };
}

function extractMediaDetails(msgObj) {
    const { cur, isViewOnce, wrappers } = inspectViewOnce(msgObj);
    if (!cur || typeof cur !== 'object') return null;

    const cType = getContentType(cur);
    let spec = MEDIA_SPECS.find((s) => s.key === cType);
    if (!spec) spec = MEDIA_SPECS.find((s) => Boolean(cur[s.key]));
    if (!spec) return null;

    const node = cur[spec.key];
    if (!node || typeof node !== 'object') return null;

    return {
        mediaType: spec.mediaType,
        dlType: spec.dlType,
        mediaNode: node,
        unwrappedCur: cur,
        isViewOnce: isViewOnce || Boolean(node.viewOnce),
        wrappers,
        caption: node.caption || '',
        mimetype: node.mimetype || spec.defaultMime,
        ptt: Boolean(node.ptt),
        fileName: node.fileName || undefined,
        contextInfo: node.contextInfo || null
    };
}

async function streamToBuffer(stream) {
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        total += chunk.length;
        if (total > MAX_MEDIA_BYTES) return null;
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function downloadWithRetry(sock, msgKey, rawMsg, details) {
    const logger = (sock?.logger && typeof sock.logger.info === 'function') ? sock.logger : SILENT_LOGGER;
    const candidates = [];
    if (details?.unwrappedCur) candidates.push({ key: msgKey || {}, message: details.unwrappedCur });
    if (rawMsg && rawMsg !== details?.unwrappedCur) candidates.push({ key: msgKey || {}, message: rawMsg });

    for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt++) {
        if (RETRY_DELAYS_MS[attempt] > 0) await sleep(RETRY_DELAYS_MS[attempt]);

        for (const candidate of candidates) {
            try {
                const opts = { logger };
                if (typeof sock?.updateMediaMessage === 'function') {
                    opts.reuploadRequest = sock.updateMediaMessage;
                }
                const buf = await downloadMediaMessage(candidate, 'buffer', {}, opts);
                if (Buffer.isBuffer(buf) && buf.length > 0 && buf.length <= MAX_MEDIA_BYTES) {
                    return buf;
                }
            } catch (err) {
                vvStats.lastError = err?.message || String(err);
            }
        }

        if (details?.mediaNode && details?.dlType) {
            try {
                const stream = await downloadContentFromMessage(details.mediaNode, details.dlType);
                const buf = await streamToBuffer(stream);
                if (Buffer.isBuffer(buf) && buf.length > 0) return buf;
            } catch (err) {
                vvStats.lastError = err?.message || String(err);
            }
        }
    }
    return null;
}

function readCachedBuffer(entry) {
    if (!entry) return null;
    if (Buffer.isBuffer(entry.buffer) && entry.buffer.length > 0) return entry.buffer;
    if (entry.filePath && fs.existsSync(entry.filePath)) {
        try {
            const buf = fs.readFileSync(entry.filePath);
            if (buf && buf.length > 0) return buf;
        } catch (_) {}
    }
    return null;
}

function storeMediaEntry(msgId, entry) {
    setBounded(mediaCache, msgId, entry, MAX_MEDIA_TOTAL_ENTRIES, (_oldKey, oldVal) => {
        if (oldVal?.filePath) {
            try { fs.unlinkSync(oldVal.filePath); } catch (_) {}
        }
    });

    // Cap in-memory buffers to MAX_MEDIA_RAM_ENTRIES to protect 512MB container dynos
    let ramCount = 0;
    const keysNewestFirst = Array.from(mediaCache.keys()).reverse();
    for (const k of keysNewestFirst) {
        const item = mediaCache.get(k);
        if (!item?.buffer) continue;
        ramCount++;
        if (ramCount > MAX_MEDIA_RAM_ENTRIES && item.filePath && fs.existsSync(item.filePath)) {
            item.buffer = null;
        }
    }
}

function cleanupExpiredCache() {
    const now = Date.now();
    for (const [id, item] of mediaCache.entries()) {
        if (!item || (now - item.timestamp) > CACHE_TTL_MS) {
            mediaCache.delete(id);
            if (item?.filePath) {
                try { fs.unlinkSync(item.filePath); } catch (_) {}
            }
        }
    }
    for (const [id, item] of rawStore.entries()) {
        if (!item || (now - item.timestamp) > CACHE_TTL_MS) rawStore.delete(id);
    }
    for (const [id, ts] of processedForwardIds.entries()) {
        if ((now - ts) > CACHE_TTL_MS) processedForwardIds.delete(id);
    }
    try {
        if (fs.existsSync(CACHE_DIR)) {
            for (const f of fs.readdirSync(CACHE_DIR)) {
                const fp = path.join(CACHE_DIR, f);
                try {
                    if ((now - fs.statSync(fp).mtimeMs) > CACHE_TTL_MS) fs.unlinkSync(fp);
                } catch (_) {}
            }
        }
    } catch (_) {}
}

/**
 * Intercept every incoming / updated message:
 * - Buffers raw payload into FIFO rawStore for Signal retries & quoted `.vv` recovery
 * - Captures View-Once media immediately and delivers cleanly to owner Self-Chat (`botPn`)
 */
async function processIncomingViewOnce(sock, msg, opts = {}) {
    try {
        const isUnavailableStub = Boolean(
            msg?.key?.isViewOnce ||
            (Array.isArray(msg?.messageStubParameters) && msg.messageStubParameters.includes('view_once_unavailable'))
        );
        if (!msg?.message) {
            if (isUnavailableStub && msg?.key?.id) {
                vvStats.unavailableStubs += 1;
                vvStats.lastError = 'view_once_unavailable_fanout (WhatsApp withheld media from companion)';
            }
            return false;
        }
        if (!msg?.key?.id) return false;
        const msgId = msg.key.id;

        setBounded(rawStore, msgId, {
            message: msg.message,
            key: msg.key,
            pushName: msg.pushName || 'User',
            timestamp: Date.now()
        }, MAX_RAW_ENTRIES);

        const { isViewOnce } = inspectViewOnce(msg.message);
        if (!isViewOnce) return false;

        const details = extractMediaDetails(msg.message);
        if (!details) return false;

        if (inFlightIds.has(msgId)) return false;
        inFlightIds.add(msgId);

        try {
            let cachedItem = mediaCache.get(msgId) || null;
            if (!cachedItem || !readCachedBuffer(cachedItem)) {
                vvStats.detected += 1;
                const buf = await downloadWithRetry(sock, msg.key, msg.message, details);
                if (!buf || buf.length === 0) {
                    vvStats.downloadFailed += 1;
                    return false;
                }

                let filePath = null;
                try {
                    fs.mkdirSync(CACHE_DIR, { recursive: true });
                    const ext = details.mediaType === 'image' ? 'jpg'
                        : details.mediaType === 'video' ? 'mp4'
                        : details.mediaType === 'audio' ? 'ogg'
                        : 'bin';
                    const safeId = msgId.replace(/[^a-zA-Z0-9_-]/g, '');
                    filePath = path.join(CACHE_DIR, `${safeId}.${ext}`);
                    fs.writeFileSync(filePath, buf);
                } catch (_) {}

                cachedItem = {
                    buffer: buf,
                    filePath,
                    mediaType: details.mediaType,
                    mimetype: details.mimetype,
                    caption: details.caption,
                    ptt: details.ptt,
                    fileName: details.fileName,
                    pushName: msg.pushName || 'User',
                    timestamp: Date.now()
                };
                storeMediaEntry(msgId, cachedItem);
                vvStats.cached += 1;
                vvStats.lastCapturedAt = new Date().toISOString();
            }

            const shouldAutoVV = opts.autovv !== false;
            const targetPn = opts.botPn;
            if (!shouldAutoVV || msg.key.fromMe || !targetPn || processedForwardIds.has(msgId)) {
                return true;
            }

            const buffer = readCachedBuffer(cachedItem);
            if (!buffer) return false;

            const senderDigits = await resolveSenderDigits(sock, msg).catch(() => '') || 'Unknown';
            const fromJid = String(msg.key.remoteJid || '');
            const isGroup = fromJid.endsWith('@g.us');
            const lines = [
                '🔓 *AUTO VIEW-ONCE SAVED*',
                `👤 *From:* +${senderDigits}${cachedItem.pushName && cachedItem.pushName !== 'User' ? ` (${cachedItem.pushName})` : ''}`,
                `📍 *Source:* ${isGroup ? 'Group Chat' : 'Private Chat'}`
            ];
            if (cachedItem.caption) lines.push(`📝 *Caption:* ${cachedItem.caption}`);
            const voCap = lines.join('\n');

            // skipChannelCard keeps self-chat clean and avoids newsletter-card delivery issues
            let payload;
            if (cachedItem.mediaType === 'image') {
                payload = { image: buffer, caption: voCap, skipChannelCard: true };
            } else if (cachedItem.mediaType === 'video') {
                payload = { video: buffer, caption: voCap, skipChannelCard: true };
            } else if (cachedItem.mediaType === 'audio') {
                payload = {
                    audio: buffer,
                    mimetype: cachedItem.mimetype || 'audio/mp4',
                    ptt: Boolean(cachedItem.ptt),
                    skipChannelCard: true
                };
            } else {
                payload = {
                    document: buffer,
                    mimetype: cachedItem.mimetype || 'application/octet-stream',
                    fileName: cachedItem.fileName || `viewonce_${Date.now()}.bin`,
                    caption: voCap,
                    skipChannelCard: true
                };
            }

            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    await sock.sendMessage(targetPn, payload);
                    if (cachedItem.mediaType === 'audio') {
                        await sock.sendMessage(targetPn, { text: voCap, skipChannelCard: true }).catch(() => {});
                    }
                    setBounded(processedForwardIds, msgId, Date.now(), MAX_FORWARDED_IDS);
                    vvStats.autoForwarded += 1;
                    return true;
                } catch (sendErr) {
                    vvStats.lastError = sendErr?.message || String(sendErr);
                    if (attempt === 0) await sleep(1200);
                }
            }
            vvStats.forwardFailed += 1;
            return false;
        } finally {
            inFlightIds.delete(msgId);
        }
    } catch (err) {
        vvStats.lastError = err?.message || String(err);
        return false;
    }
}

/**
 * Multi-tier resolver for `.vv` replies:
 * 1) Pre-captured RAM/disk mediaCache by stanzaId
 * 2) Raw pre-arrival rawStore by stanzaId
 * 3) Quoted payload unwrap + reupload-aware download
 */
async function resolveQuotedViewOnce(sock, { quotedMsg, stanzaId, from, participant } = {}) {
    if (stanzaId && mediaCache.has(stanzaId)) {
        const item = mediaCache.get(stanzaId);
        const buf = readCachedBuffer(item);
        if (buf && buf.length > 0) {
            vvStats.resolvedByCmd += 1;
            return {
                buffer: buf,
                mediaType: item.mediaType,
                mimetype: item.mimetype,
                caption: item.caption,
                ptt: Boolean(item.ptt),
                fileName: item.fileName,
                source: item.buffer ? 'cache_ram' : 'cache_disk'
            };
        }
    }

    const rawEntry = stanzaId ? rawStore.get(stanzaId) : null;
    if (rawEntry?.message) {
        const rawDetails = extractMediaDetails(rawEntry.message);
        if (rawDetails) {
            const buf = await downloadWithRetry(sock, rawEntry.key, rawEntry.message, rawDetails);
            if (buf && buf.length > 0) {
                vvStats.resolvedByCmd += 1;
                return {
                    buffer: buf,
                    mediaType: rawDetails.mediaType,
                    mimetype: rawDetails.mimetype,
                    caption: rawDetails.caption,
                    ptt: rawDetails.ptt,
                    fileName: rawDetails.fileName,
                    source: 'raw_store'
                };
            }
        }
    }

    if (quotedMsg) {
        const qDetails = extractMediaDetails(quotedMsg);
        if (qDetails) {
            const qKey = { id: stanzaId, remoteJid: from, participant: participant || qDetails.contextInfo?.participant };
            const buf = await downloadWithRetry(sock, qKey, quotedMsg, qDetails);
            if (buf && buf.length > 0) {
                vvStats.resolvedByCmd += 1;
                return {
                    buffer: buf,
                    mediaType: qDetails.mediaType,
                    mimetype: qDetails.mimetype,
                    caption: qDetails.caption,
                    ptt: qDetails.ptt,
                    fileName: qDetails.fileName,
                    source: 'quoted'
                };
            }
        }
    }

    return null;
}

function getRawMessage(id) {
    if (!id) return undefined;
    return rawStore.get(id)?.message;
}

function getStats() {
    return {
        ...vvStats,
        mediaCacheSize: mediaCache.size,
        rawStoreSize: rawStore.size,
        forwardedCount: processedForwardIds.size
    };
}

const cleanupTimer = setInterval(cleanupExpiredCache, 20 * 60 * 1000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

module.exports = {
    processIncomingViewOnce,
    resolveQuotedViewOnce,
    inspectViewOnce,
    extractMediaDetails,
    getRawMessage,
    cleanupExpiredCache,
    getStats
};
