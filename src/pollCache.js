'use strict';

/**
 * Shared Poll Cache & Cloud Store for SIGMA Mini Bot
 * Caches Channel Polls + In-Chat Poll secrets across restarts, history sync, and cluster lookups.
 */

const pollMap = new Map();
let mongoGetter = null;

function setMongoGetter(fn) {
    if (typeof fn === 'function') mongoGetter = fn;
}

function extractPollFromMessage(m, depth = 0) {
    if (!m || typeof m !== 'object' || depth > 5) return null;
    const cands = [
        m.pollCreationMessage,
        m.pollCreationMessageV2,
        m.pollCreationMessageV3,
        m.pollCreationMessageV5,
        m.pollCreationMessageV4?.message?.pollCreationMessage,
        m.pollCreationMessageV4?.message?.pollCreationMessageV2,
        m.pollCreationMessageV4?.message?.pollCreationMessageV3,
        m.pollCreationMessageV4?.message?.pollCreationMessageV5,
        m.pollCreationOptionImageMessage?.message?.pollCreationMessage,
        m.pollCreationOptionImageMessage?.message?.pollCreationMessageV3,
        m.pollResultSnapshotMessage,
        m.pollResultSnapshotMessageV3,
        m.pollCreationMessageV4?.message?.pollResultSnapshotMessage,
        m.pollCreationMessageV4?.message?.pollResultSnapshotMessageV3
    ];
    for (const c of cands) {
        const raw = c?.options || c?.pollVotes;
        if (Array.isArray(raw) && raw.length > 0) {
            const options = raw.map((o) => (typeof o === 'string' ? o : (o?.optionName || ''))).filter(Boolean);
            if (options.length > 0) {
                return { name: c.name || 'Poll', options };
            }
        }
    }
    const wrappers = [
        m.ephemeralMessage?.message,
        m.viewOnceMessage?.message,
        m.viewOnceMessageV2?.message,
        m.documentWithCaptionMessage?.message,
        m.editedMessage?.message,
        m.associatedChildMessage?.message,
        m.pollCreationMessageV4?.message,
        m.message
    ];
    for (const w of wrappers) {
        if (w && typeof w === 'object' && w !== m) {
            const r = extractPollFromMessage(w, depth + 1);
            if (r) return r;
        }
    }
    return null;
}

function extractMessageSecretDeep(m, depth = 0) {
    if (!m || typeof m !== 'object' || depth > 6) return null;
    const directCandidates = [
        m.messageContextInfo?.messageSecret,
        m.pollCreationMessage?.messageContextInfo?.messageSecret,
        m.pollCreationMessageV2?.messageContextInfo?.messageSecret,
        m.pollCreationMessageV3?.messageContextInfo?.messageSecret,
        m.pollCreationMessageV4?.messageContextInfo?.messageSecret,
        m.pollCreationMessageV5?.messageContextInfo?.messageSecret,
        m.pollResultSnapshotMessage?.messageContextInfo?.messageSecret,
        m.pollResultSnapshotMessageV3?.messageContextInfo?.messageSecret
    ];
    for (const cand of directCandidates) {
        if (cand && (Buffer.isBuffer(cand) || cand instanceof Uint8Array || Array.isArray(cand) || typeof cand === 'string')) {
            try {
                const buf = Buffer.isBuffer(cand)
                    ? cand
                    : (typeof cand === 'string' ? Buffer.from(cand, 'base64') : Buffer.from(cand));
                if (buf.length >= 16) return buf;
            } catch (_) {}
        }
    }
    const wrappers = [
        m.ephemeralMessage?.message,
        m.viewOnceMessage?.message,
        m.viewOnceMessageV2?.message,
        m.documentWithCaptionMessage?.message,
        m.editedMessage?.message,
        m.associatedChildMessage?.message,
        m.pollCreationMessageV4?.message,
        m.quotedMessage,
        m.message
    ];
    for (const w of wrappers) {
        if (w && typeof w === 'object' && w !== m) {
            const found = extractMessageSecretDeep(w, depth + 1);
            if (found) return found;
        }
    }
    return null;
}

function capMemory(record) {
    const keys = [];
    if (record.remoteJid && record.serverId) keys.push(`${record.remoteJid}/${record.serverId}`);
    if (record.remoteJid && record.id) keys.push(`${record.remoteJid}/${record.id}`);
    if (record.id) keys.push(String(record.id));
    if (record.serverId && !record.remoteJid) keys.push(String(record.serverId));
    for (const k of keys) {
        pollMap.set(k, record);
    }
    if (pollMap.size > 1200) {
        const dropCount = pollMap.size - 1000;
        let i = 0;
        for (const k of pollMap.keys()) {
            pollMap.delete(k);
            if (++i >= dropCount) break;
        }
    }
}

async function upsertMongo(record) {
    if (!mongoGetter || !record) return;
    try {
        const db = await mongoGetter();
        if (!db) return;
        const primaryKey = (record.remoteJid && record.serverId)
            ? `${record.remoteJid}/${record.serverId}`
            : (record.remoteJid && record.id ? `${record.remoteJid}/${record.id}` : String(record.id || record.serverId));
        if (!primaryKey) return;
        await db.collection('sigma_polls').updateOne(
            { _id: primaryKey },
            { $set: { ...record, _id: primaryKey } },
            { upsert: true }
        );
    } catch (_) {}
}

function registerPoll(id, data = {}) {
    if (!id || !data) return null;
    const remoteJid = data.remoteJid || null;
    const serverId = data.serverId
        ? String(data.serverId)
        : ((String(remoteJid || '').endsWith('@newsletter') || /^\d+$/.test(String(id))) ? String(id) : null);
    let secretBase64 = data.secretBase64 || null;
    if (!secretBase64 && data.secret) {
        secretBase64 = Buffer.isBuffer(data.secret)
            ? data.secret.toString('base64')
            : Buffer.from(data.secret).toString('base64');
    }
    const existing = getPollSync(id, remoteJid);
    if (!secretBase64 && existing?.secretBase64) secretBase64 = existing.secretBase64;
    const record = {
        id: String(id),
        serverId,
        remoteJid,
        participant: data.participant || existing?.participant || null,
        name: data.name || existing?.name || 'Poll',
        options: (Array.isArray(data.options) && data.options.length > 0) ? data.options : (existing?.options || []),
        secretBase64,
        timestamp: Date.now()
    };
    if (!record.options.length && !record.secretBase64) return null;
    capMemory(record);
    void upsertMongo(record);
    return record;
}

function savePollFromMessage(msg) {
    if (!msg || !msg.message || !msg.key) return null;
    const extracted = extractPollFromMessage(msg.message);
    if (!extracted?.options?.length) return null;
    const isNewsletter = String(msg.key.remoteJid || '').endsWith('@newsletter');
    const serverId = msg.key.server_id
        || msg.server_id
        || msg.messageServerId
        || msg.newsletterServerId
        || (isNewsletter && /^\d+$/.test(String(msg.key.id || '')) ? String(msg.key.id) : null);
    const msgId = msg.key.id || (serverId ? String(serverId) : null);
    if (!msgId) return null;
    const secret = extractMessageSecretDeep(msg.message);
    return registerPoll(msgId, {
        serverId,
        remoteJid: msg.key.remoteJid,
        participant: msg.key.participant || msg.participant || msg.key.remoteJid,
        name: extracted.name,
        options: extracted.options,
        secret
    });
}

function getPollSync(pollId, jid = null) {
    if (!pollId) return null;
    const key = String(pollId);
    let rec = jid ? pollMap.get(`${jid}/${key}`) : null;
    if (!rec) {
        const fb = pollMap.get(key);
        if (fb && (!jid || !fb.remoteJid || fb.remoteJid === jid)) rec = fb;
    }
    if (!rec) return null;
    return {
        ...rec,
        secret: rec.secretBase64 ? Buffer.from(rec.secretBase64, 'base64') : null
    };
}

async function getPollAsync(pollId, jid = null) {
    const local = getPollSync(pollId, jid);
    const needsSecret = Boolean(jid && !String(jid).endsWith('@newsletter') && !local?.secret);
    if (local && !needsSecret && Array.isArray(local.options) && local.options.length > 0) {
        return local;
    }
    if (!mongoGetter || !pollId) return local;
    try {
        const db = await Promise.race([mongoGetter(), new Promise((r) => setTimeout(() => r(null), 2500))]);
        if (!db) return local;
        const sid = String(pollId);
        const query = jid
            ? { $or: [{ _id: `${jid}/${sid}` }, { remoteJid: jid, serverId: sid }, { remoteJid: jid, id: sid }, { id: sid }] }
            : { $or: [{ _id: sid }, { serverId: sid }, { id: sid }] };

        // Check Mini Bot's sigma_polls first, then shared Main Bot saqib_polls if present in same DB
        for (const colName of ['sigma_polls', 'saqib_polls']) {
            const doc = await Promise.race([
                db.collection(colName).findOne(query),
                new Promise((r) => setTimeout(() => r(null), 2500))
            ]).catch(() => null);
            if (doc && (Array.isArray(doc.options) && doc.options.length > 0 || doc.secretBase64)) {
                capMemory(doc);
                return {
                    ...doc,
                    secret: doc.secretBase64 ? Buffer.from(doc.secretBase64, 'base64') : null
                };
            }
        }
    } catch (_) {}
    return local;
}

module.exports = {
    setMongoGetter,
    extractPollFromMessage,
    extractMessageSecretDeep,
    savePollFromMessage,
    registerPoll,
    getPollSync,
    getPollAsync
};
