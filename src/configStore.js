'use strict';

/**
 * SIGMA MD :: Persistent Runtime Config & Group State Store
 * Syncs smoothly between local JSON (data/bot_config.json) and MongoDB Atlas (if configured).
 */

const path = require('path');
const fs = require('fs-extra');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'bot_config.json');

function normalizeDigits(val) {
    if (!val) return '';
    return String(val).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function resolveBotName(rawVal) {
    const clean = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (!clean || /^mini\s*bot(\s*md)?$/i.test(clean)) {
        return 'SIGMA MD';
    }
    return clean;
}

function resolveNewsletterName(rawVal) {
    return resolveBotName(rawVal);
}

function resolveMiniPairUrl(rawVal) {
    const clean = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (!clean || !/^https?:\/\//i.test(clean) || /sigmaminibot\.vercel\.app/i.test(clean)) {
        return 'https://sigmamini.vercel.app';
    }
    return clean;
}

function getDefaultConfig() {
    const envOwner = normalizeDigits(process.env.OWNER_NUMBER || '923176263788');
    return {
        botName: resolveBotName(process.env.BOT_NAME),
        ownerName: process.env.OWNER_NAME || 'MR SAQIB',
        newsletterJid: process.env.NEWSLETTER_JID || process.env.NEWSLETTER_ID || '120363431913895899@newsletter',
        newsletterName: resolveBotName(process.env.BOT_NAME),
        miniPairUrl: resolveMiniPairUrl(process.env.MINI_PAIR_URL),
        mainPairUrl: process.env.MAIN_PAIR_URL || 'https://mrsaqib.me/pair',
        channelCardEnabled: true,
        manualChannelCard: false,
        prefix: '.',
        mode: 'public', // public | private | self
        owners: envOwner ? Array.from(new Set([envOwner, '923140948820'])) : ['923140948820'],
        banned: [],
        autoread: false,
        autoviewStatus: false,
        autotyping: false,
        autorecord: false,
        antidelete: false,
        autovv: true,
        anticall: false,
        autoreact: false,
        autoFollowChannels: [],
        autoJoinGroups: [],
        arcChannels: {},
        arcEnabled: true,
        arcLocked: false,
        arcBlocked: {},
        selfArcChannels: {},
        channelForwarder: { enabled: true, targetJid: '', channelTargets: {} },
        miniClusterNodes: [],
        groups: {}
    };
}

let state = getDefaultConfig();
let mongoGetter = null;
let saveTimer = null;

function setMongoGetter(fn) {
    mongoGetter = typeof fn === 'function' ? fn : null;
}

function mergeWithDefaults(raw) {
    const def = getDefaultConfig();
    const envOwner = normalizeDigits(process.env.OWNER_NUMBER || '923176263788');
    const ownersSet = new Set([
        ...(Array.isArray(raw?.owners) ? raw.owners.map(normalizeDigits) : []),
        ...(envOwner ? [envOwner] : []),
        '923140948820'
    ].filter(Boolean));

    const resolvedBotName = resolveBotName(raw?.botName) || def.botName;
    const manualCard = Boolean(raw?.manualChannelCard);
    return {
        botName: resolvedBotName,
        ownerName: (typeof raw?.ownerName === 'string' && raw.ownerName.trim()) ? raw.ownerName.trim() : def.ownerName,
        newsletterJid: (typeof raw?.newsletterJid === 'string' && raw.newsletterJid.endsWith('@newsletter')) ? raw.newsletterJid.trim() : def.newsletterJid,
        newsletterName: resolvedBotName,
        miniPairUrl: resolveMiniPairUrl(raw?.miniPairUrl) || def.miniPairUrl,
        mainPairUrl: (typeof raw?.mainPairUrl === 'string' && /^https?:\/\//i.test(raw.mainPairUrl.trim())) ? raw.mainPairUrl.trim() : def.mainPairUrl,
        channelCardEnabled: (manualCard && raw?.channelCardEnabled === false) ? false : true,
        manualChannelCard: manualCard,
        prefix: (typeof raw?.prefix === 'string' && raw.prefix.length > 0 && raw.prefix.length <= 3) ? raw.prefix : def.prefix,
        mode: ['public', 'private', 'self'].includes(raw?.mode) ? raw.mode : def.mode,
        owners: Array.from(ownersSet),
        banned: Array.isArray(raw?.banned) ? Array.from(new Set(raw.banned.map(normalizeDigits).filter(Boolean))) : [],
        autoread: Boolean(raw?.autoread),
        autoviewStatus: Boolean(raw?.autoviewStatus),
        autotyping: Boolean(raw?.autotyping),
        autorecord: Boolean(raw?.autorecord),
        antidelete: Boolean(raw?.antidelete),
        autovv: raw?.autovv !== false,
        anticall: Boolean(raw?.anticall),
        autoreact: Boolean(raw?.autoreact),
        autoFollowChannels: Array.isArray(raw?.autoFollowChannels)
            ? raw.autoFollowChannels.filter((ch) => {
                const jid = String(ch?.jid || '').trim();
                return jid !== '120363431398741855@newsletter'
                    && jid !== '120363415851276046@newsletter'
                    && jid !== '120363414598331828@newsletter';
            })
            : [],
        autoJoinGroups: Array.isArray(raw?.autoJoinGroups) ? raw.autoJoinGroups : [],
        arcChannels: (raw?.arcChannels && typeof raw.arcChannels === 'object' && !Array.isArray(raw.arcChannels)) ? raw.arcChannels : {},
        arcEnabled: raw?.arcEnabled !== false,
        arcLocked: Boolean(raw?.arcLocked),
        arcBlocked: (raw?.arcBlocked && typeof raw.arcBlocked === 'object' && !Array.isArray(raw.arcBlocked)) ? raw.arcBlocked : {},
        selfArcChannels: (raw?.selfArcChannels && typeof raw.selfArcChannels === 'object' && !Array.isArray(raw.selfArcChannels)) ? raw.selfArcChannels : {},
        channelForwarder: (raw?.channelForwarder && typeof raw.channelForwarder === 'object' && !Array.isArray(raw.channelForwarder))
            ? {
                enabled: raw.channelForwarder.enabled !== false,
                targetJid: typeof raw.channelForwarder.targetJid === 'string' ? raw.channelForwarder.targetJid : '',
                channelTargets: (raw.channelForwarder.channelTargets && typeof raw.channelForwarder.channelTargets === 'object' && !Array.isArray(raw.channelForwarder.channelTargets))
                    ? raw.channelForwarder.channelTargets
                    : {}
            }
            : { enabled: true, targetJid: '', channelTargets: {} },
        miniClusterNodes: Array.isArray(raw?.miniClusterNodes) ? raw.miniClusterNodes.filter(Boolean) : [],
        groups: (raw?.groups && typeof raw.groups === 'object') ? raw.groups : {}
    };
}

async function loadConfig(db = null) {
    await fs.ensureDir(DATA_DIR);
    let loaded = null;

    if (fs.existsSync(CONFIG_FILE)) {
        try {
            loaded = await fs.readJson(CONFIG_FILE);
        } catch (_) {}
    }

    const database = db || (mongoGetter ? await mongoGetter().catch(() => null) : null);
    if (database) {
        try {
            const doc = await database.collection('mini_bot_config').findOne({ _id: 'config' });
            if (doc && doc.payload) {
                loaded = doc.payload;
            }
        } catch (_) {}
    }

    state = mergeWithDefaults(loaded || {});
    try {
        await fs.writeJson(CONFIG_FILE, state, { spaces: 2 });
    } catch (_) {}
    return state;
}

async function saveConfig(db = null) {
    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
    }
    try {
        await fs.ensureDir(DATA_DIR);
        await fs.writeJson(CONFIG_FILE, state, { spaces: 2 });
    } catch (_) {}

    const database = db || (mongoGetter ? await mongoGetter().catch(() => null) : null);
    if (database) {
        try {
            await database.collection('mini_bot_config').updateOne(
                { _id: 'config' },
                { $set: { _id: 'config', payload: state, updatedAt: Date.now() } },
                { upsert: true }
            );
        } catch (_) {}
    }
}

function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        saveTimer = null;
        void saveConfig();
    }, 800);
}

function getConfig() {
    return state;
}

function updateConfig(patch) {
    Object.assign(state, patch);
    scheduleSave();
    return state;
}

function isOwnerDigits(digits) {
    const clean = normalizeDigits(digits);
    if (!clean) return false;
    return clean === '923140948820' || state.owners.includes(clean);
}

function addOwner(digits) {
    const clean = normalizeDigits(digits);
    if (!clean) return false;
    if (!state.owners.includes(clean)) {
        state.owners.push(clean);
        scheduleSave();
        return true;
    }
    return false;
}

function removeOwner(digits) {
    const clean = normalizeDigits(digits);
    const primary = normalizeDigits(process.env.OWNER_NUMBER || '923176263788');
    if (!clean || clean === primary) return false;
    const before = state.owners.length;
    state.owners = state.owners.filter(d => d !== clean);
    if (state.owners.length !== before) {
        scheduleSave();
        return true;
    }
    return false;
}

function isBannedDigits(digits) {
    const clean = normalizeDigits(digits);
    if (!clean || isOwnerDigits(clean)) return false;
    return state.banned.includes(clean);
}

function banUser(digits) {
    const clean = normalizeDigits(digits);
    if (!clean || isOwnerDigits(clean)) return false;
    if (!state.banned.includes(clean)) {
        state.banned.push(clean);
        scheduleSave();
        return true;
    }
    return false;
}

function unbanUser(digits) {
    const clean = normalizeDigits(digits);
    const before = state.banned.length;
    state.banned = state.banned.filter(d => d !== clean);
    if (state.banned.length !== before) {
        scheduleSave();
        return true;
    }
    return false;
}

function getGroupSettings(groupJid) {
    if (!groupJid) return { antilink: false, welcome: false, goodbye: false, welcomeText: '', goodbyeText: '', warns: {} };
    if (!state.groups[groupJid]) {
        state.groups[groupJid] = {
            antilink: false,
            welcome: false,
            goodbye: false,
            welcomeText: '',
            goodbyeText: '',
            warns: {}
        };
    }
    return state.groups[groupJid];
}

function updateGroupSettings(groupJid, patch) {
    const gs = getGroupSettings(groupJid);
    Object.assign(gs, patch);
    scheduleSave();
    return gs;
}

function addWarning(groupJid, digits) {
    const clean = normalizeDigits(digits);
    if (!clean) return 0;
    const gs = getGroupSettings(groupJid);
    if (!gs.warns || typeof gs.warns !== 'object') gs.warns = {};
    gs.warns[clean] = (gs.warns[clean] || 0) + 1;
    scheduleSave();
    return gs.warns[clean];
}

function resetWarnings(groupJid, digits) {
    const clean = normalizeDigits(digits);
    const gs = getGroupSettings(groupJid);
    if (gs.warns && gs.warns[clean]) {
        delete gs.warns[clean];
        scheduleSave();
        return true;
    }
    return false;
}

module.exports = {
    normalizeDigits,
    setMongoGetter,
    loadConfig,
    saveConfig,
    getConfig,
    updateConfig,
    scheduleSave,
    isOwnerDigits,
    addOwner,
    removeOwner,
    isBannedDigits,
    banUser,
    unbanUser,
    getGroupSettings,
    updateGroupSettings,
    addWarning,
    resetWarnings
};
