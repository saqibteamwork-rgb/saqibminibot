'use strict';

/**
 * SIGMA MD :: Scalable Cross-Bot Cluster Mesh Engine
 * ============================================================================
 * Connects Main Bot Cluster (50 servers: Railway + Heroku s1..s50) and
 * Mini Bot Cluster (ready for 40+ scalable Mini Bot servers via env/Mongo/JSON).
 * Supports bi-directional sync: chfollow, chunfollow, chreact, chvote,
 * sync_auto_follow (.afc), sync_channel_arc (.arc), and 40-node discovery.
 * ============================================================================
 */

const crypto = require('crypto');
const configStore = require('./configStore');
const pollCache = require('./pollCache');
const boostManager = require('./boostManager');
const {
    httpClient,
    isSafePublicHttpUrl,
    getSubscribedChannels,
    sleep,
    withTimeout,
    safeUpdateBlockStatus,
    isTargetInBlocklist
} = require('./mediaHelper');

const LEGACY_LEAKED_CLUSTER_SECRET = 'saqib_cluster_secure_mesh_2026';
const DEFAULT_ROTATED_CLUSTER_SECRET = 'sigma_mesh_2026_7bfcb2d8488b98db67950d902acb5c4337a17c8717fe8d1e';
const _envClusterSecret = String(process.env.CLUSTER_SECRET || '').trim();
const CLUSTER_SECRET = (_envClusterSecret && _envClusterSecret !== LEGACY_LEAKED_CLUSTER_SECRET)
    ? _envClusterSecret
    : DEFAULT_ROTATED_CLUSTER_SECRET;

function getClusterSecretCandidates() {
    const raw = [
        process.env.CLUSTER_SECRET,
        process.env.MESH_CLUSTER_SECRET,
        process.env.WORKER_CLUSTER_SECRET,
        DEFAULT_ROTATED_CLUSTER_SECRET,
        ...(process.env.DISABLE_LEGACY_CLUSTER_SECRET === 'true' ? [] : [LEGACY_LEAKED_CLUSTER_SECRET])
    ];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const clean = String(item || '').trim();
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
        }
    }
    return out;
}

function timingSafeSecretMatch(provided, expected) {
    const a = crypto.createHash('sha256').update(String(provided || ''), 'utf8').digest();
    const b = crypto.createHash('sha256').update(String(expected || ''), 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
}

function verifyClusterSecret(candidate) {
    const provided = String(candidate || '').trim();
    if (!provided) return false;
    let matched = false;
    for (const expected of getClusterSecretCandidates()) {
        if (timingSafeSecretMatch(provided, expected)) {
            matched = true;
        }
    }
    return matched;
}

async function postMeshActionWithFallback(url, bodyObj, timeoutMs = 10000) {
    const secrets = getClusterSecretCandidates();
    let lastErr = null;
    for (const secret of secrets) {
        try {
            return await httpClient.post(
                url,
                { ...bodyObj, secret },
                {
                    timeout: timeoutMs,
                    headers: {
                        'x-cluster-secret': secret,
                        'Content-Type': 'application/json'
                    }
                }
            );
        } catch (err) {
            lastErr = err;
            if (err?.response?.status === 401) {
                continue;
            }
            throw err;
        }
    }
    throw lastErr || new Error('Cluster authentication failed');
}

// 50 Main Bot Cluster Servers (Heroku + Railway Hub)
const MAIN_BOT_URLS = [
    'https://web-production-08da5300.up.railway.app',
    'https://saqib-server-1-076e22a3c590.herokuapp.com',
    'https://saqib-server-2-ba7c1c44b953.herokuapp.com',
    'https://saqib-server-3-6be94add51c8.herokuapp.com',
    'https://saqib-server-4-2069ebd9efe7.herokuapp.com',
    'https://saqib-server-5-74e64d27b738.herokuapp.com',
    'https://saqib-server-6-c681c6cf3155.herokuapp.com',
    'https://saqib-server-7-38c5c030e868.herokuapp.com',
    'https://saqib-server-8-67021ca4cc3b.herokuapp.com',
    'https://saqib-server-9-a1e3c4804035.herokuapp.com',
    'https://saqib-server-10-ebeae0491828.herokuapp.com',
    'https://saqib-server-11-428da77dc774.herokuapp.com',
    'https://saqib-server-12-00303297f90d.herokuapp.com',
    'https://saqib-server-13-0798ba283923.herokuapp.com',
    'https://saqib-server-14-7a2aafbd1fcd.herokuapp.com',
    'https://saqib-server-15-85234f0d0793.herokuapp.com',
    'https://saqib-server-16-5beb914bb143.herokuapp.com',
    'https://saqib-server-17-be31946231ec.herokuapp.com',
    'https://saqib-server-18-5c8f32ef102e.herokuapp.com',
    'https://saqib-server-19-18e32993a928.herokuapp.com',
    'https://saqib-server-20-51a4d128fadb.herokuapp.com',
    'https://saqib-server-21-72dc25f40eb6.herokuapp.com',
    'https://saqib-server-22-af007a70efd4.herokuapp.com',
    'https://saqib-server-23-e5a47f8c76a4.herokuapp.com',
    'https://saqib-server-24-d0648e0e711e.herokuapp.com',
    'https://saqib-server-25-994b525913ea.herokuapp.com',
    'https://saqib-server-26-0298d6fb9d92.herokuapp.com',
    'https://saqib-server-27-acde16db7ea6.herokuapp.com',
    'https://saqib-server-28-08d52bcc6b53.herokuapp.com',
    'https://saqib-server-29-bdbe918ba16c.herokuapp.com',
    'https://saqib-server-30-a8d16a8c7046.herokuapp.com',
    'https://saqib-server-31-2cfc069343be.herokuapp.com',
    'https://saqib-server-32-5ec4794e40eb.herokuapp.com',
    'https://saqib-server-33-705630411009.herokuapp.com',
    'https://saqib-server-34-d80ebb0df762.herokuapp.com',
    'https://saqib-server-35-9e299fe54c66.herokuapp.com',
    'https://saqib-server-36-d215b4ed2a16.herokuapp.com',
    'https://saqib-server-37-42a417780c52.herokuapp.com',
    'https://saqib-server-38-882405e78b53.herokuapp.com',
    'https://saqib-server-39-4b0cf85b22d2.herokuapp.com',
    'https://saqib-server-40-806a3c0f04c7.herokuapp.com',
    'https://saqib-server-41-86cceb9f1960.herokuapp.com',
    'https://saqib-server-42-ceb48199e846.herokuapp.com',
    'https://saqib-server-43-03a75158d50f.herokuapp.com',
    'https://saqib-server-44-247c9808fbc9.herokuapp.com',
    'https://saqib-server-45-f089a8f09ab6.herokuapp.com',
    'https://saqib-server-46-4c9193e68434.herokuapp.com',
    'https://saqib-server-47-956e07b4de89.herokuapp.com',
    'https://saqib-server-48-626e8043ca8c.herokuapp.com',
    'https://saqib-server-49-e6e4cc9b4cb4.herokuapp.com',
    'https://saqib-server-50-5bf3a7f03ccb.herokuapp.com',
    'https://saqib-server-51-09303cac3611.herokuapp.com',
    'https://saqib-server-52-275b2e44dc85.herokuapp.com',
    'https://saqib-server-53-76f8d930663f.herokuapp.com',
    'https://saqib-server-54-74039a639101.herokuapp.com',
    'https://saqib-server-55-68474404513f.herokuapp.com',
    'https://saqib-server-56-1ab55b46be9a.herokuapp.com',
    'https://saqib-server-57-cdfe52234d8c.herokuapp.com',
    'https://saqib-server-58-4be4ad3cb792.herokuapp.com',
    'https://saqib-server-59-0154eb21c88c.herokuapp.com',
    'https://saqib-server-60-f67d0cffce0b.herokuapp.com'
];

// Primary seeded Mini Bot servers (scales cleanly to 120+ via MINI_CLUSTER_NODES env & Mongo/configStore)
const DEFAULT_MINI_URLS = [
    'https://saqib-mini-1-3a919f476575.herokuapp.com',
    'https://saqib-mini-2-6449ffb53a04.herokuapp.com',
    'https://saqib-mini-3-c540db8ae8f4.herokuapp.com',
    'https://saqib-mini-4-0e8047646612.herokuapp.com',
    'https://saqib-mini-5-84b97d038858.herokuapp.com',
    'https://saqib-mini-6-930ca575b43a.herokuapp.com',
    'https://saqib-mini-7-313ddcd8cf99.herokuapp.com',
    'https://saqib-mini-8-75014adacb2a.herokuapp.com',
    'https://saqib-mini-9-ef0692a2d78d.herokuapp.com',
    'https://saqib-mini-10-1ea9f9e292e3.herokuapp.com',
    'https://saqib-mini-11-6e3172329dff.herokuapp.com',
    'https://saqib-mini-12-40af462c9eb4.herokuapp.com',
    'https://saqib-mini-13-077bba38e565.herokuapp.com',
    'https://saqib-mini-14-111844f3f29b.herokuapp.com',
    'https://saqib-mini-15-ea36a368d247.herokuapp.com',
    'https://saqib-mini-16-f351f27b05ef.herokuapp.com',
    'https://saqib-mini-17-41bec4786ff6.herokuapp.com',
    'https://saqib-mini-18-cb7f4d01d40c.herokuapp.com',
    'https://saqib-mini-19-c4f4c85ab670.herokuapp.com',
    'https://saqib-mini-20-e4326e6fba71.herokuapp.com'
];

let detectedSelfUrl = null;
const recentDispatches = new Map();
const reactedArcPosts = new Set();

function normalizeBaseUrl(raw) {
    const valid = isSafePublicHttpUrl(raw);
    return valid ? valid.replace(/\/+$/, '') : null;
}

function setDetectedSelfUrl(url) {
    const clean = normalizeBaseUrl(url);
    if (!clean || clean === detectedSelfUrl) return false;
    detectedSelfUrl = clean;
    return true;
}

function getSelfUrl() {
    if (detectedSelfUrl) return detectedSelfUrl;
    const envApp = process.env.APP_URL || (process.env.HEROKU_APP_NAME ? `https://${process.env.HEROKU_APP_NAME}.herokuapp.com` : '');
    return normalizeBaseUrl(envApp);
}

function parseEnvMiniNodes() {
    const raw = String(process.env.MINI_CLUSTER_NODES || process.env.MINI_NODE_URLS || '').trim();
    if (!raw) return [];
    let items = [];
    if (raw.startsWith('[')) {
        try { items = JSON.parse(raw); } catch (_) { items = []; }
    } else {
        items = raw.split(/[\s,;]+/).filter(Boolean);
    }
    return items.map(normalizeBaseUrl).filter(Boolean);
}

function getMiniNodes(includeSelf = true) {
    const cfg = configStore.getConfig();
    const self = getSelfUrl();
    const set = new Set([
        ...DEFAULT_MINI_URLS.map(normalizeBaseUrl),
        ...parseEnvMiniNodes(),
        ...(Array.isArray(cfg.miniClusterNodes) ? cfg.miniClusterNodes.map(normalizeBaseUrl) : [])
    ].filter(Boolean));
    if (self && includeSelf) set.add(self);
    if (!includeSelf && self) set.delete(self);
    return Array.from(set).slice(0, 200);
}

function registerMiniNode(url) {
    const clean = normalizeBaseUrl(url);
    if (!clean) return false;
    const cfg = configStore.getConfig();
    const list = Array.isArray(cfg.miniClusterNodes) ? [...cfg.miniClusterNodes] : [];
    if (!list.includes(clean)) {
        list.push(clean);
        configStore.updateConfig({ miniClusterNodes: list.slice(-180) });
        return true;
    }
    return false;
}

function removeMiniNode(url) {
    const clean = String(url || '').trim().toLowerCase().replace(/\/+$/, '');
    if (!clean) return false;
    const cfg = configStore.getConfig();
    const list = Array.isArray(cfg.miniClusterNodes) ? cfg.miniClusterNodes : [];
    const next = list.filter((u) => !u.toLowerCase().includes(clean));
    if (next.length !== list.length) {
        configStore.updateConfig({ miniClusterNodes: next });
        return true;
    }
    return false;
}

function getAllMeshTargets(includeSelf = false) {
    const self = getSelfUrl();
    const set = new Set([
        ...MAIN_BOT_URLS.map(normalizeBaseUrl),
        ...getMiniNodes(includeSelf)
    ].filter(Boolean));
    if (!includeSelf && self) set.delete(self);
    return Array.from(set);
}

function markDedup(key, ttlMs = 12000) {
    if (!key) return false;
    const now = Date.now();
    for (const [k, ts] of recentDispatches.entries()) {
        if (now - ts > ttlMs) recentDispatches.delete(k);
    }
    if (recentDispatches.has(key)) return true;
    if (recentDispatches.size >= 250) recentDispatches.delete(recentDispatches.keys().next().value);
    recentDispatches.set(key, now);
    return false;
}

async function broadcastToAllClusters(action, payload = {}, options = {}) {
    if (action === 'chreact' || action === 'chvote') {
        const dedupKey = `${action}:${payload?.jid || payload?.code || ''}:${payload?.serverId || ''}:${payload?.optHashHex || ''}`;
        if (markDedup(dedupKey, 12000)) return [];
    }
    const isGroupBulk = (action === 'gcjoin' || action === 'gcleave');
    const targets = options.miniOnly ? getMiniNodes(false) : getAllMeshTargets(false);
    const timeoutMs = isGroupBulk ? 25000 : 12000;
    const self = getSelfUrl() || 'sigmamini';
    const BATCH_SIZE = isGroupBulk ? 10 : 50;
    const results = [];

    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const batch = targets.slice(i, i + BATCH_SIZE);
        const batchRes = await Promise.allSettled(batch.map((baseUrl, idxInBatch) =>
            postMeshActionWithFallback(`${baseUrl}/api/cluster-action`, {
                action,
                fromNode: self,
                payload: isGroupBulk ? { ...payload, staggerMs: idxInBatch * 650 + Math.floor(Math.random() * 800) } : payload,
                timestamp: Date.now()
            }, timeoutMs).then((r) => ({ url: baseUrl, ok: true, data: r.data }))
              .catch((e) => ({ url: baseUrl, ok: false, error: e.message }))
        ));
        for (const r of batchRes) {
            results.push(r.value || { ok: false });
        }
        if (isGroupBulk && i + BATCH_SIZE < targets.length) {
            await sleep(2000);
        }
    }
    return results;
}

async function broadcastAllocatedToAllClusters(action, basePayload = {}, allocatedNodes = []) {
    const list = Array.isArray(allocatedNodes) ? allocatedNodes : [];
    if (!list.length) return [];
    const self = getSelfUrl() || 'sigmamini';
    const BATCH_SIZE = 50;
    const results = [];
    for (let i = 0; i < list.length; i += BATCH_SIZE) {
        const batch = list.slice(i, i + BATCH_SIZE);
        const batchRes = await Promise.allSettled(batch.map((item) =>
            postMeshActionWithFallback(`${String(item.url).replace(/\/+$/, '')}/api/cluster-action`, {
                action,
                fromNode: self,
                payload: {
                    ...basePayload,
                    count: Number(item.quota || 0),
                    durationMs: Number(item.durationMs || 0),
                    startOffsetMs: Number(item.startOffsetMs || 0)
                },
                timestamp: Date.now()
            }, 12000).then((r) => ({ url: item.url, ok: true, data: r.data }))
              .catch((e) => ({ url: item.url, ok: false, error: e.message }))
        ));
        for (const r of batchRes) {
            results.push(r.value || { ok: false });
        }
    }
    return results;
}

async function resolveFromClusters(action, payload, isValid) {
    const targets = getAllMeshTargets(false);
    return new Promise((resolve) => {
        let pending = targets.length;
        let done = false;
        if (!pending) return resolve(null);
        for (const baseUrl of targets) {
            postMeshActionWithFallback(`${baseUrl}/api/cluster-action`, {
                action,
                fromNode: getSelfUrl() || 'sigmamini',
                payload,
                timestamp: Date.now()
            }, 4500).then((res) => {
                if (!done && isValid(res?.data)) {
                    done = true;
                    resolve(res.data);
                }
            }).catch(() => {}).finally(() => {
                pending--;
                if (pending === 0 && !done) resolve(null);
            });
        }
    });
}

const resolvedChannelCache = new Map();

function clearChannelResolveCache() {
    const count = resolvedChannelCache.size;
    resolvedChannelCache.clear();
    return count;
}

/**
 * Resolves a WhatsApp channel invite code via local open sockets first,
 * falling back across the active Main Bot 49-server cluster even when Mini Bot has 0 paired numbers.
 */
async function resolveChannelViaMainMesh(code, localSocks = []) {
    const cleanCode = String(code || '').trim().replace(/^.*whatsapp\.com\/channel\//i, '').split(/[/?#\s]/)[0];
    if (!cleanCode) return null;

    const cached = resolvedChannelCache.get(cleanCode);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        return cached.data;
    }

    const activeSocks = (Array.isArray(localSocks) ? localSocks : [localSocks])
        .filter((s) => s && s.user && typeof s.newsletterMetadata === 'function');
    for (const s of activeSocks.slice(0, 3)) {
        try {
            const meta = await withTimeout(s.newsletterMetadata('invite', cleanCode), 4500, 'Resolve channel');
            if (meta?.id && /^\d+@newsletter$/.test(meta.id)) {
                const out = {
                    ok: true,
                    jid: meta.id,
                    name: meta.thread_metadata?.name?.text || meta.name || 'WhatsApp Channel',
                    subscribers: meta.thread_metadata?.subscribers_count ?? meta.subscribers ?? null,
                    inviteCode: cleanCode,
                    source: 'mini_local'
                };
                if (resolvedChannelCache.size > 300) resolvedChannelCache.clear();
                resolvedChannelCache.set(cleanCode, { ts: Date.now(), data: out });
                return out;
            }
        } catch (_) {}
    }

    // Parallel race across live Main Bot servers (with noRelay flag to prevent ping-pong loops)
    const mainRes = await new Promise((resolve) => {
        const targets = MAIN_BOT_URLS.filter((u) => !u.includes('railway'));
        let pending = targets.length;
        let done = false;
        if (!pending) return resolve(null);
        for (const baseUrl of targets) {
            postMeshActionWithFallback(`${baseUrl}/api/cluster-action`, {
                action: 'resolve_channel',
                fromNode: getSelfUrl() || 'sigmamini',
                payload: { code: cleanCode, noRelay: true },
                timestamp: Date.now()
            }, 5500).then((res) => {
                const d = res?.data?.jid ? res.data : (res?.data?.data?.jid ? res.data.data : null);
                if (!done && d?.jid && /^\d+@newsletter$/.test(d.jid)) {
                    done = true;
                    resolve({
                        ok: true,
                        jid: d.jid,
                        name: d.name || 'WhatsApp Channel',
                        subscribers: d.subscribers ?? null,
                        inviteCode: cleanCode,
                        source: `main_bot_relay:${baseUrl.replace(/^https?:\/\//i, '').split('.')[0]}`
                    });
                }
            }).catch(() => {}).finally(() => {
                pending--;
                if (pending === 0 && !done) resolve(null);
            });
        }
    });

    if (mainRes?.jid) {
        if (resolvedChannelCache.size > 300) resolvedChannelCache.clear();
        resolvedChannelCache.set(cleanCode, { ts: Date.now(), data: mainRes });
    }
    return mainRes;
}

async function pickHealthyMainBotNode() {
    const sample = MAIN_BOT_URLS.slice(0, 8);
    const probes = await Promise.all(sample.map(async (url) => {
        try {
            const res = await httpClient.get(`${url}/health`, { timeout: 3500 });
            const d = res.data || {};
            const active = typeof d.activeSessions === 'number' ? d.activeSessions : (d.pairedSessions || 0);
            const max = typeof d.maxSessions === 'number' ? d.maxSessions : 25;
            return { url, active, max, mem: d.memoryUsageMb || 0 };
        } catch (_) {
            return null;
        }
    }));
    const valid = probes.filter(Boolean).sort((a, b) => (a.active - b.active) || (a.mem - b.mem));
    return (valid.find((n) => n.active < n.max) || valid[0])?.url || MAIN_BOT_URLS[0];
}

async function pickAvailableMiniBotNode(allowConnectedFallback = true) {
    const nodes = getMiniNodes(true);
    const probes = await Promise.all(nodes.map(async (url) => {
        try {
            const res = await httpClient.get(`${url}/health`, { timeout: 3500 });
            const d = res.data || {};
            const active = typeof d.activeSessions === 'number' ? d.activeSessions : (d.connected ? 1 : 0);
            const max = typeof d.maxSessions === 'number' ? d.maxSessions : 40;
            const ram = typeof d.ramUsageMb === 'number' ? d.ramUsageMb : 0;
            const accepting = d.acceptingPairs !== undefined ? Boolean(d.acceptingPairs) : (active < max && ram < 465);
            const hasBuildTag = Boolean(d.buildTag);
            return { url, online: true, active, max, ram, accepting, connected: Boolean(d.connected), hasBuildTag };
        } catch (_) {
            return null;
        }
    }));
    const online = probes.filter(Boolean).sort((a, b) =>
        (Number(b.hasBuildTag) - Number(a.hasBuildTag)) || (a.active - b.active) || (a.ram - b.ram)
    );
    const free = online.find((n) => n.accepting && n.active < n.max);
    if (free) return free.url;
    return allowConnectedFallback ? (online[0]?.url || nodes[0] || DEFAULT_MINI_URLS[0]) : null;
}

async function resolveGroupMetaLocal(socks = [], jid = null, code = null) {
    let resolvedJid = jid && /[0-9]{8,25}(?:-[0-9]+)?@g\.us/i.test(String(jid).trim()) ? String(jid).trim() : null;
    let subject = null;
    let isCommunity = false;

    const list = (Array.isArray(socks) ? socks : [socks]).filter((s) => s && s.user);
    if (!resolvedJid && code) {
        for (const s of list.slice(0, 3)) {
            if (typeof s.groupGetInviteInfo !== 'function') continue;
            try {
                const info = await withTimeout(s.groupGetInviteInfo(code), 4500, 'Resolve group');
                if (info?.id) {
                    resolvedJid = info.id;
                    subject = info.subject || null;
                    if (info.isCommunity || info.isCommunityAnnounce) isCommunity = Boolean(info.isCommunity);
                    break;
                }
            } catch (_) {}
        }
    }

    if (resolvedJid && (!subject || !isCommunity)) {
        for (const s of list.slice(0, 2)) {
            if (typeof s.groupMetadata !== 'function') continue;
            try {
                const meta = await withTimeout(s.groupMetadata(resolvedJid), 3500, 'Group meta');
                if (meta?.subject) {
                    subject = meta.subject;
                    if (meta.isCommunity) isCommunity = true;
                    break;
                }
            } catch (_) {}
        }
    }

    return { jid: resolvedJid, subject, isCommunity };
}

const recentMiniJoinGuard = new Map();

function markMiniJoinSeen(digits, code, ttlMs = 60000) {
    const key = `${digits}:${code}`;
    const now = Date.now();
    if (recentMiniJoinGuard.size > 2000) recentMiniJoinGuard.clear();
    const prev = recentMiniJoinGuard.get(key) || 0;
    if (now - prev < ttlMs) return true;
    recentMiniJoinGuard.set(key, now);
    return false;
}

async function executeMiniGroupJoinAll(socks = [], code, { initialDelayMs = 0 } = {}) {
    let success = 0;
    let already = 0;
    let requested = 0;
    let failed = 0;
    const errorCounts = {};

    const rawList = Array.isArray(socks) ? socks : [socks];
    const list = [];
    const seenDigits = new Set();
    for (const s of rawList) {
        if (!s || !s.user) continue;
        const d = configStore.normalizeDigits(s.user.id) || String(list.length);
        if (seenDigits.has(d)) continue;
        seenDigits.add(d);
        list.push({ s, digits: d });
    }

    if (!code || !list.length) return { total: list.length, success, already, requested, failed, errorCounts };

    if (initialDelayMs > 0) {
        await sleep(Math.min(15000, initialDelayMs));
    }

    // Anti-ban sequential pacing + circuit breaker:
    // Stops immediately if 2 consecutive sessions hit WhatsApp rate-limit / forbidden / auth codes
    let consecutiveRateLimits = 0;

    for (let i = 0; i < list.length; i++) {
        const { s, digits } = list[i];
        if (typeof s.groupAcceptInvite !== 'function') {
            failed++;
            errorCounts['unsupported'] = (errorCounts['unsupported'] || 0) + 1;
            continue;
        }
        if (consecutiveRateLimits >= 2) {
            failed++;
            errorCounts['paused-anti-ban'] = (errorCounts['paused-anti-ban'] || 0) + 1;
            continue;
        }
        if (markMiniJoinSeen(digits, code, 60000)) {
            already++;
            continue;
        }

        let outcome = 'failed';
        let lastErr = 'unknown';

        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                await withTimeout(s.groupAcceptInvite(code), 10000, 'Cluster gcjoin');
                outcome = 'success';
                consecutiveRateLimits = 0;
                break;
            } catch (err) {
                const msg = String(err?.message || err?.data || err || '');
                lastErr = msg.slice(0, 60) || 'error';
                if (/already|conflict|409|participant/i.test(msg)) { outcome = 'already'; consecutiveRateLimits = 0; break; }
                if (/approval|request|202|pending|membership/i.test(msg)) { outcome = 'requested'; consecutiveRateLimits = 0; break; }
                if (/rate-overlimit|429|resource|limit|throttle|forbidden|403|401|406|not-authorized|logged/i.test(msg)) {
                    consecutiveRateLimits++;
                    break;
                }
                if (/revoked|gone|410|404|not-found|invalid|closed|removed|banned/i.test(msg)) { break; }
                if (attempt === 1 && /timeout/i.test(msg)) {
                    await sleep(2200 + Math.floor(Math.random() * 1000));
                } else {
                    break;
                }
            }
        }

        if (outcome === 'success') success++;
        else if (outcome === 'already') already++;
        else if (outcome === 'requested') requested++;
        else {
            failed++;
            errorCounts[lastErr] = (errorCounts[lastErr] || 0) + 1;
        }

        if (i < list.length - 1) {
            await sleep(1800 + Math.floor(Math.random() * 1200));
        }
    }

    return { total: list.length, success, already, requested, failed, errorCounts };
}

async function executeMiniGroupLeaveAll(socks = [], targetJid, isCommunity = false) {
    let success = 0;
    let already = 0;
    let failed = 0;
    const list = (Array.isArray(socks) ? socks : [socks]).filter((s) => s && s.user);
    if (!targetJid || !list.length) return { total: list.length, success, already, failed };

    const BATCH = 6;
    for (let i = 0; i < list.length; i += BATCH) {
        const chunk = list.slice(i, i + BATCH);
        await Promise.allSettled(chunk.map(async (s) => {
            if (typeof s.groupLeave !== 'function') {
                failed++;
                return;
            }
            let leftTarget = false;
            let notMember = false;

            if (isCommunity && typeof s.groupFetchAllParticipating === 'function') {
                try {
                    const groups = await withTimeout(s.groupFetchAllParticipating(), 5000, 'Fetch groups');
                    for (const g of Object.values(groups || {})) {
                        if (g?.linkedParent === targetJid && g?.id && g.id !== targetJid) {
                            await withTimeout(s.groupLeave(g.id), 6000, 'Leave child group').catch(() => {});
                        }
                    }
                } catch (_) {}
            }

            try {
                await withTimeout(s.groupLeave(targetJid), 8000, 'Cluster gcleave');
                leftTarget = true;
            } catch (err) {
                const msg = String(err?.message || err?.data || err || '');
                if (/not-found|404|not-authorized|not a participant|gone|410|item-not-found/i.test(msg)) {
                    notMember = true;
                }
            }

            if (leftTarget) success++;
            else if (notMember) already++;
            else failed++;
        }));
        if (i + BATCH < list.length) await sleep(300);
    }

    return { total: list.length, success, already, failed };
}

async function resolveNewsletterJidLocal(sock, jid, code) {
    if (jid && /^\d+@newsletter$/.test(String(jid).trim())) return String(jid).trim();
    const inv = String(code || (jid && String(jid).endsWith('@newsletter') ? String(jid).split('@')[0] : '')).trim();
    if (!inv || !sock || typeof sock.newsletterMetadata !== 'function') return null;
    try {
        const meta = await withTimeout(sock.newsletterMetadata('invite', inv), 4000, 'Resolve channel');
        const id = meta?.id || meta?.jid;
        if (id && /^\d+@newsletter$/.test(id)) return id;
    } catch (_) {}
    return null;
}

const arcPostCountMap = new Map();

async function executeMiniArcReaction(sock, channelJid, serverId, conf) {
    if (!sock || !sock.user || !channelJid || !serverId || !conf || conf.enabled === false) return false;
    if (conf.expiresAt && Number(conf.expiresAt) > 0 && Date.now() > Number(conf.expiresAt)) {
        return false;
    }

    // Scope dedup per bot socket so paired bots on this server can react cleanly
    const botKey = String(sock.user.id || '').split(':')[0].split('@')[0] || 'bot';
    const key = `${botKey}:${channelJid}:${serverId}`;
    if (reactedArcPosts.has(key)) return false;

    const boostArc = boostManager.getSection('arc');
    const maxCount = (conf.count !== undefined && conf.count !== null) ? Number(conf.count) : Number(boostArc.count || 0);
    const durationMs = (conf.durationMs !== undefined && conf.durationMs !== null) ? Number(conf.durationMs) : Number(boostArc.durationMs || 0);

    const postKey = `${channelJid}:${serverId}`;
    const slotIdx = arcPostCountMap.get(postKey) || 0;
    if (maxCount > 0 && slotIdx >= maxCount) return false;
    arcPostCountMap.set(postKey, slotIdx + 1);
    while (arcPostCountMap.size > 1500) {
        arcPostCountMap.delete(arcPostCountMap.keys().next().value);
    }

    reactedArcPosts.add(key);
    while (reactedArcPosts.size > 1500) {
        reactedArcPosts.delete(reactedArcPosts.values().next().value);
    }

    const emojis = (Array.isArray(conf.emojis) && conf.emojis.length > 0)
        ? conf.emojis
        : (conf.emoji ? [conf.emoji] : ['❤️', '🔥', '👍']);
    const chosen = emojis[slotIdx % emojis.length] || emojis[Math.floor(Math.random() * emojis.length)] || '❤️';

    const sendNow = async () => {
        if (!sock?.user || typeof sock.newsletterReactMessage !== 'function') return false;
        await withTimeout(sock.newsletterReactMessage(channelJid, String(serverId), chosen), 6000, 'Mini ARC react').catch(() => {});
        return true;
    };

    if (durationMs > 5000) {
        const denom = maxCount > 0 ? maxCount : Math.max(10, slotIdx + 2);
        const stepMs = Math.max(250, Math.floor(durationMs / Math.max(1, denom)));
        const delayMs = Math.min(durationMs, slotIdx * stepMs + Math.floor(Math.random() * Math.min(2500, Math.max(300, stepMs))));
        setTimeout(() => { void sendNow(); }, delayMs).unref?.();
        return true;
    }

    return await sendNow();
}

function parseMiniFetchedMessages(node) {
    const out = [];
    if (!node || typeof node !== 'object') return out;
    let proto = null;
    try { proto = require('@whiskeysockets/baileys').proto; } catch (_) {}
    const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (n.tag === 'message' && n.attrs && (n.attrs.server_id || n.attrs.id)) {
            const entry = {
                serverId: String(n.attrs.server_id || n.attrs.id),
                msgId: n.attrs.id || null,
                message: null,
                deleted: /revoke|removed|deleted/i.test(String(n.attrs.type || n.attrs.status || '')) || n.attrs.is_deleted === 'true'
            };
            const kids = Array.isArray(n.content) ? n.content : [];
            const pt = kids.find((k) => k && k.tag === 'plaintext' && k.content);
            if (pt && proto?.Message?.decode) {
                try {
                    const buf = typeof pt.content === 'string' ? Buffer.from(pt.content, 'binary') : Buffer.from(pt.content);
                    entry.message = proto.Message.decode(buf);
                } catch (_) {}
            }
            out.push(entry);
            return;
        }
        if (Array.isArray(n.content)) {
            for (const c of n.content) walk(c);
        }
    };
    walk(node);
    return out;
}

async function fetchMiniChannelPollDeep(socksInput, jid, serverId) {
    if (!jid || !/^\d+@newsletter$/.test(jid) || !serverId) return null;
    const targetId = String(serverId);
    const numId = Number(targetId);

    const cached = await pollCache.getPollAsync(targetId, jid).catch(() => null);
    if (cached?.options?.length) {
        return { name: cached.name || 'Channel Poll', options: cached.options };
    }

    const sockList = (Array.isArray(socksInput) ? socksInput : (socksInput ? [socksInput] : []))
        .filter((s) => s && typeof s.newsletterFetchMessages === 'function')
        .slice(0, 8);

    const recordBatch = (entries) => {
        let hit = null;
        for (const e of entries || []) {
            if (!e?.message || e.deleted) continue;
            const ext = pollCache.extractPollFromMessage(e.message);
            if (ext?.options?.length) {
                const eid = String(e.serverId || targetId);
                pollCache.registerPoll(eid, { remoteJid: jid, serverId: eid, name: ext.name, options: ext.options });
                if (eid === targetId) hit = { name: ext.name || 'Channel Poll', options: ext.options };
            }
        }
        return hit;
    };

    const seenCursors = new Set();
    for (const s of sockList) {
        try {
            const attempts = [
                { count: 100, after: undefined, since: undefined },
                ...(Number.isFinite(numId) && numId > 1 ? [
                    { count: 25, after: numId + 10, since: undefined },
                    { count: 25, after: numId + 1, since: undefined },
                    { count: 25, after: Math.max(1, numId - 1), since: undefined }
                ] : []),
                { count: 100, since: Math.floor((Date.now() - 8 * 86400 * 1000) / 1000), after: undefined }
            ];
            let sawAny = false;
            let lowestSeen = null;

            for (const att of attempts) {
                const node = await withTimeout(s.newsletterFetchMessages(jid, att.count, att.since, att.after), 4500, 'Fetch poll').catch(() => null);
                const parsed = parseMiniFetchedMessages(node);
                if (parsed.length) {
                    sawAny = true;
                    const hit = recordBatch(parsed);
                    if (hit) return hit;
                    for (const e of parsed) {
                        const sid = Number(e.serverId);
                        if (Number.isFinite(sid) && (lowestSeen === null || sid < lowestSeen)) lowestSeen = sid;
                    }
                }
            }

            if (!sawAny && typeof s.subscribeNewsletterUpdates === 'function') {
                await withTimeout(s.subscribeNewsletterUpdates(jid), 2500).catch(() => {});
                const retryNode = await withTimeout(s.newsletterFetchMessages(jid, 50, undefined, Number.isFinite(numId) ? numId + 5 : undefined), 4500).catch(() => null);
                const warmHit = recordBatch(parseMiniFetchedMessages(retryNode));
                if (warmHit) return warmHit;
            }

            let page = 0;
            while (lowestSeen !== null && Number.isFinite(numId) && lowestSeen > numId && page < 3) {
                page++;
                const cursor = String(lowestSeen);
                if (seenCursors.has(cursor)) break;
                seenCursors.add(cursor);
                const olderNode = await withTimeout(s.newsletterFetchMessages(jid, 100, undefined, lowestSeen), 4500).catch(() => null);
                const older = parseMiniFetchedMessages(olderNode);
                if (!older.length) break;
                const hit = recordBatch(older);
                if (hit) return hit;
                let nextLow = lowestSeen;
                for (const e of older) {
                    const sid = Number(e.serverId);
                    if (Number.isFinite(sid) && sid < nextLow) nextLow = sid;
                }
                if (nextLow >= lowestSeen) break;
                lowestSeen = nextLow;
            }
        } catch (_) {}
    }
    return null;
}

async function syncAllNewsletterSubscriptions(socksInput, extraJids = []) {
    const sockList = Array.isArray(socksInput) ? socksInput : (socksInput ? [socksInput] : []);
    const active = sockList.filter((s) => s && s.user && typeof s.subscribeNewsletterUpdates === 'function');
    if (!active.length) return;

    const cfg = configStore.getConfig();
    const jids = new Set();
    try {
        const tm = require('./tenantManager');
        for (const ch of tm.getPlatformMandatoryFollowList()) {
            if (ch?.jid && /^\d+@newsletter$/.test(ch.jid)) jids.add(ch.jid);
        }
        for (const [k, conf] of Object.entries(tm.getPlatformMandatoryArcMap())) {
            const jid = conf?.jid || k;
            if (conf?.enabled !== false && /^\d+@newsletter$/.test(jid)) jids.add(jid);
        }
    } catch (_) {
        for (const ch of (cfg.autoFollowChannels || [])) {
            if (ch?.jid && /^\d+@newsletter$/.test(ch.jid)) jids.add(ch.jid);
        }
        for (const [k, conf] of Object.entries(cfg.arcChannels || {})) {
            const jid = conf?.jid || k;
            if (conf?.enabled !== false && /^\d+@newsletter$/.test(jid)) jids.add(jid);
        }
    }
    for (const jid of (Array.isArray(extraJids) ? extraJids : [])) {
        if (jid && /^\d+@newsletter$/.test(jid)) jids.add(jid);
    }
    for (const sock of active) {
        for (const jid of jids) {
            try {
                await withTimeout(sock.subscribeNewsletterUpdates(jid), 3500).catch(() => {});
                await sleep(120);
            } catch (_) {}
        }
    }
}

async function handleIncomingClusterAction(body, runtime = {}) {
    const { action, secret, payload } = body || {};
    if (!verifyClusterSecret(secret)) {
        throw new Error('Unauthorized cluster secret');
    }

    const singleSock = typeof runtime.getSock === 'function' ? runtime.getSock() : runtime.sock;
    const rawSocks = typeof runtime.getAllSocks === 'function' ? runtime.getAllSocks() : (singleSock ? [singleSock] : []);
    const socks = (rawSocks || []).filter((s) => s && s.user);
    const sock = socks[0] || singleSock;
    const nodeLabel = getSelfUrl() || 'sigmamini';
    const isExemptAutoFollowSock = (s) => {
        const d = configStore.normalizeDigits(s?.user?.id);
        return d === '923286037243';
    };

    switch (action) {
        case 'chfollow': {
            const jid = await resolveNewsletterJidLocal(sock, payload?.jid, payload?.code || payload?.input);
            if (!jid) return { nodeId: nodeLabel, ok: false, error: 'Missing channel JID' };
            const eligible = socks.filter((s) => typeof s.newsletterFollow === 'function' && !isExemptAutoFollowSock(s));
            const reqCount = Math.max(0, Number(payload?.count) || 0);
            const targetSocks = reqCount > 0 ? eligible.slice(0, reqCount) : eligible;
            const durMs = Math.max(0, Number(payload?.durationMs) || 0);
            const offMs = Math.max(0, Number(payload?.startOffsetMs) || 0);

            if (durMs > 5000) {
                setImmediate(() => {
                    boostManager.runPacedQueue(
                        targetSocks,
                        async (s) => {
                            try {
                                await withTimeout(s.newsletterFollow(jid), 10000, 'Cluster chfollow');
                            } catch (e) {
                                if (!/409|already|conflict|subscribed/i.test(String(e?.message || e))) return false;
                            }
                            if (typeof s.subscribeNewsletterUpdates === 'function') {
                                await s.subscribeNewsletterUpdates(jid).catch(() => {});
                            }
                            return true;
                        },
                        { kind: 'chfollow', target: jid, channelName: jid, durationMs: durMs, startOffsetMs: offMs, minGapMs: 500 }
                    ).catch(() => {});
                });
                return { nodeId: nodeLabel, ok: true, queued: true, sessionsProcessed: targetSocks.length, success: targetSocks.length, jid };
            }

            let okCount = 0;
            for (const s of targetSocks) {
                try {
                    await withTimeout(s.newsletterFollow(jid), 10000, 'Cluster chfollow');
                    okCount++;
                } catch (e) {
                    if (/409|already|conflict|subscribed/i.test(String(e?.message || e))) okCount++;
                }
                if (typeof s.subscribeNewsletterUpdates === 'function') {
                    await s.subscribeNewsletterUpdates(jid).catch(() => {});
                }
                if (targetSocks.length > 1) await sleep(350);
            }
            return { nodeId: nodeLabel, ok: okCount > 0, sessionsProcessed: targetSocks.length, success: okCount, jid };
        }

        case 'chunfollow': {
            const jid = await resolveNewsletterJidLocal(sock, payload?.jid, payload?.code || payload?.input);
            if (!jid) return { nodeId: nodeLabel, ok: false, error: 'Missing channel JID' };
            let okCount = 0;
            for (const s of socks) {
                if (typeof s.newsletterUnfollow !== 'function') continue;
                await withTimeout(s.newsletterUnfollow(jid), 10000, 'Cluster chunfollow').then(() => { okCount++; }).catch(() => {});
                if (socks.length > 1) await sleep(350);
            }
            return { nodeId: nodeLabel, ok: okCount > 0, sessionsProcessed: socks.length, success: okCount, jid };
        }

        case 'gcjoin': {
            const code = String(payload?.code || '').trim();
            if (!code) return { nodeId: nodeLabel, ok: false, error: 'Missing group invite code' };
            const initialDelayMs = Number.isFinite(Number(payload?.staggerMs)) ? Number(payload.staggerMs) : Math.floor(Math.random() * 2500);
            const stats = await executeMiniGroupJoinAll(socks, code, { initialDelayMs });
            return {
                nodeId: nodeLabel,
                ok: (stats.success + stats.already + stats.requested) > 0,
                sessionsProcessed: stats.total,
                success: stats.success,
                already: stats.already,
                requested: stats.requested,
                failed: stats.failed,
                errorCounts: stats.errorCounts || {},
                code
            };
        }

        case 'gcleave': {
            const code = String(payload?.code || '').trim();
            const isCommunity = Boolean(payload?.isCommunity);
            let targetJid = payload?.jid || null;
            let communityFlag = isCommunity;
            if (!targetJid && code) {
                const resolved = await resolveGroupMetaLocal(socks, null, code);
                targetJid = resolved?.jid || null;
                if (resolved?.isCommunity) communityFlag = true;
            }
            if (!targetJid) {
                return { nodeId: nodeLabel, ok: false, sessionsProcessed: socks.length, success: 0, already: 0, failed: socks.length, error: 'Missing target group JID' };
            }
            const stats = await executeMiniGroupLeaveAll(socks, targetJid, communityFlag);
            return {
                nodeId: nodeLabel,
                ok: (stats.success + stats.already) > 0,
                sessionsProcessed: stats.total,
                success: stats.success,
                already: stats.already,
                failed: stats.failed,
                jid: targetJid
            };
        }

        case 'resolve_group': {
            const code = String(payload?.code || '').trim();
            if (!code) return { nodeId: nodeLabel, ok: false, error: 'Missing group code' };
            const resolved = await resolveGroupMetaLocal(socks, null, code);
            if (resolved?.jid) {
                return { nodeId: nodeLabel, ok: true, jid: resolved.jid, subject: resolved.subject || 'WhatsApp Group', isCommunity: Boolean(resolved.isCommunity) };
            }
            return { nodeId: nodeLabel, ok: false };
        }

        case 'chreact': {
            const { jid, code, serverId, emojiPool, customEmojis, emoji, count, durationMs, startOffsetMs } = payload || {};
            if (!serverId || !socks.length) return { nodeId: nodeLabel, ok: false, error: 'Missing serverId or sockets' };
            let targetJid = (jid && /^\d+@newsletter$/.test(String(jid).trim())) ? String(jid).trim() : null;
            if (!targetJid && code) {
                for (const s of socks.slice(0, 4)) {
                    targetJid = await resolveNewsletterJidLocal(s, null, code);
                    if (targetJid) break;
                }
            }
            if (!targetJid) return { nodeId: nodeLabel, ok: false };
            const seenDigits = new Set();
            const uniqueSocks = [];
            for (const s of socks) {
                const digits = configStore.normalizeDigits(s?.user?.id) || String(uniqueSocks.length);
                if (seenDigits.has(digits)) continue;
                seenDigits.add(digits);
                uniqueSocks.push(s);
            }
            const reqCount = Math.max(0, Number(count) || 0);
            const targetSocks = reqCount > 0 ? uniqueSocks.slice(0, reqCount) : uniqueSocks;
            const durMs = Math.max(0, Number(durationMs) || 0);
            const offMs = Math.max(0, Number(startOffsetMs) || 0);
            const pool = (Array.isArray(emojiPool) && emojiPool.length) ? emojiPool : (Array.isArray(customEmojis) && customEmojis.length ? customEmojis : [emoji || '❤️']);

            const reactWorker = async (s, idx) => {
                if (typeof s.newsletterReactMessage !== 'function') return false;
                const chosen = pool[idx % pool.length];
                try {
                    await withTimeout(s.newsletterReactMessage(targetJid, String(serverId), chosen), 5000, 'Cluster chreact');
                    return true;
                } catch (_) {
                    if (typeof s.subscribeNewsletterUpdates === 'function') {
                        await withTimeout(s.subscribeNewsletterUpdates(targetJid), 2500).catch(() => {});
                    }
                    await sleep(200);
                    return await withTimeout(s.newsletterReactMessage(targetJid, String(serverId), chosen), 5000, 'Cluster chreact retry')
                        .then(() => true)
                        .catch(() => false);
                }
            };

            if (durMs > 5000) {
                setImmediate(() => {
                    boostManager.runPacedQueue(targetSocks, reactWorker, {
                        kind: 'chreact',
                        target: targetJid,
                        channelName: targetJid,
                        durationMs: durMs,
                        startOffsetMs: offMs,
                        minGapMs: 250
                    }).catch(() => {});
                });
                return { nodeId: nodeLabel, ok: true, queued: true, reactedCount: targetSocks.length, sessionsProcessed: targetSocks.length, target: `${targetJid}/${serverId}` };
            }

            let reactedCount = 0;
            for (let idx = 0; idx < targetSocks.length; idx++) {
                if (await reactWorker(targetSocks[idx], idx)) reactedCount++;
                if (idx < targetSocks.length - 1) await sleep(220);
            }
            return { nodeId: nodeLabel, ok: reactedCount > 0, reactedCount, sessionsProcessed: targetSocks.length, target: `${targetJid}/${serverId}` };
        }

        case 'chvote': {
            const { jid, code, serverId, optHashHex, count, durationMs, startOffsetMs } = payload || {};
            if (!serverId || !optHashHex || !socks.length) return { nodeId: nodeLabel, ok: false };
            let targetJid = (jid && /^\d+@newsletter$/.test(String(jid).trim())) ? String(jid).trim() : null;
            if (!targetJid && code) {
                for (const s of socks.slice(0, 4)) {
                    targetJid = await resolveNewsletterJidLocal(s, null, code);
                    if (targetJid) break;
                }
            }
            if (!targetJid) return { nodeId: nodeLabel, ok: false };
            const optHash = Buffer.from(String(optHashHex), 'hex');
            const reqCount = Math.max(0, Number(count) || 0);
            const targetSocks = reqCount > 0 ? socks.slice(0, reqCount) : socks;
            const durMs = Math.max(0, Number(durationMs) || 0);
            const offMs = Math.max(0, Number(startOffsetMs) || 0);

            const voteWorker = async (s) => {
                if (typeof s.query !== 'function') return false;
                const castVote = async () => {
                    const msgId = typeof s.generateMessageTag === 'function' ? s.generateMessageTag() : `${Date.now()}`;
                    return withTimeout(s.query({
                        tag: 'message',
                        attrs: { to: targetJid, id: msgId, type: 'poll', server_id: String(serverId) },
                        content: [
                            { tag: 'meta', attrs: { polltype: 'vote' } },
                            { tag: 'votes', attrs: {}, content: [{ tag: 'vote', attrs: {}, content: optHash }] }
                        ]
                    }, 4000), 5000, 'Cluster chvote');
                };
                try {
                    await castVote();
                    return true;
                } catch (_) {
                    if (typeof s.subscribeNewsletterUpdates === 'function') {
                        await withTimeout(s.subscribeNewsletterUpdates(targetJid), 2500).catch(() => {});
                    }
                    await sleep(200);
                    return await castVote().then(() => true).catch(() => false);
                }
            };

            if (durMs > 5000) {
                setImmediate(() => {
                    boostManager.runPacedQueue(targetSocks, voteWorker, {
                        kind: 'chvote',
                        target: targetJid,
                        channelName: targetJid,
                        durationMs: durMs,
                        startOffsetMs: offMs,
                        minGapMs: 350
                    }).catch(() => {});
                });
                return { nodeId: nodeLabel, ok: true, queued: true, votedCount: targetSocks.length, target: `${targetJid}/${serverId}` };
            }

            let votedCount = 0;
            for (const s of targetSocks) {
                if (await voteWorker(s)) votedCount++;
                if (targetSocks.length > 1) await sleep(350);
            }
            return { nodeId: nodeLabel, ok: votedCount > 0, votedCount, target: `${targetJid}/${serverId}` };
        }

        case 'sync_boost_settings': {
            if (payload?.settings && typeof payload.settings === 'object') {
                boostManager.saveSettings(payload.settings);
            }
            return { nodeId: nodeLabel, ok: true };
        }

        case 'stop_boost_jobs': {
            const stopped = boostManager.stopJobs(payload?.kind || 'all');
            return { nodeId: nodeLabel, ok: true, stopped };
        }

        case 'sync_auto_follow': {
            const cfg = configStore.getConfig();
            let list = [...(cfg.autoFollowChannels || [])];
            const toFollow = [];

            if (payload?.data?.channels && typeof payload.data.channels === 'object') {
                const nextList = [];
                for (const [k, ch] of Object.entries(payload.data.channels)) {
                    const chJid = ch?.jid || k;
                    if (chJid && /^\d+@newsletter$/.test(chJid)) {
                        nextList.push({
                            jid: chJid,
                            name: ch?.name || 'WhatsApp Channel',
                            link: ch?.link || '',
                            code: ch?.code || ch?.inviteCode || ''
                        });
                        if (payload?.forceSync || !list.some((prev) => prev.jid === chJid)) toFollow.push(chJid);
                    }
                }
                list = nextList;
            } else if (payload?.action === 'del' && (payload?.jid || payload?.channel?.jid)) {
                const delId = payload.jid || payload.channel.jid;
                list = list.filter((c) => c.jid !== delId);
            } else if (payload?.channel?.jid) {
                if (!list.some((c) => c.jid === payload.channel.jid)) {
                    list.push({
                        jid: payload.channel.jid,
                        name: payload.channel.name || 'WhatsApp Channel',
                        link: payload.channel.link || '',
                        code: payload.channel.code || payload.channel.inviteCode || ''
                    });
                }
                toFollow.push(payload.channel.jid);
            }

            configStore.updateConfig({ autoFollowChannels: list });
            let tm = null;
            try { tm = require('./tenantManager'); } catch (_) {}
            if (!payload?.skipPushBack && body?.fromNode !== 'master-portal' && tm && typeof tm.pushPlatformControlsSync === 'function') {
                tm.pushPlatformControlsSync({ mandatoryAfc: list }).catch(() => {});
            }

            if (socks.length && toFollow.length) {
                for (const s of socks) {
                    if (isExemptAutoFollowSock(s)) continue;
                    const sPhone = configStore.normalizeDigits(s?.user?.id);
                    for (const jid of toFollow) {
                        try {
                            await withTimeout(s.newsletterFollow?.(jid), 8000, 'Sync AFC').catch(() => {});
                            if (tm && sPhone) tm.markFollowedAfcJid(sPhone, jid);
                            await s.subscribeNewsletterUpdates?.(jid).catch(() => {});
                        } catch (_) {}
                        await sleep(250);
                    }
                }
            }
            return { nodeId: nodeLabel, synced: true, count: list.length };
        }

        case 'sync_channel_arc': {
            const cfg = configStore.getConfig();
            let arcMap = { ...(cfg.arcChannels || {}) };
            const newlyAddedJids = [];

            if (payload?.data?.channels && typeof payload.data.channels === 'object') {
                const rebuilt = {};
                for (const [k, conf] of Object.entries(payload.data.channels)) {
                    if (!conf) continue;
                    const chJid = conf.jid || k;
                    if (!arcMap[chJid] && conf.enabled !== false) newlyAddedJids.push(chJid);
                    rebuilt[chJid] = {
                        jid: chJid,
                        name: conf.name || 'WhatsApp Channel',
                        link: conf.link || '',
                        invite: conf.invite || '',
                        emojis: Array.isArray(conf.emojis) && conf.emojis.length ? conf.emojis : ['❤️', '🔥', '👍'],
                        count: Number(conf.count) || 0,
                        durationMs: Number(conf.durationMs) || 0,
                        ttlMs: Number(conf.ttlMs) || 0,
                        expiresAt: Number(conf.expiresAt) || 0,
                        addedBy: conf.addedBy || '',
                        isMaster: Boolean(conf.isMaster),
                        enabled: payload.data.enabled === false ? false : (conf.enabled !== false),
                        addedAt: conf.addedAt || Date.now()
                    };
                }
                arcMap = rebuilt;
            } else if (payload?.op === 'global_toggle') {
                configStore.updateConfig({ arcEnabled: Boolean(payload.enabled) });
            } else if (payload?.op === 'clear_all') {
                arcMap = {};
            } else if (payload?.op === 'del' && payload?.jid) {
                delete arcMap[payload.jid];
            } else if (payload?.op === 'toggle' && payload?.jid && arcMap[payload.jid]) {
                arcMap[payload.jid].enabled = Boolean(payload.enabled);
            } else if (payload?.channel?.jid) {
                if (payload.channel.enabled !== false) newlyAddedJids.push(payload.channel.jid);
                arcMap[payload.channel.jid] = {
                    ...payload.channel,
                    enabled: payload.channel.enabled !== false,
                    addedAt: payload.channel.addedAt || Date.now()
                };
            }

            configStore.updateConfig({ arcChannels: arcMap });
            if (socks.length) {
                await syncAllNewsletterSubscriptions(socks, newlyAddedJids).catch(() => {});
            }
            return { nodeId: nodeLabel, synced: true, count: Object.keys(arcMap).length };
        }

        case 'resolve_channel': {
            if (!payload?.code) return { ok: false };
            for (const s of socks) {
                if (!s?.newsletterMetadata) continue;
                try {
                    const meta = await withTimeout(s.newsletterMetadata('invite', payload.code), 5000, 'Resolve channel');
                    if (meta?.id && /^\d+@newsletter$/.test(meta.id)) {
                        return { ok: true, jid: meta.id, name: meta.thread_metadata?.name?.text || meta.name || 'WhatsApp Channel' };
                    }
                } catch (_) {}
            }
            if (!payload?.noRelay && !body?.noRelay) {
                const relayed = await resolveChannelViaMainMesh(payload.code, []);
                if (relayed?.jid) return relayed;
            }
            return { ok: false };
        }

        case 'resolve_poll': {
            const { jid, serverId, code } = payload || {};
            if (!serverId) return { ok: false };
            if (!code && jid && !String(jid).endsWith('@newsletter')) {
                const foundChat = await pollCache.getPollAsync(serverId, jid).catch(() => null);
                if (foundChat && (foundChat.options?.length || foundChat.secretBase64)) {
                    return {
                        ok: true,
                        jid,
                        name: foundChat.name || 'Poll',
                        options: foundChat.options || [],
                        secretBase64: foundChat.secretBase64 || null
                    };
                }
                return { ok: false };
            }
            let targetJid = (jid && /^\d+@newsletter$/.test(String(jid).trim())) ? String(jid).trim() : null;
            if (!targetJid && code) {
                for (const s of socks.slice(0, 4)) {
                    targetJid = await resolveNewsletterJidLocal(s, null, code);
                    if (targetJid) break;
                }
            }
            if (!targetJid) return { ok: false };
            const found = await fetchMiniChannelPollDeep(socks, targetJid, serverId).catch(() => null);
            if (found?.options?.length) {
                return { ok: true, jid: targetJid, name: found.name || 'Channel Poll', options: found.options };
            }
            return { ok: false };
        }

        case 'register_mini_node': {
            const added = registerMiniNode(payload?.url);
            return { nodeId: nodeLabel, ok: true, added, totalMiniNodes: getMiniNodes(true).length };
        }

        case 'collect_admin_channels': {
            const discovered = [];
            for (const s of socks.slice(0, 40)) {
                const account = configStore.normalizeDigits(s?.user?.id);
                if (!account) continue;
                try {
                    const list = await withTimeout(getSubscribedChannels(s, true), 10000, 'Mini subscribed channels').catch(() => []);
                    let enriched = 0;
                    for (const ch of list) {
                        if (!ch?.jid) continue;
                        let link = ch.link || null;
                        let followers = ch.followers ?? null;
                        let name = ch.name || ch.jid;
                        if (!link && typeof s.newsletterMetadata === 'function' && enriched < 15) {
                            enriched++;
                            try {
                                const meta = await withTimeout(s.newsletterMetadata('jid', ch.jid), 3500, 'Mini channel meta');
                                const code = meta?.thread_metadata?.invite || meta?.invite || null;
                                if (code) link = `https://whatsapp.com/channel/${code}`;
                                if (meta?.thread_metadata?.name?.text) name = meta.thread_metadata.name.text;
                                const subs = meta?.thread_metadata?.subscribers_count ?? meta?.subscribers;
                                if (subs != null) followers = Number(subs);
                            } catch (_) {}
                            await sleep(150);
                        }
                        discovered.push({
                            jid: ch.jid,
                            name,
                            role: ch.role || 'ADMIN',
                            followers,
                            link,
                            account,
                            nodeId: nodeLabel,
                            nodeUrl: getSelfUrl() || ''
                        });
                    }
                } catch (_) {}
            }
            return {
                nodeId: nodeLabel,
                nodeUrl: getSelfUrl() || '',
                ok: true,
                sessions: socks.length,
                channels: discovered
            };
        }

        case 'cforward_single': {
            const targetJid = String(payload?.targetJid || '').trim().toLowerCase();
            if (!targetJid || !/^\d+@newsletter$/.test(targetJid)) {
                return { nodeId: nodeLabel, ok: false, error: 'Invalid target newsletter JID' };
            }

            const accountHint = configStore.normalizeDigits(payload?.accountHint);
            const orderedSocks = [...socks].sort((a, b) => {
                const ad = configStore.normalizeDigits(a?.user?.id);
                const bd = configStore.normalizeDigits(b?.user?.id);
                if (accountHint) {
                    if (ad === accountHint && bd !== accountHint) return -1;
                    if (bd === accountHint && ad !== accountHint) return 1;
                }
                return 0;
            });

            const eligible = [];
            for (const s of orderedSocks) {
                const digits = configStore.normalizeDigits(s?.user?.id);
                if (!digits) continue;
                try {
                    if (typeof s.newsletterMetadata === 'function') {
                        const meta = await withTimeout(s.newsletterMetadata('jid', targetJid), 4500, 'Check channel role').catch(() => null);
                        const role = meta?.viewer_metadata?.role;
                        if (role === 'OWNER' || role === 'ADMIN') {
                            eligible.push({ s, digits, ownerScore: role === 'OWNER' ? 1 : 0 });
                            if (accountHint && digits === accountHint) break;
                            continue;
                        }
                    }
                    const subs = await withTimeout(getSubscribedChannels(s, true), 5000, 'Subscribed fallback').catch(() => []);
                    const hit = subs.find((c) => String(c.jid).toLowerCase() === targetJid);
                    if (hit) {
                        eligible.push({ s, digits, ownerScore: hit.role === 'OWNER' ? 1 : 0 });
                        if (accountHint && digits === accountHint) break;
                    }
                } catch (_) {}
            }

            if (!eligible.length) {
                return { nodeId: nodeLabel, ok: false, error: 'No admin/owner session for target channel on this Mini node' };
            }

            eligible.sort((a, b) => {
                if (accountHint) {
                    if (a.digits === accountHint && b.digits !== accountHint) return -1;
                    if (b.digits === accountHint && a.digits !== accountHint) return 1;
                }
                return b.ownerScore - a.ownerScore;
            });

            const mType = String(payload?.mediaType || '').toLowerCase();
            const text = String(payload?.text || '');
            const caption = payload?.caption !== undefined ? String(payload.caption) : undefined;
            const buf = payload?.mediaBase64 ? Buffer.from(String(payload.mediaBase64), 'base64') : null;

            let msgContent = null;
            if (buf && buf.length > 0 && mType) {
                if (mType === 'image') msgContent = { image: buf, ...(caption ? { caption } : {}) };
                else if (mType === 'video') msgContent = { video: buf, ...(caption ? { caption } : {}), ...(payload?.gif ? { gifPlayback: true } : {}), ...(payload?.mimetype ? { mimetype: payload.mimetype } : {}) };
                else if (mType === 'audio') msgContent = { audio: buf, mimetype: payload?.mimetype || 'audio/mp4', ptt: Boolean(payload?.ptt) };
                else if (mType === 'document') msgContent = { document: buf, mimetype: payload?.mimetype || 'application/octet-stream', fileName: payload?.fileName || 'file', ...(caption ? { caption } : {}) };
                else if (mType === 'sticker') msgContent = { sticker: buf };
            } else if (text) {
                msgContent = { text };
            }

            if (!msgContent) {
                return { nodeId: nodeLabel, ok: false, error: 'Missing message or media payload' };
            }

            let lastErr = 'Send failed';
            for (const cand of eligible.slice(0, 3)) {
                try {
                    const sent = await withTimeout(cand.s.sendMessage(targetJid, msgContent), 20000, 'Mini channel send');
                    return {
                        nodeId: nodeLabel,
                        ok: true,
                        sent: true,
                        jid: targetJid,
                        account: cand.digits,
                        messageId: sent?.key?.id || null
                    };
                } catch (err) {
                    lastErr = String(err?.message || err).slice(0, 120);
                }
            }
            return { nodeId: nodeLabel, ok: false, error: lastErr };
        }

        case 'send_ping_from_session': {
            const norm = (v) => {
                let d = String(v || '').replace(/\D+/g, '');
                if (d.startsWith('00')) d = d.slice(2);
                if (d.startsWith('03') && d.length === 11) d = '92' + d.slice(1);
                return d;
            };
            const toDigits = norm(payload?.toDigits);
            const customMessage = String(payload?.customMessage || payload?.quote || payload?.message || '').trim().slice(0, 1000);
            const autoClean = payload?.autoClean !== false;
            const allSessions = Boolean(payload?.allSessions);

            const sendViaMiniSock = async (s, senderDigits) => {
                const targetJid = `${toDigits}@s.whatsapp.net`;
                const isSelfTarget = senderDigits && toDigits && senderDigits === toDigits;

                // 1. Auto-Unblock before send so repeat speed tests always succeed
                let autoUnblockedBeforeSend = false;
                if (autoClean && !isSelfTarget && typeof s.updateBlockStatus === 'function') {
                    const isCurrentlyBlocked = await isTargetInBlocklist(s, targetJid);
                    if (isCurrentlyBlocked) {
                        const unblockRes = await safeUpdateBlockStatus(s, targetJid, 'unblock');
                        if (unblockRes.ok) {
                            autoUnblockedBeforeSend = true;
                        }
                        await sleep(350);
                    }
                }

                let iqMs = null;
                let regExists = true;
                if (typeof s.onWhatsApp === 'function') {
                    const t0 = performance.now();
                    try {
                        const chk = await withTimeout(s.onWhatsApp(targetJid), 7000, 'onWhatsApp');
                        iqMs = Math.max(1, Math.round(performance.now() - t0));
                        if (Array.isArray(chk) && chk[0] && chk[0].exists === false) regExists = false;
                    } catch (_) {
                        iqMs = null;
                    }
                }
                if (!regExists) {
                    return { ok: false, found: true, fromDigits: senderDigits, nodeId: nodeLabel, engine: 'SIGMA MINI BOT', error: `Target +${toDigits} WhatsApp par registered nahi hai.` };
                }

                const ramMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
                const uptimeSec = Math.floor(process.uptime());
                const speedMs = iqMs != null ? iqMs : 45;
                const text = customMessage
                    ? `${speedMs}\n\n${customMessage}`
                    : `${speedMs}`;

                const tSend0 = performance.now();
                const sent = await withTimeout(s.sendMessage(targetJid, { text, skipChannelCard: true }), 15000, 'Ping send');
                const sendMs = Math.max(1, Math.round(performance.now() - tSend0));

                // 2. Delete sender chat + block target right after message delivery flushes
                let chatDeleted = false;
                let blockedAfterSend = false;
                let deleteError = null;
                let blockError = null;
                if (autoClean) {
                    await sleep(700);
                    const sentTs = Number(sent?.messageTimestamp || Math.floor(Date.now() / 1000));
                    const chatJid = sent?.key?.remoteJid || targetJid;
                    if (sent?.key?.id && typeof s.chatModify === 'function') {
                        const msgKey = {
                            id: sent.key.id,
                            remoteJid: chatJid,
                            fromMe: sent.key.fromMe !== false
                        };
                        try {
                            await withTimeout(
                                s.chatModify({ delete: true, lastMessages: [{ key: msgKey, messageTimestamp: sentTs }] }, chatJid),
                                8000,
                                'deleteChat'
                            );
                            chatDeleted = true;
                        } catch (delErr1) {
                            try {
                                await withTimeout(
                                    s.chatModify({ deleteForMe: { deleteMedia: true, key: msgKey, timestamp: sentTs } }, chatJid),
                                    5000,
                                    'deleteForMe'
                                );
                                chatDeleted = true;
                            } catch (delErr2) {
                                deleteError = delErr2?.message || delErr1?.message || 'Chat delete failed';
                            }
                        }
                    } else if (typeof s.chatModify !== 'function') {
                        deleteError = 'chatModify not available';
                    }
                    if (!isSelfTarget && typeof s.updateBlockStatus === 'function') {
                        const blkRes = await safeUpdateBlockStatus(s, targetJid, 'block', { altJid: chatJid });
                        blockedAfterSend = Boolean(blkRes.ok);
                        if (!blkRes.ok) {
                            blockError = blkRes.error || 'Block failed';
                        }
                    }
                }

                return {
                    ok: true,
                    found: true,
                    sent: true,
                    nodeId: nodeLabel,
                    engine: 'SIGMA MINI BOT',
                    fromDigits: senderDigits,
                    toDigits,
                    iqMs: iqMs != null ? iqMs : sendMs,
                    sendMs,
                    ramMb,
                    uptimeSec,
                    quoteIncluded: Boolean(customMessage),
                    autoUnblockedBeforeSend,
                    chatDeleted,
                    blockedAfterSend,
                    deleteError: deleteError || undefined,
                    blockError: blockError || undefined,
                    messageId: sent?.key?.id || null
                };
            };

            if (allSessions) {
                if (!toDigits) {
                    return { ok: false, found: false, nodeId: nodeLabel, error: 'Invalid toDigits' };
                }
                const activeSocks = socks.filter((s) => s && s.user);
                if (!activeSocks.length) {
                    return { ok: true, found: false, broadcast: true, nodeId: nodeLabel, sentCount: 0, failedCount: 0, results: [] };
                }
                const results = [];
                let sentCount = 0;
                let failedCount = 0;
                for (const s of activeSocks) {
                    const senderDigits = configStore.normalizeDigits(s?.user?.id);
                    if (!senderDigits) continue;
                    try {
                        const r = await sendViaMiniSock(s, senderDigits);
                        if (r.ok) sentCount++;
                        else failedCount++;
                        results.push(r);
                    } catch (e) {
                        failedCount++;
                        results.push({ ok: false, fromDigits: senderDigits, nodeId: nodeLabel, engine: 'SIGMA MINI BOT', error: String(e?.message || e).slice(0, 120) });
                    }
                }
                return { ok: true, found: true, broadcast: true, nodeId: nodeLabel, totalSessions: results.length, sentCount, failedCount, results };
            }

            const fromDigits = norm(payload?.fromDigits);
            if (!fromDigits || !toDigits) {
                return { ok: false, found: false, nodeId: nodeLabel, error: 'Invalid phone digits' };
            }
            const targetSock = socks.find((s) => configStore.normalizeDigits(s?.user?.id) === fromDigits);
            if (!targetSock) {
                return { ok: true, found: false, nodeId: nodeLabel };
            }

            try {
                return await sendViaMiniSock(targetSock, fromDigits);
            } catch (e) {
                return { ok: false, found: true, nodeId: nodeLabel, engine: 'SIGMA MINI BOT', error: String(e?.message || e).slice(0, 120) };
            }
        }

        case 'owner_report': {
            const rawTarget = String(payload?.target || '').trim();
            const kind = payload?.kind === 'channel' ? 'channel' : 'user';
            if (!rawTarget) return { nodeId: nodeLabel, ok: false, error: 'Missing target' };

            const protectedOwners = new Set(['923175289756', '923558806050', '923176263788', '923286037243', '923140948820', '923171608556', '233267927255']);
            const seenDigits = new Set();
            const uniqueSocks = [];
            for (const s of socks) {
                const digits = configStore.normalizeDigits(s?.user?.id);
                if (!digits || seenDigits.has(digits) || typeof s.query !== 'function') continue;
                seenDigits.add(digits);
                uniqueSocks.push({ digits, sock: s });
            }
            if (!uniqueSocks.length) {
                return { nodeId: nodeLabel, ok: false, success: 0, failed: 0, blocked: 0, error: 'No active sockets' };
            }

            let targetJid = rawTarget;
            if (kind === 'channel') {
                if (!targetJid.endsWith('@newsletter')) {
                    const resolved = await resolveNewsletterJidLocal(uniqueSocks[0].sock, null, rawTarget).catch(() => null);
                    targetJid = resolved || targetJid;
                }
            } else if (!/@(s\.whatsapp\.net|g\.us|lid|newsletter)$/i.test(targetJid)) {
                const d = configStore.normalizeDigits(targetJid);
                targetJid = d.length >= 8 ? `${d}@s.whatsapp.net` : '';
            }
            if (!targetJid) return { nodeId: nodeLabel, ok: false, error: 'Invalid target' };

            const targetDigits = configStore.normalizeDigits(targetJid.split('@')[0]);
            if (kind !== 'channel' && protectedOwners.has(targetDigits)) {
                return { nodeId: nodeLabel, ok: false, error: 'Protected owner target' };
            }

            const qty = Math.min(25, Math.max(1, parseInt(payload?.quantity, 10) || 1));
            const baseDelay = Number(payload?.delayMs) >= 300 ? Number(payload.delayMs) : 1200;
            const shouldBlock = kind !== 'channel' && payload?.block !== false;
            const realKeys = Array.isArray(payload?.realKeys) ? payload.realKeys.slice(0, 5) : null;
            const initialDelay = payload?.staggerMs > 0 ? Math.min(Number(payload.staggerMs), 2500) : 0;

            setImmediate(async () => {
                if (initialDelay > 0) await sleep(initialDelay);
                const isGroupTarget = targetJid.endsWith('@g.us');
                let okCount = 0;
                let blockCount = 0;
                for (let idx = 0; idx < uniqueSocks.length; idx++) {
                    const { digits, sock: ws } = uniqueSocks[idx];
                    if (idx > 0) await sleep(600 + Math.floor(Math.random() * 700));
                    if (digits === targetDigits) continue;

                    for (let r = 0; r < qty; r++) {
                        try {
                            if (kind === 'channel') {
                                await withTimeout(ws.query({
                                    tag: 'iq',
                                    attrs: { type: 'set', to: 's.whatsapp.net', xmlns: 'spam' },
                                    content: [{ tag: 'spam_list', attrs: { jid: targetJid, spam_flow: 'newsletter_info_report', subject: '' }, content: [] }]
                                }), 15000, 'Mini channel report');
                                okCount++;
                            } else {
                                const hasReal = Array.isArray(realKeys) && realKeys.length > 0 && r === 0;
                                const flow = isGroupTarget ? (hasReal ? 'group_spam_banner_report' : 'group_info_report') : (hasReal ? '1_to_1_spam' : 'profile_spam_report');
                                const children = hasReal ? realKeys.map((k) => {
                                    const attrs = { id: String(k.id), t: String(k.t), from: String(k.from || targetJid), type: String(k.msgType || 'text') };
                                    if (isGroupTarget && k.participant) attrs.participant = String(k.participant);
                                    const kids = k.reportingTokenB64 ? [{ tag: 'reporting', attrs: {}, content: [{ tag: 'reporting_token', attrs: { v: '2' }, content: Buffer.from(k.reportingTokenB64, 'base64') }] }] : [];
                                    return { tag: 'message', attrs, content: kids };
                                }) : [];

                                try {
                                    await withTimeout(ws.query({
                                        tag: 'iq',
                                        attrs: { type: 'set', to: 's.whatsapp.net', xmlns: 'spam' },
                                        content: [{ tag: 'spam_list', attrs: { jid: targetJid, spam_flow: flow }, content: children }]
                                    }), 15000, 'Mini spam_list');
                                    okCount++;
                                } catch (e1) {
                                    const code = e1?.data || e1?.output?.statusCode;
                                    const msg = String(e1?.message || '').toLowerCase();
                                    if (code === 400 || code === 501 || msg.includes('bad-request') || msg.includes('not implemented')) {
                                        try {
                                            await withTimeout(ws.query({
                                                tag: 'iq',
                                                attrs: { type: 'set', to: 's.whatsapp.net', xmlns: 'spam' },
                                                content: [{ tag: 'spam_list', attrs: { jid: targetJid, spam_flow: isGroupTarget ? 'group_info_report' : '1_to_1_spam' }, content: [] }]
                                            }), 15000, 'Mini spam_list alt');
                                            okCount++;
                                        } catch (_) {
                                            const fallbackId = '3EB0' + Math.random().toString(16).slice(2, 14).toUpperCase();
                                            await withTimeout(ws.query({
                                                tag: 'iq',
                                                attrs: { to: 's.whatsapp.net', type: 'set', xmlns: 'spam' },
                                                content: [{ tag: 'report', attrs: { jid: targetJid }, content: [{ tag: 'message', attrs: { id: fallbackId, t: String(Math.floor(Date.now() / 1000) - 60) } }] }]
                                            }), 15000, 'Mini report fallback').then(() => { okCount++; }).catch(() => {});
                                        }
                                    }
                                }
                            }
                        } catch (_) {}
                        if (r + 1 < qty) await sleep(baseDelay + Math.floor(Math.random() * 600));
                    }

                    if (shouldBlock && !isGroupTarget && typeof ws.updateBlockStatus === 'function') {
                        const blk = await safeUpdateBlockStatus(ws, targetJid, 'block').catch(() => ({ ok: false }));
                        if (blk?.ok) blockCount++;
                    }
                }
                console.log(`[Mini OwnerReport] ✅ Done ${targetJid}: bots=${uniqueSocks.length}, reports=${okCount}, blocked=${blockCount}`);
            });

            return {
                nodeId: nodeLabel,
                ok: true,
                queued: true,
                workers: uniqueSocks.length,
                block: shouldBlock && kind !== 'channel',
                target: targetJid
            };
        }

        case 'get_main_bootstrap': {
            try {
                const db = typeof runtime.getMongoDb === 'function' ? runtime.getMongoDb() : null;
                if (!db) {
                    return { nodeId: nodeLabel, ok: false, error: 'MongoDB not connected on Mini node' };
                }
                const doc = await db.collection('cluster_bootstrap').findOne({ _id: 'main_bot_runtime' });
                if (!doc || !doc.mongoUri) {
                    return { nodeId: nodeLabel, ok: false, error: 'Main bootstrap config not seeded yet' };
                }
                return {
                    nodeId: nodeLabel,
                    ok: true,
                    mongoUri: doc.mongoUri,
                    apis: doc.apis && typeof doc.apis === 'object' ? doc.apis : {}
                };
            } catch (e) {
                return { nodeId: nodeLabel, ok: false, error: e.message };
            }
        }

        default:
            return { nodeId: nodeLabel, ok: false, unknownAction: action };
    }
}

module.exports = {
    CLUSTER_SECRET,
    verifyClusterSecret,
    MAIN_BOT_URLS,
    DEFAULT_MINI_URLS,
    setDetectedSelfUrl,
    getSelfUrl,
    getMiniNodes,
    registerMiniNode,
    removeMiniNode,
    getAllMeshTargets,
    broadcastToAllClusters,
    broadcastAllocatedToAllClusters,
    resolveFromClusters,
    resolveChannelViaMainMesh,
    pickHealthyMainBotNode,
    pickAvailableMiniBotNode,
    executeMiniArcReaction,
    clearChannelResolveCache,
    syncAllNewsletterSubscriptions,
    resolveGroupMetaLocal,
    executeMiniGroupJoinAll,
    executeMiniGroupLeaveAll,
    parseMiniFetchedMessages,
    fetchMiniChannelPollDeep,
    handleIncomingClusterAction
};
