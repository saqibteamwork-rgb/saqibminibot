'use strict';

/**
 * Baileys Chat Theme / Wallpaper Protocol & Media-Type Patcher
 * ------------------------------------------------------------------
 * Patches `@whiskeysockets/baileys`:
 *  1. `Socket/messages-send.js` -> `getMediaType` returns `'chat_theme'`
 *     for `protocolMessage.type === 34` (runs safely via `postinstall`
 *     AND early at startup before Baileys is required into module cache).
 *  2. `proto.Message.ProtocolMessage` -> adds `CHAT_THEME_SETTING = 34`
 *     and custom encoder for field 30 (`chatThemeSetting` / wire tag 242).
 *  3. `MEDIA_HKDF_KEY_MAPPING` & `MEDIA_PATH_MAP` -> registers
 *     `'chat-wallpaper-image'` for encrypted chat wallpaper uploads.
 */

const fs = require('fs');
const path = require('path');

function resolveMessagesSendPath() {
    const main = require.resolve('@whiskeysockets/baileys');
    const pkgDir = path.dirname(main);
    const parentPkg = path.join(pkgDir, '..', 'package.json');
    return {
        pkgDir,
        sendPath: path.join(pkgDir, 'Socket', 'messages-send.js'),
        pkgJsonPath: fs.existsSync(parentPkg) ? parentPkg : path.join(pkgDir, 'package.json')
    };
}

function patchServerFile() {
    try {
        const { sendPath } = resolveMessagesSendPath();
        const cachedBefore = Boolean(require.cache && require.cache[sendPath]);
        let src = fs.readFileSync(sendPath, 'utf8');
        const branchNeedle = "return 'chat_theme';";

        if (src.includes(branchNeedle)) {
            globalThis.__stThemeServerPatch = cachedBefore ? 'present' : 'present';
            return 'present';
        }

        const anchors = [
            {
                anchor: '    const getMediaType = (message) => {\n        if (message.imageMessage) {',
                replacement:
                    "    const getMediaType = (message) => {\n        if (message.protocolMessage && message.protocolMessage.type === 34) {\n            return 'chat_theme';\n        }\n        if (message.imageMessage) {"
            },
            {
                anchor: '    const getMediaType = (message) => {\r\n        if (message.imageMessage) {',
                replacement:
                    "    const getMediaType = (message) => {\r\n        if (message.protocolMessage && message.protocolMessage.type === 34) {\r\n            return 'chat_theme';\r\n        }\r\n        if (message.imageMessage) {"
            },
            {
                anchor: '  const getMediaType = message => {\n    if (message.imageMessage) {',
                replacement:
                    "  const getMediaType = message => {\n    if (message.protocolMessage && message.protocolMessage.type === 34) {\n      return 'chat_theme';\n    }\n    if (message.imageMessage) {"
            }
        ];

        const matched = anchors.find((entry) => src.includes(entry.anchor));
        if (!matched) {
            globalThis.__stThemeServerPatch = 'failed: getMediaType anchor not found';
            return globalThis.__stThemeServerPatch;
        }

        src = src.replace(matched.anchor, matched.replacement);
        fs.writeFileSync(sendPath, src, 'utf8');

        if (!fs.readFileSync(sendPath, 'utf8').includes(branchNeedle)) {
            globalThis.__stThemeServerPatch = 'failed: write did not stick';
            return globalThis.__stThemeServerPatch;
        }

        // Only signal restart-needed if an older messages-send.js was already cached in memory
        globalThis.__stThemeServerPatch = cachedBefore ? 'patched_cached' : 'patched';
        return globalThis.__stThemeServerPatch;
    } catch (err) {
        const msg = 'failed: ' + (err && err.message ? err.message : String(err));
        globalThis.__stThemeServerPatch = msg;
        return msg;
    }
}

function patchProto(proto) {
    const M = proto && proto.Message;
    if (!M || M.__stThemePatched) return;
    const PM = M.ProtocolMessage;
    if (PM) {
        if (PM.Type && PM.Type.CHAT_THEME_SETTING == null) {
            PM.Type.CHAT_THEME_SETTING = 34;
            PM.Type[34] = 'CHAT_THEME_SETTING';
        }
        if (typeof PM.encode === 'function') {
            const prevPMEncode = PM.encode;
            PM.encode = function encodeWithChatTheme(message, writer) {
                const cts = message && message.chatThemeSetting;
                const hasOwnCts = Boolean(cts && Object.prototype.hasOwnProperty.call(message, 'chatThemeSetting'));
                if (hasOwnCts) delete message.chatThemeSetting;
                const w = prevPMEncode.call(this, message, writer);
                if (cts) {
                    message.chatThemeSetting = cts;
                    const sub = w.uint32(242).fork();
                    if (cts.settingTimestampMs != null) sub.uint32(8).int64(cts.settingTimestampMs);
                    if (cts.clearTheme) sub.uint32(16).bool(true);
                    if (cts.colorSchemeId) sub.uint32(26).string(cts.colorSchemeId);
                    if (cts.solidColor) {
                        const sc = sub.uint32(90).fork();
                        if (cts.solidColor.backgroundLightArgb != null) sc.uint32(13).fixed32(cts.solidColor.backgroundLightArgb >>> 0);
                        if (cts.solidColor.backgroundDarkArgb != null) sc.uint32(21).fixed32(cts.solidColor.backgroundDarkArgb >>> 0);
                        if (cts.solidColor.isDoodleEnabled != null) sc.uint32(24).bool(Boolean(cts.solidColor.isDoodleEnabled));
                        sc.ldelim();
                    }
                    if (cts.customImage) {
                        const ci = sub.uint32(106).fork();
                        if (cts.customImage.directPath) ci.uint32(10).string(cts.customImage.directPath);
                        if (cts.customImage.mediaKey) ci.uint32(18).bytes(cts.customImage.mediaKey);
                        if (cts.customImage.fileEncSha256) ci.uint32(26).bytes(cts.customImage.fileEncSha256);
                        if (cts.customImage.fileSha256) ci.uint32(34).bytes(cts.customImage.fileSha256);
                        if (cts.customImage.dimLevel != null) ci.uint32(45).float(cts.customImage.dimLevel);
                        ci.ldelim();
                    }
                    sub.ldelim();
                }
                return w;
            };
        }
    }
    M.__stThemePatched = true;
}

function fixWallpaperMappings(baileysModule) {
    try {
        const b = baileysModule || require('@whiskeysockets/baileys');
        if (b.MEDIA_HKDF_KEY_MAPPING && b.MEDIA_HKDF_KEY_MAPPING['chat-wallpaper-image'] == null) {
            b.MEDIA_HKDF_KEY_MAPPING['chat-wallpaper-image'] = 'Chat Wallpaper';
        }
        if (b.MEDIA_PATH_MAP && b.MEDIA_PATH_MAP['chat-wallpaper-image'] == null) {
            b.MEDIA_PATH_MAP['chat-wallpaper-image'] = '/mms/image';
        }
    } catch (_) {}
}

/**
 * Installs disk + in-memory patches. Call before requiring Baileys for the first time
 * so `Socket/messages-send.js` loads already patched.
 */
function installChatThemePatch() {
    const serverState = patchServerFile();
    try {
        const b = require('@whiskeysockets/baileys');
        patchProto(b.proto);
        fixWallpaperMappings(b);
    } catch (_) {}
    return serverState;
}

if (require.main === module) {
    const state = patchServerFile();
    console.log(`[ChatThemePatch] postinstall server patch state: ${state}`);
    if (String(state).startsWith('failed')) {
        process.exitCode = 1;
    }
}

module.exports = {
    installChatThemePatch,
    patchServerFile,
    patchProto,
    fixWallpaperMappings,
    resolveMessagesSendPath
};
