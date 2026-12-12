'use strict';

/**
 * Owner-only Chat Theme, Bubble Color & Wallpaper Commands
 * ------------------------------------------------------------------
 * Uses Baileys ProtocolMessage type 34 (CHAT_THEME_SETTING) patched via
 * `src/chatThemePatch.js` to customize WhatsApp chat backgrounds,
 * bubble palettes, and custom image wallpapers.
 */

const fs = require('fs');
const { proto, downloadMediaMessage, encryptedStream } = require('@whiskeysockets/baileys');
const {
    patchServerFile,
    patchProto,
    fixWallpaperMappings,
    resolveMessagesSendPath
} = require('../chatThemePatch');

const COLORS = {
    red: 'FF0000', green: '00FF00', blue: '0000FF', yellow: 'FFFF00',
    orange: 'FF8000', pink: 'FF69B4', purple: '800080', black: '000000',
    white: 'FFFFFF', brown: 'A52A2A', grey: '808080', gray: '808080',
    cyan: '00FFFF', lime: '00FF00', gold: 'FFD700', silver: 'C0C0C0',
    maroon: '800000', navy: '000080', teal: '008080', magenta: 'FF00FF',
    violet: '8A2BE2', indigo: '4B0082', peach: 'FFDAB9', sky: '87CEEB',
    mint: '98FF98', coral: 'FF7F50', lavender: 'E6E6FA', crimson: 'DC143C',
    turquoise: '40E0D0'
};

const BUBBLES = {
    blue: 'Default-Blue@Minimal',
    tonal: 'Default-Blue@Tonal@Minimal',
    emerald: 'Emerald@Minimal',
    emeraldtonal: 'Emerald@Tonal@Minimal',
    pink: 'Pink@Minimal',
    red: 'Red@Minimal',
    royal: 'Royal-Blue@Minimal',
    purple: 'Tyrian-Purple@Minimal',
    green: 'WhatsApp-Green@Minimal'
};

const SMALL_CAPS_MAP = {
    a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
    j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
    s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ'
};

function toSmallCaps(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/[a-z]/g, (c) => SMALL_CAPS_MAP[c] || c);
}

function normalizeHex(input) {
    const name = String(input || '').trim().toLowerCase();
    if (COLORS[name]) return '#' + COLORS[name] + 'FF';
    const clean = name.replace(/^#/, '').toUpperCase();
    if (/^[0-9A-F]{6}$/.test(clean)) return '#' + clean + 'FF';
    if (/^[0-9A-F]{8}$/.test(clean)) return '#' + clean;
    return null;
}

function toArgb(input) {
    const hex = normalizeHex(input);
    if (!hex) return null;
    return (0xFF000000 | parseInt(hex.slice(1, 7), 16)) >>> 0;
}

function buildFooter(ctx) {
    const brand = (ctx.tenantConfig && ctx.tenantConfig.botName) || 'SIGMA MD';
    return `\n\n> ᴘᴏᴡᴇʀᴇᴅ ʙʏ ${toSmallCaps(brand)}`;
}

async function sendThemeSetting(sock, jid, setting, reply) {
    patchProto(proto);
    const serverState = globalThis.__stThemeServerPatch || patchServerFile();

    if (serverState === 'patched_cached') {
        await reply(
            '⚠️ sᴇʀᴠᴇʀ ᴘᴀᴛᴄʜ ᴡᴀs ᴀᴘᴘʟɪᴇᴅ ᴀғᴛᴇʀ ʙᴀɪʟᴇʏs ʟᴏᴀᴅᴇᴅ.\n' +
            'ᴘʟᴇᴀsᴇ ʀᴇsᴛᴀʀᴛ ᴛʜᴇ ʙᴏᴛ ᴏɴᴄᴇ ᴛᴏ ᴀᴄᴛɪᴠᴀᴛᴇ ᴄʜᴀᴛ ᴛʜᴇᴍᴇs.'
        );
        return 'restart';
    }
    if (typeof serverState === 'string' && serverState.startsWith('failed')) {
        await reply(`❌ ᴛʜᴇ sᴇʀᴠᴇʀ ᴘᴀᴛᴄʜ ᴄᴏᴜʟᴅ ɴᴏᴛ ʙᴇ ᴀᴘᴘʟɪᴇᴅ (${serverState}).`);
        return 'failed';
    }

    await sock.relayMessage(
        jid,
        {
            protocolMessage: {
                type: 34,
                chatThemeSetting: { settingTimestampMs: Date.now(), ...setting }
            }
        },
        { additionalAttributes: { type: 'media' } }
    );
    return 'sent';
}

function getQuotedImageContext(msg) {
    const raw = msg && msg.message;
    const ctxInfo =
        raw?.extendedTextMessage?.contextInfo ||
        raw?.imageMessage?.contextInfo ||
        raw?.videoMessage?.contextInfo ||
        null;
    const qm = ctxInfo?.quotedMessage || null;
    if (qm?.imageMessage) {
        return {
            quoted: {
                key: {
                    remoteJid: msg.key.remoteJid,
                    id: ctxInfo.stanzaId,
                    participant: ctxInfo.participant,
                    remoteJidAlt: msg.key.remoteJidAlt
                },
                message: qm
            }
        };
    }
    if (raw?.imageMessage) {
        return { quoted: msg };
    }
    return null;
}

async function handleTheme(ctx, reply, cmd) {
    const sub = (ctx.args[0] || '').toLowerCase();
    if (!sub || sub === 'list' || sub === 'help') {
        return reply(
            `🎨 *ᴄʜᴀᴛ ᴛʜᴇᴍᴇ*\n\n` +
            `${cmd} <ᴄᴏʟᴏᴜʀ> — sᴇᴛ ᴀ sᴏʟɪᴅ ʙᴀᴄᴋɢʀᴏᴜɴᴅ ᴄᴏʟᴏᴜʀ\n` +
            `${cmd} ᴏғғ — ʀᴇᴍᴏᴠᴇ ᴛʜᴇ ᴛʜᴇᴍᴇ\n\n` +
            `ᴄᴏʟᴏᴜʀs: ${Object.keys(COLORS).map(toSmallCaps).join(', ')} — ᴏʀ ʜᴇx ʟɪᴋᴇ FF0000\n\n` +
            `⚠️ *ɴᴏᴛᴇ:* ɪɴ ɢʀᴏᴜᴘs, ʙᴏᴛ ᴍᴜsᴛ ʙᴇ ᴀᴅᴍɪɴ ғᴏʀ ᴇᴠᴇʀʏᴏɴᴇ ᴛᴏ sᴇᴇ ɪᴛ.`
        );
    }
    if (sub === 'off' || sub === 'clear' || sub === 'default') {
        const res = await sendThemeSetting(ctx.sock, ctx.from, { clearTheme: true }, reply);
        if (res === 'sent') return reply('✅ ᴛʜᴇᴍᴇ ᴄʟᴇᴀʀᴇᴅ. ʙᴀᴄᴋ ᴛᴏ ᴅᴇғᴀᴜʟᴛ.');
        return null;
    }

    const argb = toArgb(sub);
    if (argb == null) return reply(`❌ ᴜɴᴋɴᴏᴡɴ ᴄᴏʟᴏᴜʀ. ᴜsᴇ ${cmd} ʟɪsᴛ.`);

    const res = await sendThemeSetting(
        ctx.sock,
        ctx.from,
        { solidColor: { backgroundLightArgb: argb, backgroundDarkArgb: argb, isDoodleEnabled: false } },
        reply
    );
    if (res === 'sent') return reply(`✅ ʙᴀᴄᴋɢʀᴏᴜɴᴅ sᴇᴛ ᴛᴏ *${sub}* ғᴏʀ ᴇᴠᴇʀʏᴏɴᴇ ɪɴ ᴛʜɪs ᴄʜᴀᴛ.`);
    return null;
}

async function handleBubble(ctx, reply, cmd) {
    const sub = (ctx.args[0] || '').toLowerCase();
    if (!sub || sub === 'list' || sub === 'help') {
        return reply(`💬 *ʙᴜʙʙʟᴇ ᴄᴏʟᴏᴜʀ*\n\n${cmd} <ɴᴀᴍᴇ> — sᴇᴛ ʙᴜʙʙʟᴇs\n\n${Object.keys(BUBBLES).join(', ')}`);
    }
    const id = BUBBLES[sub];
    if (!id) return reply(`❌ ᴜɴᴋɴᴏᴡɴ ʙᴜʙʙʟᴇ. ᴜsᴇ ${cmd} ʟɪsᴛ.`);

    const res = await sendThemeSetting(ctx.sock, ctx.from, { colorSchemeId: id }, reply);
    if (res === 'sent') return reply(`✅ ʙᴜʙʙʟᴇ ᴄᴏʟᴏᴜʀ sᴇᴛ ᴛᴏ *${sub}* ғᴏʀ ᴇᴠᴇʀʏᴏɴᴇ.`);
    return null;
}

async function handleWall(ctx, reply, cmd) {
    const qImg = getQuotedImageContext(ctx.msg);
    let media = null;

    if (qImg) {
        const buf = await downloadMediaMessage(qImg.quoted, 'buffer', {}, { logger: console });
        if (!Buffer.isBuffer(buf) || buf.length === 0) return reply('❌ ᴄᴏᴜʟᴅ ɴᴏᴛ ᴅᴏᴡɴʟᴏᴀᴅ ᴛʜᴀᴛ ɪᴍᴀɢᴇ.');
        media = buf;
    } else if (ctx.args[0] && /^https?:\/\//i.test(ctx.args[0])) {
        media = { url: ctx.args[0] };
    } else {
        return reply(`🖼️ *ᴡᴀʟʟᴘᴀᴘᴇʀ*\n\nʀᴇᴘʟʏ ᴛᴏ ᴀɴ ɪᴍᴀɢᴇ ᴡɪᴛʜ ${cmd}\nᴏʀ sᴇɴᴅ ${cmd} <ᴜʀʟ>`);
    }

    fixWallpaperMappings();
    if (typeof encryptedStream !== 'function') {
        return reply('❌ ᴛʜɪs ʙᴀɪʟᴇʏs ᴠᴇʀsɪᴏɴ ʜᴀs ɴᴏ ᴇɴᴄʀʏᴘᴛᴇᴅSᴛʀᴇᴀᴍ.');
    }

    const enc = await encryptedStream(media, 'chat-wallpaper-image', { logger: ctx.sock.logger || console });
    let directPath = null;
    try {
        const up = await ctx.sock.waUploadToServer(enc.encFilePath, {
            mediaType: 'chat-wallpaper-image',
            fileEncSha256B64: enc.fileEncSha256.toString('base64')
        });
        directPath = up && up.directPath;
    } finally {
        fs.promises.unlink(enc.encFilePath).catch(() => {});
    }

    if (!directPath) return reply('❌ ᴡᴀʟʟᴘᴀᴘᴇʀ ᴜᴘʟᴏᴀᴅ ғᴀɪʟᴇᴅ.');

    const res = await sendThemeSetting(
        ctx.sock,
        ctx.from,
        {
            customImage: {
                directPath,
                mediaKey: enc.mediaKey,
                fileEncSha256: enc.fileEncSha256,
                fileSha256: enc.fileSha256,
                dimLevel: 0
            }
        },
        reply
    );
    if (res === 'sent') return reply('✅ ᴡᴀʟʟᴘᴀᴘᴇʀ sᴇᴛ ғᴏʀ ᴇᴠᴇʀʏᴏɴᴇ ɪɴ ᴛʜɪs ᴄʜᴀᴛ.');
    return null;
}

async function handleCheck(ctx, reply) {
    globalThis.__stThemeServerPatch = patchServerFile();
    const { sendPath, pkgJsonPath } = resolveMessagesSendPath();

    let pkgVer = '?';
    try { pkgVer = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')).version || '?'; } catch (_) {}

    const src = fs.readFileSync(sendPath, 'utf8');
    const hasBranch = src.includes("return 'chat_theme';");
    const count = (src.match(/chat_theme/g) || []).length;

    let adminState = 'n/a (not a group)';
    if (ctx.isGroup) {
        try {
            const md = ctx.groupMeta || await ctx.sock.groupMetadata(ctx.from);
            const mePn = String(ctx.sock?.user?.id || '').split(':')[0].split('@')[0];
            const meLid = String(ctx.sock?.user?.lid || '').split(':')[0].split('@')[0];
            const found = (md.participants || []).find((p) => {
                const pid = String(p.id || '').split(':')[0].split('@')[0];
                const ppn = String(p.phoneNumber || '').split(':')[0].split('@')[0];
                return (mePn && (pid === mePn || ppn === mePn)) || (meLid && pid === meLid);
            });
            adminState = found ? String(Boolean(found.admin)) : 'bot not in group?';
        } catch (_) {
            adminState = 'lookup failed';
        }
    }

    return reply(
        `🔍 *ᴛʜᴇᴍᴇ ᴄʜᴇᴄᴋ*\n\n` +
        `ᴘᴀᴛᴄʜ sᴛᴀᴛᴇ: ${String(globalThis.__stThemeServerPatch)}\n` +
        `ʙᴀɪʟᴇʏs: ${pkgVer}\n` +
        `ʙʀᴀɴᴄʜ ɪɴ ғɪʟᴇ: ${hasBranch}\n` +
        `ᴄʜᴀᴛ_ᴛʜᴇᴍᴇ ᴍᴇɴᴛɪᴏɴs: ${count}\n` +
        `ʙᴏᴛ ɪs ɢʀᴏᴜᴘ ᴀᴅᴍɪɴ: ${adminState}`
    );
}

const ACTION_MAP = {
    theme: handleTheme,
    bubblecolor: handleBubble,
    wall: handleWall,
    themecheck: handleCheck
};

function makeThemeCommand(name, aliases, desc, usage, actionKey) {
    return {
        name,
        aliases,
        category: 'owner',
        desc,
        usage,
        ownerOnly: true,
        async handler(ctx) {
            const footer = buildFooter(ctx);
            const reply = (text) => ctx.sock.sendMessage(ctx.from, { text: text + footer }, ctx.quoteOpt);
            if (!ctx.isOwner) {
                return reply('❌ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ ɪs ғᴏʀ ᴛʜᴇ ʙᴏᴛ ᴏᴡɴᴇʀ ᴏɴʟʏ.');
            }
            const cmd = (ctx.prefix || '.') + ctx.commandName;
            const action = ACTION_MAP[actionKey];
            return action(ctx, reply, cmd);
        }
    };
}

module.exports = [
    makeThemeCommand(
        'theme',
        ['chattheme', 'wallcolor'],
        'Set solid chat background theme color (owner only)',
        '.theme <color|hex|off>',
        'theme'
    ),
    makeThemeCommand(
        'bubblecolor',
        ['chatbubble', 'bubblecolour'],
        'Set chat message bubble color theme (owner only)',
        '.bubblecolor <name>',
        'bubblecolor'
    ),
    makeThemeCommand(
        'wall',
        ['setwallpaper', 'chatwallpaper'],
        'Set chat wallpaper from replied image or URL (owner only)',
        '.wall <image-url|reply>',
        'wall'
    ),
    makeThemeCommand(
        'themecheck',
        ['themestatus', 'checktheme'],
        'Verify Baileys chat theme patch & group admin status (owner only)',
        '.themecheck',
        'themecheck'
    )
];
