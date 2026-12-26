'use strict';

/**
 * SIGMA MD :: Customizable Boost, Timing & Quota Manager
 * ============================================================================
 * Shared settings & cluster pacing scheduler for Mini Bot:
 *   - .chreact / .react       (count + duration, e.g. 100 1h)
 *   - .chvote / .vote1..4     (count + duration, e.g. 150 1h)
 *   - .chfollow / .chboost    (count + duration, e.g. 200 1h)
 *   - .arc (Auto-React)       (per-post count + spread duration + optional TTL)
 *   - .chautoreact            (followed-channel auto-react toggles & limits)
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const { httpClient } = require('./mediaHelper');

const DATA_DIR = path.join(__dirname, '..', 'data');
const BOOST_FILE = path.join(DATA_DIR, 'boost_settings.json');

const DEFAULT_SETTINGS = {
    react: { count: 0, durationMs: 0 },
    vote: { count: 0, durationMs: 0 },
    follow: { count: 0, durationMs: 0 },
    arc: { count: 0, durationMs: 0, ttlMs: 0 },
    autoreact: { enabled: true, count: 0, durationMs: 0 },
    updatedAt: 0
};

let cachedSettings = null;
const activeJobs = new Map();
let jobSeq = 1;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizeSection(raw = {}, def = { count: 0, durationMs: 0 }) {
    const out = {
        count: Math.max(0, Math.min(50000, parseInt(raw?.count ?? def.count, 10) || 0)),
        durationMs: Math.max(0, Math.min(7 * 24 * 3600 * 1000, Number(raw?.durationMs ?? def.durationMs) || 0))
    };
    if (Object.prototype.hasOwnProperty.call(def, 'ttlMs')) {
        out.ttlMs = Math.max(0, Math.min(30 * 24 * 3600 * 1000, Number(raw?.ttlMs ?? def.ttlMs) || 0));
    }
    if (Object.prototype.hasOwnProperty.call(def, 'enabled')) {
        out.enabled = raw?.enabled !== undefined ? Boolean(raw.enabled) : Boolean(def.enabled);
    }
    return out;
}

function loadSettings() {
    if (cachedSettings) return cachedSettings;
    let raw = null;
    try {
        if (fs.existsSync(BOOST_FILE)) {
            raw = JSON.parse(fs.readFileSync(BOOST_FILE, 'utf8'));
        }
    } catch (_) {}
    const r = raw && typeof raw === 'object' ? raw : {};
    cachedSettings = {
        react: normalizeSection(r.react, DEFAULT_SETTINGS.react),
        vote: normalizeSection(r.vote, DEFAULT_SETTINGS.vote),
        follow: normalizeSection(r.follow, DEFAULT_SETTINGS.follow),
        arc: normalizeSection(r.arc, DEFAULT_SETTINGS.arc),
        autoreact: normalizeSection(r.autoreact, DEFAULT_SETTINGS.autoreact),
        updatedAt: Number(r.updatedAt) || Date.now()
    };
    return cachedSettings;
}

function saveSettings(next) {
    const merged = {
        react: normalizeSection(next?.react, DEFAULT_SETTINGS.react),
        vote: normalizeSection(next?.vote, DEFAULT_SETTINGS.vote),
        follow: normalizeSection(next?.follow, DEFAULT_SETTINGS.follow),
        arc: normalizeSection(next?.arc, DEFAULT_SETTINGS.arc),
        autoreact: normalizeSection(next?.autoreact, DEFAULT_SETTINGS.autoreact),
        updatedAt: Date.now()
    };
    cachedSettings = merged;
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(BOOST_FILE, JSON.stringify(merged, null, 2), 'utf8');
    } catch (_) {}
    return merged;
}

function getSection(name) {
    const s = loadSettings();
    return s[name] || { count: 0, durationMs: 0 };
}

function updateSection(name, patch = {}) {
    const s = loadSettings();
    if (!DEFAULT_SETTINGS[name]) return s;
    const next = {
        ...s,
        [name]: normalizeSection({ ...s[name], ...patch }, DEFAULT_SETTINGS[name])
    };
    return saveSettings(next);
}

function resetSettings() {
    return saveSettings({
        react: { count: 0, durationMs: 0 },
        vote: { count: 0, durationMs: 0 },
        follow: { count: 0, durationMs: 0 },
        arc: { count: 0, durationMs: 0, ttlMs: 0 },
        autoreact: { enabled: true, count: 0, durationMs: 0 }
    });
}

function parseDurationMs(token) {
    if (token == null) return null;
    const raw = String(token).trim().toLowerCase();
    if (!raw) return null;
    if (['0', '0s', '0m', '0h', 'instant', 'fast', 'none', 'off', 'unlimited'].includes(raw)) return 0;
    const m = raw.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/i);
    if (!m) return null;
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val) || val < 0) return null;
    const unit = m[2][0].toLowerCase();
    if (unit === 's') return Math.round(val * 1000);
    if (unit === 'm') return Math.round(val * 60 * 1000);
    if (unit === 'h') return Math.round(val * 3600 * 1000);
    if (unit === 'd') return Math.round(val * 86400 * 1000);
    return null;
}

function formatDuration(ms) {
    const n = Math.max(0, Number(ms) || 0);
    if (n <= 0) return 'Instant';
    const totalSec = Math.round(n / 1000);
    if (totalSec < 60) return `${totalSec}s`;
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const parts = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    if (s && parts.length === 0) parts.push(`${s}s`);
    return parts.join(' ') || '0s';
}

function extractBoostOverrides(tokens = [], defaults = {}, opts = {}) {
    const list = Array.isArray(tokens) ? tokens.map((t) => String(t || '').trim()).filter(Boolean) : [];
    let count = Math.max(0, Number(defaults?.count) || 0);
    let durationMs = Math.max(0, Number(defaults?.durationMs) || 0);
    let ttlMs = Math.max(0, Number(defaults?.ttlMs) || 0);
    let delayMs = Number(defaults?.delayMs) >= 0 ? Number(defaults.delayMs) : 1500;
    let hasExplicitCount = false;
    let hasExplicitDuration = false;
    let numericSkipped = 0;
    const skipFirstNums = Number(opts?.skipFirstNumeric) || 0;
    const remainingTokens = [];

    for (const tok of list) {
        const low = tok.toLowerCase();

        const pCount = low.match(/^(?:count|c|qty|limit|max)[:=](\d+|all|unlimited)$/i);
        if (pCount) {
            count = (pCount[1] === 'all' || pCount[1] === 'unlimited') ? 0 : Math.min(50000, parseInt(pCount[1], 10) || 0);
            hasExplicitCount = true;
            continue;
        }
        const pTime = low.match(/^(?:time|t|dur|duration|window)[:=](.+)$/i);
        if (pTime) {
            const parsed = parseDurationMs(pTime[1]);
            if (parsed !== null) {
                durationMs = parsed;
                hasExplicitDuration = true;
                continue;
            }
        }
        const pTtl = low.match(/^(?:for|ttl|exp|expire|active)[:=](.+)$/i);
        if (pTtl) {
            const parsed = parseDurationMs(pTtl[1]);
            if (parsed !== null) {
                ttlMs = parsed;
                continue;
            }
        }
        const pDelay = low.match(/^(?:delay|gap|wait)[:=](.+)$/i);
        if (pDelay) {
            const parsed = parseDurationMs(pDelay[1]);
            if (parsed !== null) {
                delayMs = parsed;
                continue;
            }
        }

        const bareDur = parseDurationMs(low);
        if (bareDur !== null && /[a-z]/i.test(low)) {
            durationMs = bareDur;
            hasExplicitDuration = true;
            continue;
        }

        if (low === 'all' || low === 'unlimited') {
            count = 0;
            hasExplicitCount = true;
            continue;
        }

        if (/^\d{1,5}$/.test(low)) {
            if (numericSkipped < skipFirstNums) {
                numericSkipped++;
                remainingTokens.push(tok);
                continue;
            }
            count = Math.min(50000, parseInt(low, 10) || 0);
            hasExplicitCount = true;
            continue;
        }

        remainingTokens.push(tok);
    }

    return { count, durationMs, ttlMs, delayMs, hasExplicitCount, hasExplicitDuration, remainingTokens };
}

function createJob(meta = {}) {
    const id = `job_${Date.now().toString(36)}_${jobSeq++}`;
    const job = {
        id,
        kind: meta.kind || 'boost',
        target: meta.target || '',
        channelName: meta.channelName || meta.target || 'Channel',
        total: Number(meta.total) || 0,
        done: 0,
        failed: 0,
        startedAt: Date.now(),
        durationMs: Number(meta.durationMs) || 0,
        cancelled: false
    };
    activeJobs.set(id, job);
    while (activeJobs.size > 50) {
        const oldest = activeJobs.keys().next().value;
        activeJobs.delete(oldest);
    }
    return job;
}

function finishJob(id) {
    activeJobs.delete(id);
}

function listActiveJobs() {
    const out = [];
    for (const j of activeJobs.values()) {
        if (!j.cancelled) out.push({ ...j });
    }
    return out;
}

function stopJobs(kindFilter = '') {
    const filter = String(kindFilter || '').trim().toLowerCase();
    let count = 0;
    for (const j of activeJobs.values()) {
        if (!filter || filter === 'all' || j.kind.toLowerCase().includes(filter)) {
            if (!j.cancelled) {
                j.cancelled = true;
                count++;
            }
        }
    }
    return count;
}

async function runPacedQueue(items, workerFn, opts = {}) {
    const list = Array.isArray(items) ? items : [];
    const total = list.length;
    if (total === 0) return { success: 0, failed: 0, cancelled: false };

    const durationMs = Math.max(0, Number(opts.durationMs) || 0);
    const minGapMs = Math.max(180, Number(opts.minGapMs) || 250);
    const startOffsetMs = Math.max(0, Number(opts.startOffsetMs) || 0);
    const intervalMs = (durationMs > 0 && total > 1)
        ? Math.max(minGapMs, Math.floor(durationMs / total))
        : minGapMs;

    const job = opts.trackJob !== false
        ? createJob({
            kind: opts.kind || 'boost',
            target: opts.target || '',
            channelName: opts.channelName || '',
            total,
            durationMs
        })
        : { id: 'inline', done: 0, failed: 0, cancelled: false };

    let success = 0;
    let failed = 0;
    try {
        if (startOffsetMs > 0) {
            let waited = 0;
            while (waited < startOffsetMs && !job.cancelled) {
                const chunk = Math.min(2000, startOffsetMs - waited);
                await sleep(chunk);
                waited += chunk;
            }
        }
        for (let i = 0; i < total; i++) {
            if (job.cancelled) break;
            try {
                const res = await workerFn(list[i], i, job);
                if (res === false) failed++;
                else success++;
            } catch (_) {
                failed++;
            }
            job.done = success + failed;
            job.failed = failed;

            if (i < total - 1 && !job.cancelled) {
                const jitter = Math.floor(Math.random() * Math.min(400, Math.round(intervalMs * 0.15)));
                const waitMs = Math.max(minGapMs, intervalMs + jitter);
                if (waitMs <= 2500) {
                    await sleep(waitMs);
                } else {
                    let elapsed = 0;
                    while (elapsed < waitMs && !job.cancelled) {
                        const chunk = Math.min(2000, waitMs - elapsed);
                        await sleep(chunk);
                        elapsed += chunk;
                    }
                }
            }
        }
    } finally {
        if (opts.trackJob !== false) finishJob(job.id);
    }

    return { success, failed, cancelled: Boolean(job.cancelled), jobId: job.id };
}

async function allocateClusterQuotas({ totalCount = 0, localCapacity = 1, remoteUrls = [], durationMs = 0 } = {}) {
    const cleanCount = Math.max(0, Number(totalCount) || 0);
    const cleanDuration = Math.max(0, Number(durationMs) || 0);
    const urls = Array.isArray(remoteUrls) ? remoteUrls.filter(Boolean) : [];

    const probed = await Promise.all(
        urls.map(async (url) => {
            try {
                const res = await httpClient.get(`${String(url).replace(/\/+$/, '')}/health`, { timeout: 1400 });
                const d = res?.data || {};
                const cap = typeof d.activeSessions === 'number'
                    ? d.activeSessions
                    : (typeof d.pairedSessions === 'number' ? d.pairedSessions : (d.connected ? 1 : 0));
                return { url, activeSessions: Math.max(0, Number(cap) || 0), online: res.status === 200 };
            } catch (_) {
                return { url, activeSessions: 1, online: false };
            }
        })
    );

    const activeRemotes = probed.filter((n) => n.online && n.activeSessions > 0);
    const effectiveRemotes = activeRemotes.length > 0 ? activeRemotes : probed;

    if (cleanCount <= 0) {
        const totalNodes = 1 + effectiveRemotes.length;
        const maxOffset = cleanDuration > 5000 ? Math.min(25000, Math.floor(cleanDuration / Math.max(2, totalNodes))) : 0;
        return {
            localQuota: localCapacity,
            remoteQuotas: effectiveRemotes.map((n, idx) => ({
                ...n,
                quota: 0,
                durationMs: cleanDuration,
                startOffsetMs: maxOffset > 0 ? ((idx + 1) * maxOffset) % Math.max(1000, cleanDuration) : 0
            })),
            estimatedTotal: localCapacity + effectiveRemotes.reduce((s, n) => s + (n.activeSessions || 1), 0)
        };
    }

    const buckets = [
        { kind: 'local', cap: Math.max(0, localCapacity), quota: 0 },
        ...effectiveRemotes.map((n) => ({ kind: 'remote', node: n, cap: Math.max(1, n.activeSessions || 1), quota: 0 }))
    ];

    let remaining = cleanCount;
    let progressed = true;
    while (remaining > 0 && progressed) {
        progressed = false;
        for (const b of buckets) {
            if (remaining <= 0) break;
            if (b.quota < b.cap) {
                b.quota++;
                remaining--;
                progressed = true;
            }
        }
    }

    const localQuota = buckets[0].quota;
    const assignedRemotes = buckets
        .slice(1)
        .filter((b) => b.quota > 0)
        .map((b, idx, arr) => ({
            ...b.node,
            quota: b.quota,
            durationMs: cleanDuration,
            startOffsetMs: cleanDuration > 5000
                ? Math.floor((idx * cleanDuration) / Math.max(1, arr.length * Math.max(1, b.quota)))
                : 0
        }));

    return {
        localQuota,
        remoteQuotas: assignedRemotes,
        estimatedTotal: cleanCount - remaining
    };
}

function formatDashboard(prefix = '.') {
    const s = loadSettings();
    const jobs = listActiveJobs();
    const fmt = (sec) => `${sec.count > 0 ? `${sec.count}x` : 'All'} | ⏳ ${formatDuration(sec.durationMs)}`;
    const jobLines = jobs.length
        ? `\n┃\n┃ 🚀 *ACTIVE TIMED TASKS (${jobs.length}):*\n` + jobs.slice(0, 6).map((j) =>
            `┃ • *${j.kind.toUpperCase()}* (${j.channelName}): ${j.done}/${j.total} (${formatDuration(j.durationMs)})`
        ).join('\n')
        : '';

    return (
        `╭━━━〔 ⚙️ *CUSTOM BOOST & TIME SETTINGS* 〕━━━┈⊷\n` +
        `┃ 😊 *ChReact:* ${fmt(s.react)}\n` +
        `┃ 🗳️ *ChVote:* ${fmt(s.vote)}\n` +
        `┃ 👥 *ChFollow:* ${fmt(s.follow)}\n` +
        `┃ ⚡ *ARC Auto-React:* ${fmt(s.arc)}${s.arc.ttlMs > 0 ? ` | TTL: ${formatDuration(s.arc.ttlMs)}` : ''}\n` +
        `┃ 🧲 *Followed Auto-React:* ${s.autoreact.enabled !== false ? '🟢 ON' : '🔴 OFF'} (${fmt(s.autoreact)})${jobLines}\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷\n\n` +
        `📌 *Customize Commands:*\n` +
        `• *${prefix}chconfig react <count|all> <time>* (e.g. \`100 1h\`)\n` +
        `• *${prefix}chconfig vote <count|all> <time>* (e.g. \`150 1h\`)\n` +
        `• *${prefix}chconfig follow <count|all> <time>* (e.g. \`200 1h\`)\n` +
        `• *${prefix}chconfig arc <count|all> <time>* (e.g. \`50 1h\`)\n` +
        `• *${prefix}chconfig autoreact on|off <count|all> <time>*\n` +
        `• *${prefix}booststatus* / *${prefix}booststop* | *${prefix}chconfig reset*\n\n` +
        `💡 *Direct Inline Use:*\n` +
        `\`${prefix}arc <link> ❤️🔥 50 1h\` | \`${prefix}chvote <link> 1 100 1h\`\n` +
        `\`${prefix}chreact <link> ❤️ 80 1h\` | \`${prefix}chfollow <link> 100 1h\``
    );
}

module.exports = {
    loadSettings,
    saveSettings,
    getSection,
    updateSection,
    resetSettings,
    parseDurationMs,
    formatDuration,
    extractBoostOverrides,
    createJob,
    finishJob,
    listActiveJobs,
    stopJobs,
    runPacedQueue,
    allocateClusterQuotas,
    formatDashboard
};
