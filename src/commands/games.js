'use strict';

/**
 * SIGMA MD :: Inline WhatsApp HTML5 Arcade Commands (Public)
 */

const { generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');
const htmlGames = require('../htmlGames');

function makeInlineGameCmd(gameDef) {
    return {
        name: gameDef.id,
        aliases: gameDef.aliases.filter((a) => a !== gameDef.id),
        category: 'games',
        desc: `${gameDef.emoji} ${gameDef.title} — ${gameDef.desc}`,
        handler: async (ctx) => {
            await htmlGames.launchInlineGame(ctx.sock, ctx.from, ctx.msg, gameDef.id, 'SIGMA MD');
        }
    };
}

const commands = [
    ...Object.values(htmlGames.INLINE_GAMES).map(makeInlineGameCmd),
    {
        name: 'portfolio',
        aliases: ['mrsaqib', 'mrsaqib242', 'saqib242', 'cv', 'aboutme'],
        category: 'core',
        desc: 'Muhammad Saqib (mrsaqib242) interactive inline HTML portfolio',
        handler: async (ctx) => {
            await htmlGames.launchPortfolio(ctx.sock, ctx.from, ctx.msg, 'SIGMA MD');
        }
    },
    {
        name: 'games',
        aliases: ['game', 'gameshub', 'arcade'],
        category: 'games',
        desc: 'Inline WhatsApp Arcade Hub (8+ playable games)',
        handler: async (ctx) => {
            if (ctx.args?.[0]) {
                const picked = htmlGames.findInlineGame(ctx.args[0]);
                if (picked) {
                    return await htmlGames.launchInlineGame(ctx.sock, ctx.from, ctx.msg, picked.id, 'SIGMA MD');
                }
            }
            ctx.react('🎮');
            const p = ctx.prefix || '.';
            const hubText = htmlGames.buildArcadeHubText(p, false);
            try {
                const IM = proto.Message.InteractiveMessage;
                const buttons = ['ludo', 'bubblepop', '2048', 'snake', 'mines'].map((id) => {
                    const g = htmlGames.INLINE_GAMES[id];
                    return {
                        name: 'quick_reply',
                        buttonParamsJson: JSON.stringify({
                            display_text: `${g.emoji} Play ${g.title.split(' ')[0]}`,
                            id: `${p}${g.id}`
                        })
                    };
                });
                const interactive = IM.create({
                    header: IM.Header.create({ title: 'SIGMA MD Arcade 🎮', hasMediaAttachment: false }),
                    body: IM.Body.create({ text: hubText }),
                    footer: IM.Footer.create({ text: 'Powered by SIGMA MD' }),
                    nativeFlowMessage: IM.NativeFlowMessage.create({ buttons, messageVersion: 1 })
                });
                const waMsg = generateWAMessageFromContent(ctx.from, {
                    viewOnceMessage: {
                        message: {
                            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                            interactiveMessage: interactive
                        }
                    }
                }, { userJid: ctx.sock.user?.id, ...(ctx.quoteOpt || {}) });
                await ctx.sock.relayMessage(ctx.from, waMsg.message, {
                    messageId: waMsg.key.id,
                    additionalNodes: [{
                        tag: 'biz',
                        attrs: {},
                        content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }]
                    }]
                });
            } catch (_) {
                await ctx.reply(hubText);
            }
        }
    }
];

module.exports = commands;
