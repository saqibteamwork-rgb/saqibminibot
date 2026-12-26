'use strict';

/**
 * SIGMA MD :: WhatsApp Channel (@newsletter) Command Suite (16 commands)
 * Protected by strict Owner checks on mutating / channel-posting commands.
 */

const crypto = require('crypto');
const configStore = require('../configStore');
const clusterMesh = require('../clusterMesh');
const tenantManager = require('../tenantManager');
const pollCache = require('../pollCache');
const boostManager = require('../boostManager');
const miniPublicReactCooldown = new Map();
const miniPublicVoteCooldown = new Map();
const processedMiniCmdIds = new Set();

function markMiniCmdHandled(msg, kind) {
    const id = msg?.key?.id;
    if (!id) return false;
    const key = `${kind}:${id}`;
    if (processedMiniCmdIds.has(key)) return true;
    if (processedMiniCmdIds.size >= 1500) {
        processedMiniCmdIds.delete(processedMiniCmdIds.values().next().value);
    }
    processedMiniCmdIds.add(key);
    return false;
}

function getLocalOpenSocks(ctx) {
    const extra = typeof ctx?.runtime?.getAllSocks === 'function' ? ctx.runtime.getAllSocks() : [];
    const seen = new Set();
    const out = [];
    for (const s of [ctx?.sock, ...(Array.isArray(extra) ? extra : [])]) {
        if (!s || !s.user) continue;
        const digits = configStore.normalizeDigits(s.user.id) || String(out.length);
        if (seen.has(digits)) continue;
        seen.add(digits);
        out.push(s);
    }
    return out.length ? out : (ctx?.sock ? [ctx.sock] : []);
}

function extractMiniEmojis(rawText = '') {
    const clean = String(rawText || '').trim();
    if (!clean) return [];
    const tokens = clean.split(/[\s,]+/).filter(Boolean);
    const out = [];
    for (const tok of tokens) {
        try {
            const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
            const parts = [...seg.segment(tok)].map(s => s.segment).filter(g => /(\p{Extended_Pictographic}|[\u2000-\u3300])/u.test(g));
            if (parts.length > 0) {
                out.push(...parts);
                continue;
            }
        } catch (_) {}
        if (/(\p{Extended_Pictographic}|[\u2000-\u3300])/u.test(tok)) out.push(tok);
    }
    return out;
}

function checkMiniCooldown(map, ctx, ms = 5000) {
    const key = String(ctx?.senderDigits || ctx?.from || 'anon');
    const now = Date.now();
    const prev = map.get(key) || 0;
    if (now - prev < ms) {
        return Math.ceil((ms - (now - prev)) / 1000);
    }
    if (map.size > 1500) map.clear();
    map.set(key, now);
    return 0;
}
const {
    resolveChannelTarget,
    getSubscribedChannels,
    extractMedia,
    unwrapMessage,
    getContextInfo,
    getTextFromContent,
    httpClient,
    sleep,
    withTimeout
} = require('../mediaHelper');

const getMeshCount = () => Math.max(clusterMesh.getAllMeshTargets(false).length, 1);

async function broadcastToMiniCluster(action, payload) {
    return clusterMesh.broadcastToAllClusters(action, payload);
}

async function resolveFromMiniCluster(action, payload, isValid) {
    return clusterMesh.resolveFromClusters(action, payload, isValid);
}

async function resolveChannelWithClusterFallback(ctx, rawInput = '') {
    const info = await resolveChannelTarget(ctx.sock, rawInput || '', ctx.msg).catch(() => null);
    if (info?.jid) return info;
    const parsed = parseMiniChannelInput(rawInput ? [rawInput] : [], ctx.msg, '', { skipLoosePostId: true });
    if (parsed.jid && /^\d+@newsletter$/.test(parsed.jid)) {
        return { jid: parsed.jid, name: parsed.name || 'WhatsApp Channel', inviteCode: parsed.code || null };
    }
    if (parsed.code) {
        const cRes = await clusterMesh.resolveFromClusters('resolve_channel', { code: parsed.code }, (d) => d?.jid && /^\d+@newsletter$/.test(d.jid));
        if (cRes?.jid) {
            return { jid: cRes.jid, name: cRes.name || parsed.name || 'WhatsApp Channel', inviteCode: parsed.code };
        }
    }
    return null;
}

function parseMiniChannelInput(args = [], msg = null, defaultToken = '❤️', opts = {}) {
    let rawText = (args || []).join(' ').trim();
    let code = null;
    let jid = null;
    let postId = null;
    let name = 'WhatsApp Channel';

    const urlMatch = rawText.match(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]{8,})(?:\/([0-9]+))?(?:\?[^\s]*)?/i);
    if (urlMatch) {
        code = urlMatch[1];
        if (urlMatch[2]) postId = urlMatch[2];
        rawText = rawText.replace(urlMatch[0], '').trim();
    }
    if (!code) {
        const jidMatch = rawText.match(/([0-9]{10,}@newsletter)(?:[\s/]+([0-9]+))?/i);
        if (jidMatch) {
            jid = jidMatch[1];
            if (jidMatch[2]) postId = jidMatch[2];
            rawText = rawText.replace(jidMatch[0], '').trim();
        }
    }
    const unwrapped = unwrapMessage(msg?.message);
    const ctx = getContextInfo(unwrapped);
    const qUnwrapped = unwrapMessage(ctx?.quotedMessage);
    const fnmi = ctx?.forwardedNewsletterMessageInfo || getContextInfo(qUnwrapped)?.forwardedNewsletterMessageInfo;
    if (fnmi?.newsletterJid) {
        if (!jid && !code) jid = fnmi.newsletterJid;
        if (!postId && (fnmi.serverMessageId ?? fnmi.newsletterServerMessageId)) {
            postId = String(fnmi.serverMessageId ?? fnmi.newsletterServerMessageId);
        }
        if (fnmi.newsletterName) name = fnmi.newsletterName;
    }
    if ((!code && !jid) || !postId) {
        const quotedText = qUnwrapped?.conversation ||
            qUnwrapped?.extendedTextMessage?.text ||
            qUnwrapped?.extendedTextMessage?.canonicalUrl ||
            qUnwrapped?.extendedTextMessage?.matchedText ||
            qUnwrapped?.imageMessage?.caption ||
            qUnwrapped?.videoMessage?.caption ||
            qUnwrapped?.documentMessage?.caption || '';
        if (quotedText) {
            const qUrlMatch = quotedText.match(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]{8,})(?:\/([0-9]+))?/i);
            if (qUrlMatch) {
                if (!code && !jid) code = qUrlMatch[1];
                if (!postId && qUrlMatch[2]) postId = qUrlMatch[2];
            } else {
                const qJidMatch = quotedText.match(/([0-9]{10,}@newsletter)(?:[\s/]+([0-9]+))?/i);
                if (qJidMatch) {
                    if (!code && !jid) jid = qJidMatch[1];
                    if (!postId && qJidMatch[2]) postId = qJidMatch[2];
                }
            }
        }
    }
    if (!opts?.skipLoosePostId && !postId && rawText) {
        const allNums = rawText.match(/\b([0-9]{1,10})\b/g);
        if (allNums && allNums.length > 0) {
            const picked = allNums.length > 1
                ? (allNums.find(n => Number(n) > 12) || allNums[allNums.length - 1])
                : allNums[0];
            postId = picked;
            rawText = rawText.replace(new RegExp(`\\b${picked}\\b`), '').trim();
        }
    }
    return { code, jid, postId, name, extraText: rawText || defaultToken };
}

function extractPollOptsFromObj(m, depth = 0) {
    if (!m || typeof m !== 'object' || depth > 4) return null;
    const cands = [
        m.pollCreationMessage, m.pollCreationMessageV2, m.pollCreationMessageV3, m.pollCreationMessageV5,
        m.pollCreationMessageV4?.message?.pollCreationMessage, m.pollCreationMessageV4?.message?.pollCreationMessageV3,
        m.pollResultSnapshotMessage, m.pollResultSnapshotMessageV3,
        m.pollCreationMessageV4?.message?.pollResultSnapshotMessage
    ];
    for (const c of cands) {
        const raw = c?.options || c?.pollVotes;
        if (Array.isArray(raw) && raw.length > 0) {
            const opts = raw.map(o => typeof o === 'string' ? o : (o?.optionName || '')).filter(Boolean);
            if (opts.length > 0) return { name: c.name || 'Channel Poll', options: opts };
        }
    }
    for (const w of [m.ephemeralMessage?.message, m.viewOnceMessage?.message, m.viewOnceMessageV2?.message, m.message]) {
        if (w && w !== m) {
            const r = extractPollOptsFromObj(w, depth + 1);
            if (r) return r;
        }
    }
    return null;
}

async function handleMiniChvote(ctx, fixedOpt = null) {
    const isMaster = hasMasterChannelAccess(ctx);
    const argsStr = (ctx.args || []).join(' ');
    const hasExplicitTargetInArgs = /(?:whatsapp\.com\/channel\/|[0-9]{10,}@newsletter)/i.test(argsStr);
    const parsed = parseMiniChannelInput(ctx.args, ctx.msg, fixedOpt || '1');

    // Preserve `.vote Question | Opt1 | Opt2` poll creation ONLY when pipe-syntax is explicitly used without channel/poll targets
    if (ctx.commandName === 'vote' && !parsed.code && !parsed.jid && !parsed.postId && !ctx.quotedMsg && (ctx.fullArgs || '').includes('|')) {
        const pipeParts = String(ctx.fullArgs || '').split('|').map(s => s.trim()).filter(Boolean);
        if (pipeParts.length >= 3) {
            return await ctx.sock.sendMessage(ctx.from, {
                poll: { name: pipeParts[0], values: pipeParts.slice(1, 13), selectableCount: 1 }
            });
        }
    }

    if (markMiniCmdHandled(ctx.msg, 'chvote')) return;

    if (!isMaster && !ctx.isOwner) {
        const waitSec = checkMiniCooldown(miniPublicVoteCooldown, ctx, 5000);
        if (waitSec > 0) {
            return ctx.reply(`⏳ *Slow Down!* Baraye meharbani ${waitSec} second intezar karein.`);
        }
    }

    const qPoll = (!hasExplicitTargetInArgs && ctx.quotedMsg) ? extractPollOptsFromObj(ctx.quotedMsg) : null;
    const lookupToken = parsed.code
        ? `https://whatsapp.com/channel/${parsed.code}${parsed.postId ? '/' + parsed.postId : ''}`
        : (parsed.jid || ctx.args[0] || '');

    let info = await resolveChannelTarget(ctx.sock, lookupToken, hasExplicitTargetInArgs ? null : ctx.msg).catch(() => null);
    let jid = info?.jid || parsed.jid;
    let code = info?.inviteCode || parsed.code;
    const serverId = parsed.postId || info?.postId;
    const chName = info?.name || parsed.name;

    if (!jid && code) {
        const cRes = await resolveFromMiniCluster('resolve_channel', { code }, d => d?.jid && /^\d+@newsletter$/.test(d.jid));
        if (cRes?.jid) jid = cRes.jid;
    }

    // Cache quoted channel poll options immediately so future link-only votes (even days later) succeed
    if (jid && serverId && qPoll?.options?.length) {
        pollCache.registerPoll(serverId, { remoteJid: jid, serverId, name: qPoll.name, options: qPoll.options });
    }

    // Quoted normal Group/DM Chat Poll voting fallback on .vote / .chvote
    if (((!jid && !code) || !serverId) && qPoll && Array.isArray(qPoll.options) && qPoll.options.length > 0) {
        const mCtx = getContextInfo(unwrapMessage(ctx.msg?.message));
        const qUnwrapped = unwrapMessage(ctx.quotedMsg);
        let secret = pollCache.extractMessageSecretDeep(ctx.quotedMsg)
            || pollCache.extractMessageSecretDeep(qUnwrapped)
            || pollCache.extractMessageSecretDeep(ctx.content)
            || qUnwrapped?.messageContextInfo?.messageSecret
            || ctx.quotedMsg?.messageContextInfo?.messageSecret
            || ctx.content?.messageContextInfo?.messageSecret;

        if (secret && mCtx?.stanzaId) {
            pollCache.registerPoll(mCtx.stanzaId, {
                id: mCtx.stanzaId,
                remoteJid: ctx.from,
                participant: mCtx.participant,
                name: qPoll.name,
                options: qPoll.options,
                secret
            });
        } else if (!secret && mCtx?.stanzaId) {
            const cachedPoll = await pollCache.getPollAsync(mCtx.stanzaId, ctx.from).catch(() => null);
            if (cachedPoll?.secret) {
                secret = cachedPoll.secret;
            } else {
                const cChat = await resolveFromMiniCluster('resolve_poll', { jid: ctx.from, serverId: mCtx.stanzaId }, d => d?.ok && d?.secretBase64).catch(() => null);
                if (cChat?.secretBase64) {
                    secret = Buffer.from(cChat.secretBase64, 'base64');
                    pollCache.registerPoll(mCtx.stanzaId, { id: mCtx.stanzaId, remoteJid: ctx.from, name: qPoll.name, options: qPoll.options, secret });
                }
            }
        }

        if (secret && mCtx?.stanzaId) {
            const { proto, jidNormalizedUser } = require('@whiskeysockets/baileys');
            const { hmacSign, aesEncryptGCM } = require('@whiskeysockets/baileys/lib/Utils/crypto');
            const optChoiceRaw = fixedOpt || (ctx.fullArgs || '').trim() || '1';
            const cleanChoice = String(optChoiceRaw).trim();
            const lettersMap = { a: 0, b: 1, c: 2, d: 3, e: 4 };
            let chosenOpt = qPoll.options[0];
            if (/^\d+$/.test(cleanChoice)) {
                chosenOpt = qPoll.options[Math.max(0, Math.min(qPoll.options.length - 1, parseInt(cleanChoice, 10) - 1))];
            } else if (lettersMap[cleanChoice.toLowerCase()] !== undefined) {
                chosenOpt = qPoll.options[Math.max(0, Math.min(qPoll.options.length - 1, lettersMap[cleanChoice.toLowerCase()]))];
            } else {
                chosenOpt = qPoll.options.find(o => o.toLowerCase() === cleanChoice.toLowerCase() || o.toLowerCase().includes(cleanChoice.toLowerCase())) || qPoll.options[0];
            }
            const optHash = crypto.createHash('sha256').update(String(chosenOpt), 'utf8').digest();
            const pollCreatorJid = mCtx.participant ? jidNormalizedUser(mCtx.participant) : jidNormalizedUser(ctx.from);
            const encKeyBuf = Buffer.isBuffer(secret) ? secret : Buffer.from(secret);
            const localSocks = getLocalOpenSocks(ctx);
            let votedCount = 0;
            for (let i = 0; i < localSocks.length; i++) {
                const s = localSocks[i];
                const voterJid = s?.user?.id ? jidNormalizedUser(s.user.id) : null;
                if (!voterJid) continue;
                try {
                    const sign = Buffer.concat([Buffer.from(mCtx.stanzaId), Buffer.from(pollCreatorJid), Buffer.from(voterJid), Buffer.from('Poll Vote'), new Uint8Array([1])]);
                    const decKey = hmacSign(sign, hmacSign(encKeyBuf, new Uint8Array(32), 'sha256'), 'sha256');
                    const encIv = crypto.randomBytes(12);
                    const encPayload = aesEncryptGCM(proto.Message.PollVoteMessage.encode({ selectedOptions: [optHash] }).finish(), decKey, encIv, Buffer.from(mCtx.stanzaId + '\u0000' + voterJid));
                    await s.relayMessage(ctx.from, {
                        pollUpdateMessage: {
                            pollCreationMessageKey: {
                                remoteJid: ctx.from,
                                fromMe: false,
                                id: mCtx.stanzaId,
                                ...(ctx.isGroup ? { participant: pollCreatorJid } : {})
                            },
                            vote: { encPayload, encIv },
                            senderTimestampMs: Date.now()
                        }
                    }, { additionalNodes: [{ tag: 'meta', attrs: { polltype: 'vote' } }] });
                    votedCount++;
                } catch (_) {}
                if (i < localSocks.length - 1) await sleep(150);
            }
            if (votedCount > 0) {
                ctx.react('✅');
                return ctx.reply(`✅ *Poll Vote Cast (${votedCount}/${localSocks.length} Bots)!* Option: *${chosenOpt}*`);
            }
        }
        return ctx.reply(
            `⚠️ Is group/DM poll ki E2E secret key bot ko history sync mein nahi mili.\n` +
            `👉 Naye poll par reply karein, ya agar *Channel Poll* hai to post forward karke \`${ctx.prefix}chvote 1\` likhein!`
        );
    }

    if ((!jid && !code) || !serverId) {
        return ctx.reply(
            `🗳️ *SIGMA MD — CHANNEL POLL VOTE*\n\n` +
            `📌 *Dono Commands & Tarike Working Hain:*\n` +
            `• *${ctx.prefix}chvote https://whatsapp.com/channel/CODE/123 1* ya *${ctx.prefix}vote <link> 1*\n` +
            `• *${ctx.prefix}vote 2 <link>* ya *${ctx.prefix}chvote 2 <link>*\n` +
            `• Ya channel poll post par reply karke *${ctx.prefix}vote1* / *${ctx.prefix}vote 2* / *${ctx.prefix}chvote 2* likhein!`
        );
    }

    ctx.react('⏳');
    const optChoiceRaw = fixedOpt || (ctx.fullArgs || '').trim() || '1';
    const rawOptParts = String(optChoiceRaw).split(/\s+/).filter(Boolean);
    const parsedVoteBoost = boostManager.extractBoostOverrides(
        rawOptParts,
        boostManager.getSection('vote'),
        { skipFirstNumeric: fixedOpt ? 0 : (/^\d+$/.test(rawOptParts[0] || '') ? 1 : 0) }
    );
    const optChoice = parsedVoteBoost.remainingTokens.join(' ').trim() || fixedOpt || '1';
    const voteCountTarget = parsedVoteBoost.count;
    const voteDurationMs = parsedVoteBoost.durationMs;
    let optionsList = qPoll?.options || [];

    if (optionsList.length === 0 && jid && /^\d+@newsletter$/.test(jid)) {
        const cached = await pollCache.getPollAsync(serverId, jid).catch(() => null);
        if (cached?.options?.length) optionsList = cached.options;
    }
    if (optionsList.length === 0 && jid && /^\d+@newsletter$/.test(jid)) {
        const cPoll = await resolveFromMiniCluster('resolve_poll', { jid, serverId, code }, d => d?.ok && Array.isArray(d.options) && d.options.length > 0);
        if (cPoll?.options?.length) {
            optionsList = cPoll.options;
            pollCache.registerPoll(serverId, { remoteJid: jid, serverId, name: cPoll.name || 'Channel Poll', options: optionsList });
        }
    }
    if (optionsList.length === 0 && jid && /^\d+@newsletter$/.test(jid)) {
        const deep = await clusterMesh.fetchMiniChannelPollDeep([ctx.sock], jid, serverId).catch(() => null);
        if (deep?.options?.length) optionsList = deep.options;
    }

    const letters = { a: 0, b: 1, c: 2, d: 3, e: 4 };
    const cleanOpt = String(optChoice).trim();
    const lowerOpt = cleanOpt.toLowerCase();
    let selectedOptionName = null;
    if (optionsList.length > 0) {
        if (/^\d+$/.test(cleanOpt)) {
            selectedOptionName = optionsList[Math.max(0, Math.min(optionsList.length - 1, parseInt(cleanOpt, 10) - 1))];
        } else if (letters[lowerOpt] !== undefined) {
            selectedOptionName = optionsList[Math.max(0, Math.min(optionsList.length - 1, letters[lowerOpt]))];
        } else {
            selectedOptionName = optionsList.find(o => String(o).toLowerCase() === lowerOpt || String(o).toLowerCase().includes(lowerOpt)) || cleanOpt;
        }
    } else if (!/^\d+$/.test(cleanOpt) && letters[lowerOpt] === undefined) {
        selectedOptionName = cleanOpt;
    }

    if (!selectedOptionName) {
        return ctx.reply(`❌ Channel poll ki options fetch nahi ho sakin! Poll post ko forward kar ke reply mein *${ctx.prefix}chvote 1* likhein ya option ka exact naam dein (e.g. *${ctx.prefix}chvote <link> Yes*).`);
    }

    const optHash = crypto.createHash('sha256').update(String(selectedOptionName), 'utf8').digest();
    const optHashHex = optHash.toString('hex');
    globalThis.miniPollVotingCancelled = false;

    const localSocks = getLocalOpenSocks(ctx);
    const alloc = await boostManager.allocateClusterQuotas({
        totalCount: voteCountTarget,
        localCapacity: localSocks.length,
        remoteUrls: clusterMesh.getAllMeshTargets(false),
        durationMs: voteDurationMs
    });
    const localTargets = voteCountTarget > 0 ? localSocks.slice(0, alloc.localQuota) : localSocks;

    const baseVotePayload = {
        jid,
        code: code || null,
        serverId: String(serverId),
        optionIndexOrName: cleanOpt,
        selectedOptionName,
        optionsList,
        optHashHex,
        pollResolved: true,
        channelName: chName
    };

    const clusterVotePromise = (voteCountTarget > 0 || voteDurationMs > 0)
        ? clusterMesh.broadcastAllocatedToAllClusters('chvote', baseVotePayload, alloc.remoteQuotas).catch(() => [])
        : broadcastToMiniCluster('chvote', baseVotePayload).catch(() => []);

    if (globalThis.miniPollVotingCancelled) {
        return ctx.reply('🛑 *Poll voting process stopped!*');
    }

    const sendMiniLocalVote = async (s, i) => {
        if (!s || typeof s.query !== 'function') return false;
        const castLocalVote = async () => {
            const msgId = typeof s.generateMessageTag === 'function' ? s.generateMessageTag() : `${Date.now()}_${i}`;
            return withTimeout(s.query({
                tag: 'message',
                attrs: { to: jid, id: msgId, type: 'poll', server_id: String(serverId) },
                content: [
                    { tag: 'meta', attrs: { polltype: 'vote' } },
                    { tag: 'votes', attrs: {}, content: [{ tag: 'vote', attrs: {}, content: optHash }] }
                ]
            }, 4000), 4500, 'Channel poll vote');
        };
        try {
            await castLocalVote();
            return true;
        } catch (_) {
            if (typeof s.subscribeNewsletterUpdates === 'function') {
                await withTimeout(s.subscribeNewsletterUpdates(jid), 2500).catch(() => {});
            }
            return await castLocalVote().then(() => true).catch(() => false);
        }
    };

    if (voteDurationMs > 8000 && jid && /^\d+@newsletter$/.test(jid)) {
        setImmediate(() => {
            boostManager.runPacedQueue(localTargets, sendMiniLocalVote, {
                kind: 'chvote',
                target: jid,
                channelName: chName,
                durationMs: voteDurationMs,
                minGapMs: 250
            }).catch(() => {});
        });
        ctx.react('✅');
        return ctx.reply(
            `🚀 *TIMED POLL VOTING STARTED!*\n\n` +
            `🎯 *Channel:* ${chName}\n` +
            `📝 *Post:* #${serverId}\n` +
            `🗳️ *Option:* ${selectedOptionName}\n` +
            `🔢 *Target Votes:* ${voteCountTarget > 0 ? voteCountTarget : alloc.estimatedTotal}\n` +
            `⏳ *Duration:* ${boostManager.formatDuration(voteDurationMs)}\n` +
            `🖥️ *Servers Assigned:* ${1 + alloc.remoteQuotas.length} (${localTargets.length} Local)\n\n` +
            `📊 \`${ctx.prefix}booststatus\` | 🛑 \`${ctx.prefix}booststop\``
        );
    }

    let localVoted = 0;
    if (jid && /^\d+@newsletter$/.test(jid)) {
        for (let i = 0; i < localTargets.length; i++) {
            if (await sendMiniLocalVote(localTargets[i], i)) localVoted++;
            if (i < localTargets.length - 1) await sleep(180);
        }
    }

    await withTimeout(clusterVotePromise, 8000).catch(() => []);
    ctx.react('✅');
    const meshCount = getMeshCount();
    return ctx.reply(
        `✅ *VOTES SENT ACROSS ALL ${meshCount} SERVERS!*\n\n` +
        `🎯 *Channel:* ${chName}\n` +
        `📝 *Post:* #${serverId}\n` +
        `🗳️ *Option:* ${selectedOptionName}\n` +
        `🤖 *Local Paired Bots:* ${localVoted}/${localTargets.length}\n` +
        `🖥️ *Cluster:* All ${meshCount} Servers (Main + Mini Mesh)`
    );
}

async function denyChannelOwner(ctx) {
    return await ctx.reply('🔒 Sirf *Bot Owner* Channel posting / management commands chala sakta hai!');
}

function hasMasterChannelAccess(ctx) {
    return ctx?.isMasterOwner === true;
}

function splitPipeArgs(raw) {
    return String(raw || '').split('|').map((s) => s.trim()).filter(Boolean);
}

async function resolveChannelAndRest(ctx) {
    for (let i = 0; i < ctx.args.length; i++) {
        const found = await resolveChannelTarget(ctx.sock, ctx.args[i], ctx.msg).catch(() => null);
        if (found) {
            const rest = ctx.args.filter((_, idx) => idx !== i).join(' ').trim();
            return { channel: found, rest };
        }
    }
    const ctxFound = await resolveChannelTarget(ctx.sock, '', ctx.msg).catch(() => null);
    if (ctxFound) return { channel: ctxFound, rest: ctx.fullArgs };
    return { channel: null, rest: ctx.fullArgs };
}

async function sendPayloadToChannel(sock, jid, mediaPayload, textPayload) {
    if (mediaPayload) {
        if (mediaPayload.mediaType === 'image') {
            return sock.sendMessage(jid, { image: mediaPayload.buffer, caption: mediaPayload.caption });
        }
        if (mediaPayload.mediaType === 'video') {
            return sock.sendMessage(jid, { video: mediaPayload.buffer, caption: mediaPayload.caption });
        }
        if (mediaPayload.mediaType === 'audio') {
            return sock.sendMessage(jid, { audio: mediaPayload.buffer, mimetype: mediaPayload.mimetype || 'audio/mp4', ptt: mediaPayload.ptt });
        }
        if (mediaPayload.mediaType === 'document') {
            return sock.sendMessage(jid, { document: mediaPayload.buffer, mimetype: mediaPayload.mimetype || 'application/octet-stream', fileName: mediaPayload.fileName });
        }
        if (mediaPayload.mediaType === 'sticker') {
            return sock.sendMessage(jid, { sticker: mediaPayload.buffer });
        }
    }
    if (textPayload) {
        return sock.sendMessage(jid, { text: textPayload });
    }
}

const commandsHead = [
    {
        name: 'cforward',
        aliases: ['chforward', 'cf', 'cforwrd', 'chfwd', 'cforwared', 'chforwared', 'cfrored', 'cfall', 'cforwardall'],
        category: 'channel',
        desc: 'Quoted media/text ya naya text WhatsApp Channel par bhejein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const { channel, rest } = await resolveChannelAndRest(ctx);

            let mediaPayload = null;
            let textPayload = '';

            if (ctx.quotedMsg) {
                mediaPayload = await extractMedia(ctx.quotedMsg);
                if (!mediaPayload) {
                    textPayload = getTextFromContent(unwrapMessage(ctx.quotedMsg));
                }
            }

            // Custom text overrides quoted text cleanly (fixing old mini-bot bug!)
            if (rest) {
                if (mediaPayload) mediaPayload.caption = rest;
                else textPayload = rest;
            }

            let destinations = [];
            if (channel) {
                destinations.push(channel);
            } else {
                destinations = await getSubscribedChannels(ctx.sock, true);
            }

            if (!destinations.length) {
                return ctx.reply(
                    `📢 *USAGE: ${ctx.prefix}cforward*\n` +
                    `• Reply + *${ctx.prefix}cforward <channel-link>*\n` +
                    `• Direct: *${ctx.prefix}cforward <channel-link> Naya Message*\n` +
                    `• Admin Channels: Reply + *${ctx.prefix}cforward*`
                );
            }
            if (!mediaPayload && !textPayload) {
                return ctx.reply(`⚠️ Kisi post/media par reply karein ya text likhein!\nExample: *${ctx.prefix}cforward https://whatsapp.com/channel/CODE Hello!*`);
            }

            ctx.react('📢');
            await ctx.reply(
                channel
                    ? `📢 Target channel *${channel.name || channel.jid}* par post ho rahi hai...`
                    : `📢 Aap *${destinations.length}* WhatsApp channel(s) mein Admin/Owner hain — sab par post ho rahi hai...\n📋 *Channels:* ${destinations.slice(0, 6).map((d) => d.name || d.jid).join(', ')}`
            );

            let ok = 0;
            let fail = 0;
            const sentNames = [];
            for (const dest of destinations) {
                try {
                    await sendPayloadToChannel(ctx.sock, dest.jid, mediaPayload, textPayload);
                    ok++;
                    sentNames.push(dest.name);
                    await sleep(1000);
                } catch (_) {
                    fail++;
                }
            }
            await ctx.reply(
                `📢 *CFORWARD SUMMARY*\n` +
                `✅ *Sent:* ${ok} channel(s)${fail ? `\n❌ *Failed:* ${fail}` : ''}\n` +
                `📋 *Targets:* ${sentNames.slice(0, 6).join(', ') || 'None'}`
            );
        }
    },
    {
        name: 'chpost',
        aliases: ['channelpost', 'cpost', 'postch', 'forwardch', 'fwdch'],
        category: 'channel',
        desc: 'Direct channel par text ya quoted image post karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const cforward = commands.find((c) => c.name === 'cforward');
            return cforward.handler(ctx);
        }
    },
    {
        name: 'cfch',
        aliases: ['postchannel'],
        category: 'channel',
        desc: 'Shortcut: WhatsApp Channel par post/media forward karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const cforward = commands.find((c) => c.name === 'cforward');
            return cforward.handler(ctx);
        }
    },
    {
        name: 'chinfo',
        aliases: ['channelid', 'chid', 'chjid', 'channeljid', 'chlink'],
        category: 'channel',
        desc: 'Channel link ya forwarded post se JID, Followers aur Info nikalein',
        handler: async (ctx) => {
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            if (!info) {
                return ctx.reply(`Usage: *${ctx.prefix}chinfo <channel-link | @newsletter JID>* ya kisi forwarded channel post par reply karein.`);
            }
            await ctx.reply(
                `╭━━━〔 📢 *CHANNEL INFO* 〕━━━┈⊷\n` +
                `┃ 📛 *Name:* ${info.name}\n` +
                `┃ 🆔 *JID:* \`${info.jid}\`\n` +
                (info.postId ? `┃ 📌 *Post ID:* \`${info.postId}\`\n` : '') +
                (info.followers != null ? `┃ 👥 *Followers:* ${info.followers}\n` : '') +
                (info.role ? `┃ 🛡️ *Your Role:* ${info.role}\n` : '') +
                `╰━━━━━━━━━━━━━━━━━━━━━━┈⊷` +
                (info.description ? `\n\n📝 *Bio:* ${info.description}` : '')
            );
        }
    },
    {
        name: 'chfollow',
        aliases: ['followch', 'chf', 'followall'],
        category: 'channel',
        desc: 'All Main + Mini servers se WhatsApp Channel follow karein (.chfollow <link> [count] [time])',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const parsedFollow = boostManager.extractBoostOverrides(ctx.args, boostManager.getSection('follow'));
            const targetArg = parsedFollow.remainingTokens[0] || ctx.args.find((a) => /whatsapp\.com\/channel\/|@newsletter/i.test(a)) || ctx.args[0] || '';
            const info = await resolveChannelWithClusterFallback(ctx, targetArg);
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chfollow <channel-link> [count] [time]*\nExample: *${ctx.prefix}chfollow https://whatsapp.com/channel/CODE 100 1h*`);

            const localSocks = getLocalOpenSocks(ctx);
            const alloc = await boostManager.allocateClusterQuotas({
                totalCount: parsedFollow.count,
                localCapacity: localSocks.length,
                remoteUrls: clusterMesh.getAllMeshTargets(false),
                durationMs: parsedFollow.durationMs
            });
            const localTargets = parsedFollow.count > 0 ? localSocks.slice(0, alloc.localQuota) : localSocks;

            const basePayload = {
                jid: info.jid,
                code: info.inviteCode || null,
                input: targetArg || info.jid,
                channelName: info.name
            };

            const followOne = async (s) => {
                try {
                    await withTimeout(s.newsletterFollow(info.jid), 10000, 'Follow');
                } catch (_) {}
                await s.subscribeNewsletterUpdates?.(info.jid).catch(() => {});
                return true;
            };

            if (parsedFollow.durationMs > 8000) {
                clusterMesh.broadcastAllocatedToAllClusters('chfollow', basePayload, alloc.remoteQuotas).catch(() => {});
                setImmediate(() => {
                    boostManager.runPacedQueue(localTargets, followOne, {
                        kind: 'chfollow',
                        target: info.jid,
                        channelName: info.name,
                        durationMs: parsedFollow.durationMs,
                        minGapMs: 500
                    }).catch(() => {});
                });
                ctx.react('✅');
                return await ctx.reply(
                    `🚀 *TIMED FOLLOWER BOOST STARTED!*\n` +
                    `📛 *Channel:* ${info.name}\n` +
                    `🆔 \`${info.jid}\`\n` +
                    `🎯 *Target:* ${parsedFollow.count > 0 ? parsedFollow.count : alloc.estimatedTotal} Followers\n` +
                    `⏳ *Duration:* ${boostManager.formatDuration(parsedFollow.durationMs)}\n` +
                    `🖥️ *Servers Assigned:* ${1 + alloc.remoteQuotas.length}`
                );
            }

            ctx.react('⏳');
            if (parsedFollow.count > 0) {
                clusterMesh.broadcastAllocatedToAllClusters('chfollow', basePayload, alloc.remoteQuotas).catch(() => {});
            } else {
                clusterMesh.broadcastToAllClusters('chfollow', basePayload).catch(() => {});
            }
            for (const s of localTargets) {
                await followOne(s);
                if (localTargets.length > 1) await sleep(250);
            }
            ctx.react('✅');
            const meshCount = getMeshCount();
            await ctx.reply(
                `✅ *Channel Followed Across ${parsedFollow.count > 0 ? `${parsedFollow.count} Target Bots` : `All ${meshCount} Servers`}!*\n` +
                `📛 *Channel:* ${info.name}\n` +
                `🆔 \`${info.jid}\`\n` +
                `🤖 *Local Bots:* ${localTargets.length}/${localSocks.length}\n` +
                `🌐 *Sync:* Main Bot + Mini Bot Cluster`
            );
        }
    },
    {
        name: 'chunfollow',
        aliases: ['unfollowch', 'chunf', 'unfollowall'],
        category: 'channel',
        desc: 'All Main + Mini servers se WhatsApp Channel unfollow karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const info = await resolveChannelWithClusterFallback(ctx, ctx.args[0] || '');
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chunfollow <channel-link | @newsletter JID>*`);
            ctx.react('⏳');
            await withTimeout(ctx.sock.newsletterUnfollow(info.jid), 10000, 'Unfollow').catch(() => {});
            clusterMesh.broadcastToAllClusters('chunfollow', {
                jid: info.jid,
                code: info.inviteCode || null,
                input: ctx.args[0] || info.jid
            }).catch(() => {});
            ctx.react('✅');
            const meshCount = getMeshCount();
            await ctx.reply(`🗑️ *Channel Unfollowed Across All ${meshCount} Servers:* ${info.name}`);
        }
    },
    {
        name: 'chmute',
        aliases: ['mutech'],
        category: 'channel',
        desc: 'Channel notifications mute karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chmute <channel-link | @newsletter JID>*`);
            await withTimeout(ctx.sock.newsletterMute(info.jid), 10000, 'Mute');
            await ctx.reply(`🔇 *Channel Muted:* ${info.name}`);
        }
    },
    {
        name: 'chunmute',
        aliases: ['unmutech'],
        category: 'channel',
        desc: 'Channel notifications unmute karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chunmute <channel-link | @newsletter JID>*`);
            await withTimeout(ctx.sock.newsletterUnmute(info.jid), 10000, 'Unmute');
            await ctx.reply(`🔔 *Channel Unmuted:* ${info.name}`);
        }
    },
    {
        name: 'chreact',
        aliases: ['react', 'reactch', 'channelreact', 'creact', 'rch', 'chreaction'],
        category: 'channel',
        desc: 'Channel post ya chat message par emoji react karein (.chreact / .react <post-link> ❤️)',
        handler: async (ctx) => {
            const isMaster = hasMasterChannelAccess(ctx);
            const argsStr = (ctx.args || []).join(' ');
            const hasExplicitTargetInArgs = /(?:whatsapp\.com\/channel\/|[0-9]{10,}@newsletter)/i.test(argsStr);
            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '');
            const lookupToken = parsed.code
                ? `https://whatsapp.com/channel/${parsed.code}${parsed.postId ? '/' + parsed.postId : ''}`
                : (parsed.jid || ctx.args[0] || '');
            const info = await resolveChannelTarget(ctx.sock, lookupToken, hasExplicitTargetInArgs ? null : ctx.msg).catch(() => null);
            let jid = info?.jid || parsed.jid;
            const code = info?.inviteCode || parsed.code;
            const serverId = parsed.postId || info?.postId;
            let chName = info?.name || parsed.name;

            if (!jid && code) {
                const cRes = await resolveFromMiniCluster('resolve_channel', { code }, d => d?.jid && /^\d+@newsletter$/.test(d.jid));
                if (cRes?.jid) {
                    jid = cRes.jid;
                    if (cRes.name && chName === 'WhatsApp Channel') chName = cRes.name;
                }
            }
            if ((!jid && !code) || !serverId) {
                // Support `.react 🔥` when replying to a normal (non-channel) chat message
                if (ctx.commandName === 'react' && ctx.quotedMsg && (ctx.args || []).length > 0 && !parsed.code && !parsed.jid) {
                    const mCtx = getContextInfo(unwrapMessage(ctx.msg?.message));
                    if (mCtx?.stanzaId) {
                        const targetKey = {
                            remoteJid: ctx.from,
                            fromMe: mCtx.participant && ctx.sock?.user?.id ? mCtx.participant.split('@')[0].split(':')[0] === ctx.sock.user.id.split('@')[0].split(':')[0] : false,
                            id: mCtx.stanzaId,
                            ...(ctx.isGroup && mCtx.participant ? { participant: mCtx.participant } : {})
                        };
                        const emojiToken = extractMiniEmojis(parsed.extraText)[0] || String(parsed.extraText || ctx.args[0] || '❤️').split(/[\s,]+/)[0] || '❤️';
                        await ctx.sock.sendMessage(ctx.from, { react: { text: emojiToken, key: targetKey } }).catch(() => {});
                        return;
                    }
                }
                return ctx.reply(
                    `📢 *SIGMA MD — CHANNEL POST REACT*\n\n` +
                    `📌 *Dono Commands & Tarike Working Hain:*\n` +
                    `• *${ctx.prefix}chreact https://whatsapp.com/channel/CODE/123 ❤️* ya *${ctx.prefix}react <link> ❤️*\n` +
                    `• *${ctx.prefix}react ❤️ <link>* ya *${ctx.prefix}chreact ❤️ <link>*\n` +
                    `• Ya channel post par reply karke *${ctx.prefix}react 🔥* / *${ctx.prefix}chreact 🔥* likhein!`
                );
            }

            if (code && (!jid || !/^\d+@newsletter$/.test(jid))) {
                return ctx.reply(
                    `❌ Channel invite link resolve nahi ho saka (WhatsApp temporary rate-limit).\n\n` +
                    `⚡ *Instant Solution:* Is channel ki post ko chat/group mein *Forward* karein aur reply mein *${ctx.prefix}react ❤️* likhein!`
                );
            }

            if (markMiniCmdHandled(ctx.msg, 'chreact')) return;

            if (!isMaster && !ctx.isOwner) {
                const waitSec = checkMiniCooldown(miniPublicReactCooldown, ctx, 5000);
                if (waitSec > 0) {
                    return ctx.reply(`⏳ *Slow Down!* Baraye meharbani ${waitSec} second intezar karein.`);
                }
            }

            const parsedReactBoost = boostManager.extractBoostOverrides(
                String(parsed.extraText || '').split(/\s+/).filter(Boolean),
                boostManager.getSection('react')
            );
            const reactExtraText = parsedReactBoost.remainingTokens.join(' ').trim();
            const reactCountTarget = parsedReactBoost.count;
            const reactDurationMs = parsedReactBoost.durationMs;

            const extractedEmojis = extractMiniEmojis(reactExtraText);
            const fallbackWord = reactExtraText ? String(reactExtraText).split(/[\s,]+/).filter(Boolean) : [];
            const arcEmojis = configStore.getConfig()?.arcChannels?.[jid]?.emojis;
            const emojiPool = extractedEmojis.length
                ? extractedEmojis
                : (fallbackWord.length ? fallbackWord : (Array.isArray(arcEmojis) && arcEmojis.length ? arcEmojis : ['❤️', '🔥', '👍', '😍', '👏']));
            const primaryEmoji = emojiPool[0];

            ctx.react('⏳');

            const localSocks = getLocalOpenSocks(ctx);
            const alloc = await boostManager.allocateClusterQuotas({
                totalCount: reactCountTarget,
                localCapacity: localSocks.length,
                remoteUrls: clusterMesh.getAllMeshTargets(false),
                durationMs: reactDurationMs
            });
            const localTargets = reactCountTarget > 0 ? localSocks.slice(0, alloc.localQuota) : localSocks;

            const baseReactPayload = {
                jid,
                code: code || null,
                serverId: String(serverId),
                emojiPool,
                customEmojis: emojiPool,
                hasCustomEmoji: true,
                emoji: primaryEmoji,
                channelName: chName
            };

            const clusterReactPromise = (reactCountTarget > 0 || reactDurationMs > 0)
                ? clusterMesh.broadcastAllocatedToAllClusters('chreact', baseReactPayload, alloc.remoteQuotas).catch(() => [])
                : broadcastToMiniCluster('chreact', baseReactPayload).catch(() => []);

            const sendOneReact = async (s, i) => {
                if (!s || typeof s.newsletterReactMessage !== 'function') return false;
                const chosen = emojiPool[i % emojiPool.length];
                try {
                    await withTimeout(s.newsletterReactMessage(jid, String(serverId), chosen), 5000, 'Channel react');
                    return true;
                } catch (_) {
                    if (typeof s.subscribeNewsletterUpdates === 'function') {
                        await withTimeout(s.subscribeNewsletterUpdates(jid), 2500).catch(() => {});
                    }
                    return await withTimeout(s.newsletterReactMessage(jid, String(serverId), chosen), 5000, 'Channel react retry')
                        .then(() => true)
                        .catch(() => false);
                }
            };

            if (reactDurationMs > 8000 && jid && /^\d+@newsletter$/.test(jid)) {
                setImmediate(() => {
                    boostManager.runPacedQueue(localTargets, sendOneReact, {
                        kind: 'chreact',
                        target: jid,
                        channelName: chName,
                        durationMs: reactDurationMs,
                        minGapMs: 250
                    }).catch(() => {});
                });
                ctx.react('✅');
                return await ctx.reply(
                    `🚀 *TIMED REACTIONS STARTED!*\n\n` +
                    `🎯 *Channel:* ${chName}\n` +
                    `📝 *Post:* #${serverId}\n` +
                    `😊 *Emojis:* ${emojiPool.join(' ')}\n` +
                    `🔢 *Target Reacts:* ${reactCountTarget > 0 ? reactCountTarget : alloc.estimatedTotal}\n` +
                    `⏳ *Duration:* ${boostManager.formatDuration(reactDurationMs)}\n` +
                    `🖥️ *Servers:* ${1 + alloc.remoteQuotas.length} (${localTargets.length} Local)\n\n` +
                    `📊 \`${ctx.prefix}booststatus\` | 🛑 \`${ctx.prefix}booststop\``
                );
            }

            let localReacted = 0;
            if (jid && /^\d+@newsletter$/.test(jid)) {
                for (let i = 0; i < localTargets.length; i++) {
                    if (await sendOneReact(localTargets[i], i)) localReacted++;
                    if (i < localTargets.length - 1) await sleep(180);
                }
            }

            await withTimeout(clusterReactPromise, 8000).catch(() => []);
            ctx.react('✅');
            const meshCount = getMeshCount();
            await ctx.reply(
                `✅ *REACTIONS SENT ACROSS ${reactCountTarget > 0 ? `${reactCountTarget} TARGET BOTS` : `ALL ${meshCount} SERVERS`}!*\n\n` +
                `🎯 *Channel:* ${chName}\n` +
                `📝 *Post:* #${serverId}\n` +
                `😊 *Emoji:* ${emojiPool.join(' ')}\n` +
                `🤖 *Local Paired Bots:* ${localReacted}/${localTargets.length}\n` +
                `🖥️ *Cluster:* All ${meshCount} Servers (Main + Mini Mesh)`
            );
        }
    },
    {
        name: 'chvote',
        aliases: ['channelvote', 'vote'],
        category: 'channel',
        desc: 'Channel Poll ya Chat Poll par vote karein (.chvote <post-link> 1)',
        handler: async (ctx) => handleMiniChvote(ctx, null)
    },
    {
        name: 'vote1',
        aliases: ['v1'],
        category: 'channel',
        desc: 'Option 1 par vote karein',
        handler: async (ctx) => handleMiniChvote(ctx, '1')
    },
    {
        name: 'vote2',
        aliases: ['v2'],
        category: 'channel',
        desc: 'Option 2 par vote karein',
        handler: async (ctx) => handleMiniChvote(ctx, '2')
    },
    {
        name: 'vote3',
        aliases: ['v3'],
        category: 'channel',
        desc: 'Option 3 par vote karein',
        handler: async (ctx) => handleMiniChvote(ctx, '3')
    },
    {
        name: 'vote4',
        aliases: ['v4'],
        category: 'channel',
        desc: 'Option 4 par vote karein',
        handler: async (ctx) => handleMiniChvote(ctx, '4')
    },
    {
        name: 'chcreate',
        aliases: ['newchannel'],
        category: 'channel',
        desc: 'Naya WhatsApp Channel banayein (.chcreate Name | Desc)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const [name, desc] = splitPipeArgs(ctx.fullArgs);
            if (!name) return ctx.reply(`Usage: *${ctx.prefix}chcreate Tech Updates | Daily News*`);
            const created = await ctx.sock.newsletterCreate(name, desc || '');
            await ctx.reply(
                `🎉 *Naya WhatsApp Channel Ban Gaya!*\n` +
                `📛 *Name:* ${created.name}\n` +
                `🆔 *JID:* \`${created.id}\`\n` +
                (created.invite ? `🔗 *Link:* https://whatsapp.com/channel/${created.invite}` : '')
            );
        }
    },
    {
        name: 'chname',
        aliases: ['setchname'],
        category: 'channel',
        desc: 'Apne channel ka naam update karein (.chname <link|jid> | New Name)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const [targetPart, newName] = splitPipeArgs(ctx.fullArgs);
            const info = await resolveChannelTarget(ctx.sock, targetPart, ctx.msg);
            if (!info || !newName) return ctx.reply(`Usage: *${ctx.prefix}chname <link|jid> | Naya Naam*`);
            await ctx.sock.newsletterUpdateName(info.jid, newName);
            await ctx.reply(`✅ Channel name update ho kar *${newName}* ho gaya!`);
        }
    },
    {
        name: 'chdesc',
        aliases: ['setchdesc'],
        category: 'channel',
        desc: 'Apne channel ki description update karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const [targetPart, newDesc] = splitPipeArgs(ctx.fullArgs);
            const info = await resolveChannelTarget(ctx.sock, targetPart, ctx.msg);
            if (!info || !newDesc) return ctx.reply(`Usage: *${ctx.prefix}chdesc <link|jid> | New Description*`);
            await ctx.sock.newsletterUpdateDescription(info.jid, newDesc);
            await ctx.reply(`✅ Channel description update ho gayi for *${info.name}*!`);
        }
    },
    {
        name: 'chsetpp',
        aliases: ['setchpp'],
        category: 'channel',
        desc: 'Reply ki gayi image se channel icon update karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            const media = await extractMedia(ctx.quotedMsg || ctx.content);
            if (!info || !media || media.mediaType !== 'image') {
                return ctx.reply(`Usage: Image par reply karke *${ctx.prefix}chsetpp <channel-link|jid>* chalayein.`);
            }
            await ctx.sock.newsletterUpdatePicture(info.jid, media.buffer);
            await ctx.reply(`✅ Channel profile picture update ho gayi for *${info.name}*!`);
        }
    },
    {
        name: 'chdelpp',
        aliases: ['delchpp'],
        category: 'channel',
        desc: 'Channel icon remove karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chdelpp <channel-link|jid>*`);
            await ctx.sock.newsletterRemovePicture(info.jid);
            await ctx.reply(`🗑️ Channel picture remove ho gayi for *${info.name}*!`);
        }
    },
    {
        name: 'channels',
        aliases: ['chadmins', 'mychannels'],
        category: 'channel',
        desc: 'Tamam subscribed & admin WhatsApp Channels list karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const list = await getSubscribedChannels(ctx.sock, false);
            if (!list.length) return ctx.reply('ℹ️ Koi subscribed ya admin channel nahi mila.');
            const lines = list.slice(0, 35).map((c, i) => `${i + 1}. *${c.name}* [${c.role}]\n   \`${c.jid}\` (${c.followers} followers)`);
            await ctx.reply(`📢 *YOUR CHANNELS (${list.length}):*\n\n${lines.join('\n')}`);
        }
    },
    {
        name: 'chsubscribers',
        aliases: ['chsubs', 'chcount'],
        category: 'channel',
        desc: 'Channel ke subscribers count aur stats dekhein',
        handler: async (ctx) => {
            const info = await resolveChannelTarget(ctx.sock, ctx.args[0] || '', ctx.msg);
            if (!info) return ctx.reply(`Usage: *${ctx.prefix}chsubscribers <channel-link|jid>*`);
            let subs = info.followers;
            try {
                const res = await ctx.sock.newsletterSubscribers(info.jid);
                if (res?.subscribers != null) subs = res.subscribers;
            } catch (_) {}
            await ctx.reply(`📊 *${info.name}*\n🆔 \`${info.jid}\`\n👥 *Subscribers:* ${subs ?? 'N/A'}`);
        }
    }
];

function parseEmojiTokens(raw, fallback = ['❤️', '🔥', '👍']) {
    const emojiTokens = String(raw || '').split(/[\s,]+/).filter(Boolean);
    return emojiTokens.length ? emojiTokens : [...fallback];
}

async function resolveArcChannelJid(ctx, rawArg, existingMap = {}) {
    const targetArg = String(rawArg || '').trim();
    if (!targetArg) return { jid: null, info: null };
    const entries = Object.values(existingMap || {});
    if (/^\d+$/.test(targetArg) && Number(targetArg) >= 1 && Number(targetArg) <= entries.length) {
        return { jid: entries[Number(targetArg) - 1].jid, info: entries[Number(targetArg) - 1] };
    }
    if (/^\d+@newsletter$/.test(targetArg)) {
        return { jid: targetArg, info: existingMap[targetArg] || null };
    }
    const resolved = await resolveChannelWithClusterFallback(ctx, targetArg).catch(() => null);
    return { jid: resolved?.jid || null, info: resolved };
}

async function handleChautofollow(ctx, forcedSub = null) {
    if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
    const cmd = (ctx.commandName || '').toLowerCase();
    let sub = forcedSub || (ctx.args[0] || '').toLowerCase();
    let targetArg = forcedSub ? (ctx.args[0] || '') : (ctx.args[1] || '');

    if (!forcedSub) {
        if (cmd === 'delafc' || cmd === 'rmafc' || cmd === 'afcdel') {
            sub = 'del';
            targetArg = ctx.args[0] || '';
        } else if (cmd === 'afclist' || cmd === 'listafc' || cmd === 'afcls') {
            sub = 'list';
        } else if (['chsync', 'afcsync', 'syncchannels', 'channelsync'].includes(cmd) || sub === 'sync') {
            sub = 'run';
        } else if (!sub) {
            sub = 'list';
        } else if (!['add', 'del', 'delete', 'remove', 'rm', 'run', 'list'].includes(sub)) {
            sub = 'add';
            targetArg = ctx.args[0] || '';
        }
    }

    const cfg = configStore.getConfig();
    const list = [...(cfg.autoFollowChannels || [])];

    if (sub === 'add') {
        const info = await resolveChannelWithClusterFallback(ctx, targetArg);
        if (!info) {
            return ctx.reply(`❌ Valid channel link ya JID dein.\nExample: *${ctx.prefix}afc https://whatsapp.com/channel/CODE*`);
        }
        const entry = {
            jid: info.jid,
            name: info.name,
            link: targetArg && targetArg.includes('whatsapp.com/channel/') ? targetArg : '',
            code: info.inviteCode || '',
            addedBy: 'MR SAQIB',
            addedAt: Date.now()
        };
        if (!list.some((x) => x.jid === info.jid)) {
            list.push(entry);
            configStore.updateConfig({ autoFollowChannels: list });
            tenantManager.pushPlatformControlsSync({ mandatoryAfc: list }).catch(() => {});
        }
        const localSocks = typeof ctx.runtime?.getAllSocks === 'function' ? ctx.runtime.getAllSocks() : [ctx.sock];
        const targets = localSocks.length ? localSocks : [ctx.sock];
        let localOk = 0;
        for (const s of targets) {
            await s?.newsletterFollow?.(info.jid).then(() => { localOk++; }).catch(() => {});
            await s?.subscribeNewsletterUpdates?.(info.jid).catch(() => {});
            if (targets.length > 1) await sleep(300);
        }
        clusterMesh.broadcastToAllClusters('sync_auto_follow', {
            action: 'add',
            channel: entry
        }).catch(() => {});
        const meshCount = getMeshCount();
        return ctx.reply(
            `✅ *${info.name}* Cross-Bot Auto-Follow mein add ho gaya!\n` +
            `🆔 \`${info.jid}\`\n` +
            `🤖 *Local Bots Followed:* ${localOk}/${targets.length}\n` +
            `🌐 *Synced Across:* Main Bot + Mini Bot (${meshCount} Servers)`
        );
    }

    if (sub === 'del' || sub === 'delete' || sub === 'remove' || sub === 'rm') {
        if (!targetArg) {
            return ctx.reply(`Usage: *${ctx.prefix}delafc <link | @newsletter JID | number>*`);
        }
        let delJid = targetArg.trim();
        if (/^\d+$/.test(delJid) && Number(delJid) >= 1 && Number(delJid) <= list.length) {
            delJid = list[Number(delJid) - 1].jid;
        } else if (!/^\d+@newsletter$/.test(delJid)) {
            const resolved = await resolveChannelWithClusterFallback(ctx, targetArg).catch(() => null);
            if (resolved?.jid) delJid = resolved.jid;
        }
        const removed = list.find((x) => x.jid === delJid || x.jid.includes(delJid));
        const filtered = removed ? list.filter((x) => x.jid !== removed.jid) : list;
        configStore.updateConfig({ autoFollowChannels: filtered });
        tenantManager.pushPlatformControlsSync({ mandatoryAfc: filtered }).catch(() => {});
        clusterMesh.broadcastToAllClusters('sync_auto_follow', {
            action: 'del',
            jid: removed?.jid || delJid
        }).catch(() => {});
        return ctx.reply(`🗑️ Auto-follow removed${removed ? ` (*${removed.name}*)` : ''} & synced (${filtered.length} remaining).`);
    }

    if (sub === 'run') {
        const localSocks = typeof ctx.runtime?.getAllSocks === 'function' ? ctx.runtime.getAllSocks() : [ctx.sock];
        const targets = localSocks.length ? localSocks : [ctx.sock];
        let done = 0;
        for (const s of targets) {
            for (const ch of list) {
                try {
                    await s?.newsletterFollow?.(ch.jid);
                    await s?.subscribeNewsletterUpdates?.(ch.jid).catch(() => {});
                    done++;
                    await sleep(400);
                } catch (_) {}
            }
        }
        const channelsMap = Object.fromEntries(list.map((c) => [c.jid, c]));
        clusterMesh.broadcastToAllClusters('sync_auto_follow', {
            action: 'sync',
            forceSync: true,
            data: { channels: channelsMap, updatedAt: Date.now() }
        }).catch(() => {});
        return ctx.reply(`⚡ Cross-Bot Auto-Follow sync completed: *${done}* follows across *${targets.length}* local bots + broadcasted to ${getMeshCount()} servers.`);
    }

    if (!list.length) {
        return ctx.reply(`ℹ️ Auto-Follow list khali hai.\nAdd: *${ctx.prefix}afc <link>* ya *${ctx.prefix}chautofollow add <link>*`);
    }
    return ctx.reply(
        `📌 *CROSS-BOT AUTO-FOLLOW CHANNELS (${list.length}):*\n\n` +
        list.map((c, i) => `${i + 1}. *${c.name}*\n   \`${c.jid}\``).join('\n') +
        `\n\nCommands: \`${ctx.prefix}afc <link>\` | \`${ctx.prefix}delafc <jid|num>\` | \`${ctx.prefix}chsync\``
    );
}

async function handleArcCommand(ctx, forcedAction = null) {
    const isMaster = hasMasterChannelAccess(ctx);
    const cmd = (ctx.commandName || '').toLowerCase();
    const cfg = configStore.getConfig();
    const arcMap = { ...(cfg.arcChannels || {}) };
    const sub = forcedAction || (ctx.args[0] || '').toLowerCase();
    const senderDigits = configStore.normalizeDigits(ctx.senderDigits || ctx.sock?.user?.id);

    if (cmd === 'arclist' || sub === 'list' || sub === 'ls') {
        const allEntries = Object.values(arcMap);
        const entries = isMaster
            ? allEntries
            : allEntries.filter((c) => {
                const ab = configStore.normalizeDigits(c?.addedBy);
                return senderDigits && ab && (ab === senderDigits || ab.endsWith(senderDigits) || senderDigits.endsWith(ab));
            });
        if (!entries.length) {
            return ctx.reply(
                `ℹ️ *ARC List khali hai.*\n` +
                `Add: *${ctx.prefix}arc https://whatsapp.com/channel/CODE ❤️ 🔥 50 1h*\n` +
                `Ya: *${ctx.prefix}autochreact https://whatsapp.com/channel/CODE ❤️*`
            );
        }
        return ctx.reply(
            `⚡ *CROSS-BOT AUTO CHANNEL REACTIONS (${entries.length}):*\n` +
            `🛡️ *Global Engine:* ${cfg.arcEnabled !== false ? 'ON' : 'PAUSED'} | ${cfg.arcLocked ? '🔒 Locked' : '🔓 Unlocked'}\n\n` +
            entries.map((c, i) => `${i + 1}. *${c.name}* (${c.enabled === false ? 'OFF' : 'ON'}${c.premium ? ' ⭐VIP' : ''})\n   🆔 \`${c.jid}\` | 😊 ${(c.emojis || ['❤️']).join(' ')} | 🔢 ${c.count > 0 ? `${c.count}x` : 'All'} | ⏳ ${boostManager.formatDuration(c.durationMs || 0)}`).join('\n') +
            `\n\nRemove: \`${ctx.prefix}arcdel <jid|num>\``
        );
    }

    if (cfg.arcLocked && !isMaster && !['unlock'].includes(sub)) {
        return ctx.reply(`🔒 *ARC Settings Master Owner ne lock ki hui hain!*`);
    }

    if (cmd === 'arcdel' || sub === 'del' || sub === 'delete' || sub === 'rm' || sub === 'remove') {
        const targetArg = (forcedAction === 'del' || cmd === 'arcdel' ? ctx.args[0] : ctx.args[1]) || '';
        if (!targetArg) return ctx.reply(`Usage: *${ctx.prefix}arcdel <channel-link | @newsletter JID | number>*`);
        const { jid: targetJid } = await resolveArcChannelJid(ctx, targetArg, arcMap);
        if (!targetJid || !arcMap[targetJid]) {
            return ctx.reply(`❌ ARC list mein \`${targetArg}\` nahi mila.`);
        }
        if (!isMaster) {
            const ab = configStore.normalizeDigits(arcMap[targetJid]?.addedBy);
            if (!senderDigits || !ab || (ab !== senderDigits && !ab.endsWith(senderDigits) && !senderDigits.endsWith(ab))) {
                return ctx.reply('🔒 Aap sirf apna add kiya hua ARC channel remove kar sakte hain!');
            }
        }
        const removedName = arcMap[targetJid].name || targetJid;
        delete arcMap[targetJid];
        configStore.updateConfig({ arcChannels: arcMap });
        if (isMaster) tenantManager.pushPlatformControlsSync({ mandatoryArc: arcMap }).catch(() => {});
        clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'del', jid: targetJid }).catch(() => {});
        return ctx.reply(`🗑️ *${removedName}* ko Main + Mini Bot ARC list se delete kar diya!`);
    }

    if (sub === 'on' || sub === 'off') {
        if (!isMaster) return denyChannelOwner(ctx);
        const enabled = sub === 'on';
        for (const key of Object.keys(arcMap)) {
            arcMap[key].enabled = enabled;
        }
        configStore.updateConfig({ arcEnabled: enabled, arcChannels: arcMap });
        if (enabled) await clusterMesh.syncAllNewsletterSubscriptions(ctx.sock).catch(() => {});
        clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'global_toggle', enabled }).catch(() => {});
        for (const key of Object.keys(arcMap)) {
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'toggle', jid: key, enabled }).catch(() => {});
        }
        return ctx.reply(`✅ Cross-Bot Channel Auto-React ab *${sub.toUpperCase()}* hai!`);
    }

    const rawArgs = sub === 'add' ? ctx.args.slice(1) : [...(ctx.args || [])];
    const parsed = parseMiniChannelInput(rawArgs, ctx.msg, '', { skipLoosePostId: true });
    const lookupToken = parsed.code
        ? `https://whatsapp.com/channel/${parsed.code}`
        : (parsed.jid || rawArgs[0] || '');
    const info = await resolveChannelTarget(ctx.sock, lookupToken, ctx.msg).catch(() => null);
    let jid = info?.jid || parsed.jid;
    if (!jid && parsed.code) {
        const cRes = await clusterMesh.resolveFromClusters('resolve_channel', { code: parsed.code }, (d) => d?.jid && /^\d+@newsletter$/.test(d.jid));
        if (cRes?.jid) jid = cRes.jid;
    }
    if (!jid) {
        return ctx.reply(
            `📢 *CROSS-BOT AUTO CHANNEL REACT (.arc — PUBLIC)*\n\n` +
            `• *${ctx.prefix}arc https://whatsapp.com/channel/CODE ❤️ 🔥 50 1h*\n` +
            `• *${ctx.prefix}arclist* | *${ctx.prefix}arcdel <link|num>*\n\n` +
            `✨ _Ab har user apna channel auto-react (bina forward spam ke) add kar sakta hai!_`
        );
    }

    if (cfg.arcBlocked?.[jid]) {
        return ctx.reply(`🚫 *Channel Blocked hai!*`);
    }

    if (!isMaster) {
        const myChannels = Object.values(arcMap).filter((c) => {
            const ab = configStore.normalizeDigits(c?.addedBy);
            return senderDigits && ab && (ab === senderDigits || ab.endsWith(senderDigits) || senderDigits.endsWith(ab));
        });
        if (!arcMap[jid] && myChannels.length >= 3) {
            return ctx.reply(`⚠️ *Public Limit Reached (3/3 Channels).* Pehle purana channel \`${ctx.prefix}arcdel <link>\` se delete karein!`);
        }
    }

    const boostArc = boostManager.getSection('arc');
    const parsedBoost = boostManager.extractBoostOverrides(
        String(parsed.extraText || '').split(/\s+/).filter(Boolean),
        { count: boostArc.count || 0, durationMs: boostArc.durationMs || 0, ttlMs: boostArc.ttlMs || 0 }
    );
    const cleanedEmojiText = parsedBoost.remainingTokens.join(' ').trim();
    const extractedEmojis = extractMiniEmojis(cleanedEmojiText);
    const emojis = extractedEmojis.length ? extractedEmojis : parseEmojiTokens(cleanedEmojiText, ['❤️', '🔥', '👍']);
    const entry = {
        jid,
        name: info?.name || parsed.name || 'WhatsApp Channel',
        link: parsed.code ? `https://whatsapp.com/channel/${parsed.code}` : '',
        invite: parsed.code || info?.inviteCode || '',
        emojis,
        count: parsedBoost.count,
        durationMs: parsedBoost.durationMs,
        ttlMs: parsedBoost.ttlMs,
        expiresAt: parsedBoost.ttlMs > 0 ? (Date.now() + parsedBoost.ttlMs) : 0,
        addedBy: senderDigits || 'public',
        isMaster: Boolean(isMaster),
        enabled: true,
        addedAt: Date.now()
    };
    arcMap[jid] = entry;
    configStore.updateConfig({ arcEnabled: true, arcChannels: arcMap });
    if (isMaster) tenantManager.pushPlatformControlsSync({ mandatoryArc: arcMap }).catch(() => {});
    const localSocks = typeof ctx.runtime?.getAllSocks === 'function' ? ctx.runtime.getAllSocks() : [ctx.sock];
    const targets = localSocks.length ? localSocks : [ctx.sock];
    for (const s of targets) {
        await s?.subscribeNewsletterUpdates?.(jid).catch(() => {});
        if (targets.length > 1) await sleep(200);
    }
    await clusterMesh.syncAllNewsletterSubscriptions(targets, [jid]).catch(() => {});
    clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'add', channel: entry }).catch(() => {});
    ctx.react('✅');
    return ctx.reply(
        `✅ *CROSS-BOT AUTO CHANNEL REACT ACTIVE!*\n\n` +
        `🎯 *Channel:* ${entry.name}\n` +
        `🆔 \`${entry.jid}\`\n` +
        `😊 *Emojis:* ${emojis.join(' ')}\n` +
        `🔢 *Reacts / Post:* ${entry.count > 0 ? entry.count : 'All Bots'}\n` +
        `⏳ *Spread Time:* ${boostManager.formatDuration(entry.durationMs)}${entry.ttlMs > 0 ? `\n🕒 *Active For:* ${boostManager.formatDuration(entry.ttlMs)}` : ''}\n` +
        `🌐 *Synced Across:* Main Bot + Mini Bot (${getMeshCount()} Servers)`
    );
}

    const channelCommandsTail = [
    {
        name: 'chautofollow',
        aliases: ['autofollowch'],
        category: 'channel',
        desc: 'Cross-bot Auto-Follow channel list add/del/list/sync karein (Main + Mini)',
        ownerOnly: true,
        handler: async (ctx) => handleChautofollow(ctx)
    },
    {
        name: 'afc',
        aliases: ['autofollow', 'addafc'],
        category: 'channel',
        desc: 'Channel ko Auto-Follow list mein add aur all servers se follow karein',
        ownerOnly: true,
        handler: async (ctx) => handleChautofollow(ctx, ctx.args[0] ? null : 'list')
    },
    {
        name: 'delafc',
        aliases: ['rmafc', 'afcdel'],
        category: 'channel',
        desc: 'Auto-Follow list se channel remove karein',
        ownerOnly: true,
        handler: async (ctx) => handleChautofollow(ctx, 'del')
    },
    {
        name: 'afclist',
        aliases: ['listafc', 'afcls'],
        category: 'channel',
        desc: 'Auto-Follow channels ki list dekhein',
        ownerOnly: true,
        handler: async (ctx) => handleChautofollow(ctx, 'list')
    },
    {
        name: 'chsync',
        aliases: ['afcsync', 'syncchannels', 'channelsync'],
        category: 'channel',
        desc: 'Tamam Auto-Follow channels ko all servers par sync/follow karein',
        ownerOnly: true,
        handler: async (ctx) => handleChautofollow(ctx, 'run')
    },
    {
        name: 'arc',
        aliases: ['autoreactch'],
        category: 'channel',
        desc: 'Public Cross-bot Auto Channel Reaction setup (.arc <link> [emojis] [count] [time])',
        handler: async (ctx) => handleArcCommand(ctx)
    },
    {
        name: 'autochreact',
        aliases: ['chautoreact', 'chreactauto', 'afreact'],
        category: 'channel',
        desc: 'Auto Channel Reaction shortcut (.autochreact <link> ❤️ 🔥 50 1h)',
        handler: async (ctx) => handleArcCommand(ctx)
    },
    {
        name: 'arclist',
        aliases: ['listarc'],
        category: 'channel',
        desc: 'Active ARC Auto-React channels ki list dekhein',
        handler: async (ctx) => handleArcCommand(ctx, 'list')
    },
    {
        name: 'arcdel',
        aliases: ['delarc', 'removearc'],
        category: 'channel',
        desc: 'ARC list se channel remove karein (.arcdel <link|num>)',
        handler: async (ctx) => handleArcCommand(ctx, 'del')
    },
    {
        name: 'chconfig',
        aliases: ['boostconfig', 'boostset', 'arcsetconfig'],
        category: 'channel',
        desc: 'React, Vote, Follow, ARC aur Auto-React count & spread time customize karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const sub = String(ctx.args[0] || '').toLowerCase().trim();
            if (!sub || sub === 'status' || sub === 'show') {
                return ctx.reply(boostManager.formatDashboard(ctx.prefix || '.'));
            }
            if (sub === 'reset' || sub === 'clear' || sub === 'default') {
                boostManager.resetSettings();
                clusterMesh.broadcastToAllClusters('sync_boost_settings', { settings: boostManager.loadSettings() }).catch(() => {});
                return ctx.reply('✅ *Saari Boost & Auto-React settings default (All / Instant) par reset ho gayin!*');
            }
            const sectionMap = {
                react: 'react', chreact: 'react',
                vote: 'vote', chvote: 'vote', voting: 'vote', poll: 'vote',
                follow: 'follow', chfollow: 'follow', follower: 'follow', followers: 'follow',
                arc: 'arc',
                autoreact: 'autoreact', chautoreact: 'autoreact', followed: 'autoreact'
            };
            const secKey = sectionMap[sub];
            if (!secKey || ctx.args.length < 2) {
                return ctx.reply(boostManager.formatDashboard(ctx.prefix || '.'));
            }
            let enabledOverride = null;
            const cleanTokens = [];
            for (const t of ctx.args.slice(1)) {
                const low = String(t || '').toLowerCase();
                if (secKey === 'autoreact' && ['on', 'enable', 'start'].includes(low)) { enabledOverride = true; continue; }
                if (secKey === 'autoreact' && ['off', 'disable', 'stop'].includes(low)) { enabledOverride = false; continue; }
                cleanTokens.push(t);
            }
            const cur = boostManager.getSection(secKey);
            const parsed = boostManager.extractBoostOverrides(cleanTokens, cur);
            const updated = boostManager.updateSection(secKey, {
                count: parsed.count,
                durationMs: parsed.durationMs,
                ...(secKey === 'arc' ? { ttlMs: parsed.ttlMs } : {}),
                ...(secKey === 'autoreact' && enabledOverride !== null ? { enabled: enabledOverride } : {})
            });
            clusterMesh.broadcastToAllClusters('sync_boost_settings', { settings: updated }).catch(() => {});
            const sec = updated[secKey];
            return ctx.reply(
                `✅ *${secKey.toUpperCase()} Settings Updated!*\n` +
                `🔢 *Count Limit:* ${sec.count > 0 ? `${sec.count} per run/post` : 'All Sessions'}\n` +
                `⏳ *Spread Time:* ${boostManager.formatDuration(sec.durationMs)}` +
                (secKey === 'arc' && sec.ttlMs > 0 ? `\n🕒 *ARC Active TTL:* ${boostManager.formatDuration(sec.ttlMs)}` : '') +
                `\n🌐 *Synced:* Main + Mini Bot Mesh`
            );
        }
    },
    {
        name: 'booststatus',
        aliases: ['chbooststatus'],
        category: 'channel',
        desc: 'Active timed boost jobs aur custom settings dekhein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            return ctx.reply(boostManager.formatDashboard(ctx.prefix || '.'));
        }
    },
    {
        name: 'booststop',
        aliases: ['chbooststop'],
        category: 'channel',
        desc: 'Chal rahe timed boost tasks ko stop karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const stoppedLocal = boostManager.stopJobs(ctx.args[0] || 'all');
            clusterMesh.broadcastToAllClusters('stop_boost_jobs', { kind: ctx.args[0] || 'all' }).catch(() => {});
            return ctx.reply(`🛑 *Boost Tasks Stopped:* ${stoppedLocal} local job(s) stopped + remote servers signaled!`);
        }
    },
    {
        name: 'arcstop',
        aliases: ['pausearc'],
        category: 'channel',
        desc: 'All ya specific ARC channel auto-reaction pause karein (.arcstop [link|all])',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const arcMap = { ...(cfg.arcChannels || {}) };
            const target = (ctx.args[0] || '').trim();
            if (!target || target.toLowerCase() === 'all') {
                for (const key of Object.keys(arcMap)) arcMap[key].enabled = false;
                configStore.updateConfig({ arcEnabled: false, arcChannels: arcMap });
                clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'global_toggle', enabled: false }).catch(() => {});
                return ctx.reply('🛑 *ARC STOPPED!* Tamam channels par auto-reaction pause kar diya gaya.');
            }
            const { jid } = await resolveArcChannelJid(ctx, target, arcMap);
            if (!jid || !arcMap[jid]) return ctx.reply(`❌ ARC list mein \`${target}\` nahi mila!`);
            arcMap[jid].enabled = false;
            configStore.updateConfig({ arcChannels: arcMap });
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'toggle', jid, enabled: false }).catch(() => {});
            return ctx.reply(`🛑 *${arcMap[jid].name || jid}* ka auto-reaction PAUSE kar diya gaya!`);
        }
    },
    {
        name: 'arcstart',
        aliases: ['arcresume'],
        category: 'channel',
        desc: 'Paused ARC channel auto-reaction dobara resume karein (.arcstart [link|all])',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const arcMap = { ...(cfg.arcChannels || {}) };
            const target = (ctx.args[0] || '').trim();
            if (!target || target.toLowerCase() === 'all') {
                for (const key of Object.keys(arcMap)) arcMap[key].enabled = true;
                configStore.updateConfig({ arcEnabled: true, arcChannels: arcMap });
    tenantManager.pushPlatformControlsSync({ mandatoryArc: arcMap }).catch(() => {});
                await clusterMesh.syncAllNewsletterSubscriptions(ctx.sock).catch(() => {});
                clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'global_toggle', enabled: true }).catch(() => {});
                return ctx.reply('🟢 *ARC RESUMED!* Tamam channels par auto-reaction shuru ho gaya.');
            }
            const { jid } = await resolveArcChannelJid(ctx, target, arcMap);
            if (!jid || !arcMap[jid]) return ctx.reply(`❌ ARC list mein \`${target}\` nahi mila!`);
            arcMap[jid].enabled = true;
            configStore.updateConfig({ arcEnabled: true, arcChannels: arcMap });
    tenantManager.pushPlatformControlsSync({ mandatoryArc: arcMap }).catch(() => {});
            await clusterMesh.syncAllNewsletterSubscriptions(ctx.sock).catch(() => {});
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'toggle', jid, enabled: true }).catch(() => {});
            return ctx.reply(`🟢 *${arcMap[jid].name || jid}* ka auto-reaction RESUME ho gaya!`);
        }
    },
    {
        name: 'arcremoveall',
        aliases: ['cleararc', 'wipearc'],
        category: 'channel',
        desc: 'ARC list ke tamam channels ek sath remove karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            if (cfg.arcLocked) return ctx.reply(`🔒 *ARC Locked hai!* Pehle *${ctx.prefix}arcunlock* chalayein.`);
            const count = Object.keys(cfg.arcChannels || {}).length;
            configStore.updateConfig({ arcChannels: {} });
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'clear_all' }).catch(() => {});
            return ctx.reply(`🗑️ *Tamam (${count}) ARC channels remove kar diye gaye!*`);
        }
    },
    {
        name: 'arclock',
        category: 'channel',
        desc: 'ARC settings ko lock karein taake koi change na kar sake',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            configStore.updateConfig({ arcLocked: true });
            return ctx.reply('🔒 *ARC Settings LOCKED!* Ab changes karne se pehle unlock zaroori hoga.');
        }
    },
    {
        name: 'arcunlock',
        category: 'channel',
        desc: 'ARC settings lock khatam karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            configStore.updateConfig({ arcLocked: false });
            return ctx.reply('🔓 *ARC Settings UNLOCKED!* Ab edits allowed hain.');
        }
    },
    {
        name: 'arclocklist',
        category: 'channel',
        desc: 'ARC lock status dekhein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            return ctx.reply(
                `╭━━━〔 🔒 *ARC LOCK STATUS* 〕━━━┈⊷\n` +
                `┃ 🛡️ *Locked:* ${cfg.arcLocked ? 'YES (Protected)' : 'NO (Unlocked)'}\n` +
                `┃ ⚡ *Global Engine:* ${cfg.arcEnabled !== false ? '🟢 ON' : '⏸️ PAUSED'}\n` +
                `┃ 🚫 *Blocked Channels:* ${Object.keys(cfg.arcBlocked || {}).length}\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'arcblock',
        category: 'channel',
        desc: 'Kisi channel ko ARC se block karein (.arcblock <link|jid>)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            if (!ctx.args[0]) return ctx.reply(`Usage: *${ctx.prefix}arcblock <channel_link | @newsletter JID>*`);
            const cfg = configStore.getConfig();
            const arcMap = { ...(cfg.arcChannels || {}) };
            const { jid, info } = await resolveArcChannelJid(ctx, ctx.args[0], arcMap);
            if (!jid) return ctx.reply('❌ Channel resolve nahi ho saka!');
            const blocked = { ...(cfg.arcBlocked || {}), [jid]: { name: info?.name || jid, blockedAt: Date.now() } };
            delete arcMap[jid];
            configStore.updateConfig({ arcBlocked: blocked, arcChannels: arcMap });
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'del', jid }).catch(() => {});
            return ctx.reply(`🚫 *Channel ARC se block kar diya gaya:* \`${jid}\``);
        }
    },
    {
        name: 'arcunblock',
        category: 'channel',
        desc: 'Blocked channel ko ARC mein dubara allow karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            if (!ctx.args[0]) return ctx.reply(`Usage: *${ctx.prefix}arcunblock <channel_link | @newsletter JID>*`);
            const cfg = configStore.getConfig();
            const blocked = { ...(cfg.arcBlocked || {}) };
            const { jid } = await resolveArcChannelJid(ctx, ctx.args[0], blocked);
            const target = jid || ctx.args[0].trim();
            if (!blocked[target]) return ctx.reply('ℹ️ Ye channel blocked list mein nahi tha.');
            delete blocked[target];
            configStore.updateConfig({ arcBlocked: blocked });
            return ctx.reply(`✅ *Channel unblock kar diya gaya:* \`${target}\``);
        }
    },
    {
        name: 'arcblocklist',
        category: 'channel',
        desc: 'Blocked ARC channels ki list dekhein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const blocked = configStore.getConfig().arcBlocked || {};
            const keys = Object.keys(blocked);
            if (!keys.length) return ctx.reply('ℹ️ Koi channel ARC se blocked nahi hai.');
            const lines = keys.map((k, i) => `┃ ${i + 1}. \`${k}\` (${blocked[k]?.name || 'Channel'})`).join('\n');
            return ctx.reply(`╭━━━〔 🚫 *BLOCKED ARC CHANNELS (${keys.length})* 〕━━━┈⊷\n${lines}\n╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`);
        }
    },
    {
        name: 'arcprem',
        category: 'channel',
        desc: 'Channel ko VIP / Premium fast ARC mode mein set karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            if (!ctx.args[0]) return ctx.reply(`Usage: *${ctx.prefix}arcprem <channel_link | @newsletter JID> [emojis]*`);
            const cfg = configStore.getConfig();
            const arcMap = { ...(cfg.arcChannels || {}) };
            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '🔥 ❤️', { skipLoosePostId: true });
            const { jid, info } = await resolveArcChannelJid(ctx, ctx.args[0], arcMap);
            const targetJid = jid || parsed.jid;
            if (!targetJid) return ctx.reply('❌ Channel resolve nahi hua!');
            const emojis = parseEmojiTokens(parsed.extraText, ['🔥', '❤️']);
            arcMap[targetJid] = {
                ...(arcMap[targetJid] || {}),
                jid: targetJid,
                name: info?.name || arcMap[targetJid]?.name || 'VIP Channel',
                emojis,
                enabled: true,
                premium: true,
                addedAt: arcMap[targetJid]?.addedAt || Date.now()
            };
            configStore.updateConfig({ arcEnabled: true, arcChannels: arcMap });
    tenantManager.pushPlatformControlsSync({ mandatoryArc: arcMap }).catch(() => {});
            await ctx.sock.subscribeNewsletterUpdates?.(targetJid).catch(() => {});
            clusterMesh.broadcastToAllClusters('sync_channel_arc', { op: 'add', channel: arcMap[targetJid] }).catch(() => {});
            return ctx.reply(`⭐ *VIP / Premium ARC Set:* \`${targetJid}\` (${emojis.join(' ')})`);
        }
    },
    {
        name: 'arcpremiumlist',
        category: 'channel',
        desc: 'Tamam VIP / Premium ARC channels dekhein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const arcMap = configStore.getConfig().arcChannels || {};
            const prems = Object.entries(arcMap).filter(([, c]) => c?.premium);
            if (!prems.length) return ctx.reply('ℹ️ Koi VIP / Premium ARC channel set nahi hai.');
            const lines = prems.map(([j, c], i) => `┃ ${i + 1}. *${c.name || j}*\n┃    🆔 \`${j}\` ➜ ${(c.emojis || ['🔥']).join(' ')}`).join('\n');
            return ctx.reply(`╭━━━〔 ⭐ *VIP ARC CHANNELS (${prems.length})* 〕━━━┈⊷\n${lines}\n╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`);
        }
    },
    {
        name: 'chstatus',
        aliases: ['arcstatus', 'channelstatus', 'channelscheck'],
        category: 'channel',
        desc: 'Complete Channel Engine status dashboard (ARC + AFC + Forwarder)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const arcEntries = Object.entries(cfg.arcChannels || {});
            const activeArc = arcEntries.filter(([, c]) => c && c.enabled !== false).length;
            const blockedCount = Object.keys(cfg.arcBlocked || {}).length;
            const afCount = (cfg.autoFollowChannels || []).length;
            const ajgCount = (cfg.autoJoinGroups || []).length;
            const selfCount = Object.keys(cfg.selfArcChannels || {}).length;
            const fwd = cfg.channelForwarder || { enabled: true, targetJid: '', channelTargets: {} };

            const arcPreview = arcEntries.slice(0, 12).map(([j, c], idx) => (
                `┃ ${idx + 1}. *${c.name || 'Channel'}* (${c.enabled === false ? '⏸️' : '🟢'}${c.premium ? '⭐' : ''})\n` +
                `┃    🆔 \`${j}\` | ${(c.emojis || ['❤️']).join(' ')}`
            )).join('\n') || `┃ 📭 Koi ARC channel set nahi hai (.arc <link>)`;

            return ctx.reply(
                `╭━━━〔 📊 *CHANNEL MASTER STATUS* 〕━━━┈⊷\n` +
                `┃ ⚡ *ARC Engine:* ${cfg.arcEnabled !== false ? '🟢 ON' : '⏸️ PAUSED'} | ${cfg.arcLocked ? '🔒 Locked' : '🔓 Unlocked'}\n` +
                `┃ 🎯 *ARC Channels:* ${activeArc}/${arcEntries.length} Active (${blockedCount} Blocked)\n` +
                `┃ 👤 *Self-Bot (.achr):* ${selfCount} session(s)\n` +
                `┃ 📌 *Auto-Follow (.afc):* ${afCount} channel(s)\n` +
                `┃ 🏘️ *Auto-Join (.ajg):* ${ajgCount} group(s)\n` +
                `┃ 📨 *Forwarder (.setarc):* ${fwd.enabled !== false ? '🟢 ON' : '🔴 OFF'} (${Object.keys(fwd.channelTargets || {}).length} routes)\n` +
                `┃━━━━━━━━━━━━━━━━━━━━━\n` +
                `${arcPreview}\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'setarc',
        aliases: ['arcset', 'delsetarc', 'unsetarc', 'cleararc', 'resetarc'],
        category: 'channel',
        desc: 'Channel ARC Target / Alert routing configure karein (.setarc list/del/inbox)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const fwd = {
                enabled: cfg.channelForwarder?.enabled !== false,
                targetJid: cfg.channelForwarder?.targetJid || '',
                channelTargets: { ...(cfg.channelForwarder?.channelTargets || {}) }
            };
            const cmd = (ctx.commandName || '').toLowerCase();
            const sub = (ctx.args[0] || '').toLowerCase();

            if (['delsetarc', 'unsetarc', 'cleararc', 'resetarc'].includes(cmd) || ['del', 'unset', 'clear', 'reset', 'off'].includes(sub)) {
                const targetArg = (['delsetarc', 'unsetarc'].includes(cmd) ? ctx.args[0] : ctx.args[1]) || '';
                if (targetArg) {
                    const { jid } = await resolveArcChannelJid(ctx, targetArg, fwd.channelTargets);
                    const delKey = jid || targetArg;
                    delete fwd.channelTargets[delKey];
                } else {
                    fwd.targetJid = '';
                    if (sub === 'off') fwd.enabled = false;
                }
                configStore.updateConfig({ channelForwarder: fwd });
                return ctx.reply(`🗑️ *ARC Target Route updated!*`);
            }

            if (sub === 'list' || sub === 'status' || sub === 'routes') {
                const routes = Object.entries(fwd.channelTargets || {});
                const routeLines = routes.length
                    ? routes.map(([k, v], i) => `┃ ${i + 1}. \`${k}\` ➔ \`${v.targetJid || v}\``).join('\n')
                    : '┃ ℹ️ Koi custom channel route set nahi hai.';
                return ctx.reply(
                    `╭━━━〔 🎯 *ARC ROUTING OVERVIEW* 〕━━━┈⊷\n` +
                    `┃ ⚡ *Status:* ${fwd.enabled ? '🟢 ON' : '🔴 OFF'}\n` +
                    `┃ 📍 *Default Target:* \`${fwd.targetJid || ctx.from}\`\n` +
                    `${routeLines}\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
                );
            }

            if (sub === 'inbox') {
                const ownerDigits = configStore.normalizeDigits(ctx.senderDigits) || configStore.normalizeDigits(ctx.botNumber);
                if (!ownerDigits) return ctx.reply('❌ Sender number resolve nahi ho saka.');
                const ownerJid = `${ownerDigits}@s.whatsapp.net`;
                fwd.targetJid = ownerJid;
                fwd.enabled = true;
                configStore.updateConfig({ channelForwarder: fwd });
                return ctx.reply(`✅ *Default ARC Target reset to Inbox:* \`${ownerJid}\``);
            }

            const firstArg = ctx.args[0] || '';
            if (firstArg.includes('whatsapp.com/channel/') || /^\d+@newsletter$/.test(firstArg)) {
                const { jid, info } = await resolveArcChannelJid(ctx, firstArg, cfg.arcChannels);
                if (!jid) return ctx.reply('❌ Channel link resolve nahi ho saka!');
                fwd.channelTargets[jid] = { channelJid: jid, channelName: info?.name || 'Channel', targetJid: ctx.from };
                fwd.enabled = true;
                configStore.updateConfig({ channelForwarder: fwd });
                return ctx.reply(`✅ *Channel Route Bind:* *${info?.name || jid}* ➔ \`${ctx.from}\``);
            }

            fwd.targetJid = ctx.from;
            fwd.enabled = true;
            configStore.updateConfig({ channelForwarder: fwd });
            return ctx.reply(`✅ *Default ARC Target set to current chat:* \`${ctx.from}\``);
        }
    },
    {
        name: 'chalert',
        category: 'channel',
        desc: 'Channel forwarder/alert settings ON/OFF aur target set karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const fwd = {
                enabled: cfg.channelForwarder?.enabled !== false,
                targetJid: cfg.channelForwarder?.targetJid || '',
                channelTargets: { ...(cfg.channelForwarder?.channelTargets || {}) }
            };
            const sub = (ctx.args[0] || '').toLowerCase();
            if (sub === 'on' || sub === 'off') {
                fwd.enabled = sub === 'on';
                configStore.updateConfig({ channelForwarder: fwd });
                return ctx.reply(`${fwd.enabled ? '✅' : '🛑'} *Channel Alert Forwarder:* ${sub.toUpperCase()}`);
            }
            if (sub === 'set' && ctx.args[1]) {
                const num = configStore.normalizeDigits(ctx.args[1]);
                if (!num) return ctx.reply(`Usage: *${ctx.prefix}chalert set 923XXXXXXXXX*`);
                fwd.targetJid = `${num}@s.whatsapp.net`;
                configStore.updateConfig({ channelForwarder: fwd });
                return ctx.reply(`✅ *Channel Alert Target Updated:* +${num}`);
            }
            return ctx.reply(
                `╭━━━〔 📢 *CHANNEL ALERT SETTINGS* 〕━━━┈⊷\n` +
                `┃ ⚡ *Status:* ${fwd.enabled ? '🟢 ON' : '🔴 OFF'}\n` +
                `┃ 📍 *Target:* \`${fwd.targetJid || 'Default Owner Chat'}\`\n` +
                `┃ 🎯 *Routes:* ${Object.keys(fwd.channelTargets || {}).length}\n` +
                `┃ 👉 *.chalert on/off* | *.chalert set <number>*\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'achr',
        aliases: ['mych', 'mychannel', 'userarc'],
        category: 'channel',
        desc: 'Apne personal bot ke liye 1 channel Auto-React set karein (.achr <link> ❤️ 🔥)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            const botDigitsKey = configStore.normalizeDigits(ctx.sock?.user?.id) || configStore.normalizeDigits(ctx.senderDigits);
            const selfMap = { ...(cfg.selfArcChannels || {}) };
            const sub = (ctx.args[0] || '').toLowerCase();

            if (['del', 'delete', 'rm', 'remove'].includes(sub)) {
                delete selfMap[botDigitsKey];
                configStore.updateConfig({ selfArcChannels: selfMap });
                return ctx.reply('🗑️ Aapka Self-Bot Auto-React channel remove kar diya gaya hai.');
            }

            if (['list', 'info', 'status', 'my'].includes(sub) || !ctx.args[0]) {
                const cur = selfMap[botDigitsKey];
                if (!cur) {
                    return ctx.reply(
                        `📢 *SELF-BOT AUTO-REACT (.achr)*\n\n` +
                        `• Set: *${ctx.prefix}achr <channel_link> ❤️ 🔥 👍*\n` +
                        `• Delete: *${ctx.prefix}achr del*\n` +
                        `_Is se sirf AAPKA apna bot channel posts par react karega!_`
                    );
                }
                return ctx.reply(
                    `╭━━━〔 📢 *YOUR AUTO-REACT CHANNEL* 〕━━━┈⊷\n` +
                    `┃ 📛 *Channel:* ${cur.name}\n` +
                    `┃ 🆔 *JID:* \`${cur.jid}\`\n` +
                    `┃ ✨ *Emojis:* ${(cur.emojis || ['❤️']).join(' ')}\n` +
                    `┃ 🤖 *Mode:* Self-Bot Only (+${botDigitsKey})\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
                );
            }

            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '❤️ 🔥 👍', { skipLoosePostId: true });
            const info = await resolveChannelWithClusterFallback(ctx, parsed.code ? `https://whatsapp.com/channel/${parsed.code}` : (parsed.jid || ctx.args[0]));
            const jid = info?.jid || parsed.jid;
            if (!jid) return ctx.reply('❌ Valid WhatsApp Channel link ya `@newsletter` JID dein!');
            if (cfg.arcBlocked?.[jid]) return ctx.reply(`🚫 Channel \`${jid}\` blocked hai.`);

            const emojis = parseEmojiTokens(parsed.extraText, ['❤️', '🔥', '👍', '✨']);
            const entry = {
                jid,
                name: info?.name || 'WhatsApp Channel',
                link: parsed.code ? `https://whatsapp.com/channel/${parsed.code}` : '',
                emojis,
                enabled: true,
                updatedAt: Date.now()
            };
            selfMap[botDigitsKey] = entry;
            configStore.updateConfig({ selfArcChannels: selfMap });
            await ctx.sock.subscribeNewsletterUpdates?.(jid).catch(() => {});
            ctx.react('✅');
            return ctx.reply(
                `✅ *SELF-BOT AUTO-REACT ACTIVE!*\n` +
                `📛 *Channel:* ${entry.name}\n` +
                `🆔 \`${entry.jid}\`\n` +
                `✨ *Emojis:* ${emojis.join(' ')}`
            );
        }
    },
    {
        name: 'chautojoin',
        aliases: ['autojoin', 'chjoin'],
        category: 'channel',
        desc: 'Tamam connected sessions & servers se channel auto-join karein (.chautojoin <link>)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const raw = ctx.args[0] || '';
            if (!raw) return ctx.reply(`Usage: *${ctx.prefix}chautojoin <whatsapp_channel_link>*`);
            const info = await resolveChannelWithClusterFallback(ctx, raw);
            if (!info?.jid) return ctx.reply('❌ Channel link resolve nahi ho saka!');

            ctx.react('⏳');
            const localSocks = typeof ctx.runtime?.getAllSocks === 'function' ? ctx.runtime.getAllSocks() : [ctx.sock];
            let localOk = 0;
            for (const s of localSocks) {
                if (!s || typeof s.newsletterFollow !== 'function') continue;
                try {
                    await withTimeout(s.newsletterFollow(info.jid), 8000, 'chautojoin');
                    await s.subscribeNewsletterUpdates?.(info.jid).catch(() => {});
                    localOk++;
                } catch (e) {
                    if (/409|already|conflict|subscribed/i.test(String(e?.message || e))) localOk++;
                }
                if (localSocks.length > 1) await sleep(300);
            }
            clusterMesh.broadcastToAllClusters('chfollow', {
                jid: info.jid,
                code: info.inviteCode || null,
                input: raw,
                channelName: info.name
            }).catch(() => {});
            ctx.react('✅');
            return ctx.reply(
                `╭━━━〔 📢 *CHANNEL AUTO-JOIN COMPLETED* 〕━━━┈⊷\n` +
                `┃ 🏷️ *Channel:* *${info.name}*\n` +
                `┃ 🆔 *JID:* \`${info.jid}\`\n` +
                `┃ 👥 *Local Sessions:* ${localOk}/${localSocks.length}\n` +
                `┃ 🌐 *Cluster Mesh:* ${getMeshCount()} Server(s)\n` +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'getcid',
        aliases: ['chcid'],
        category: 'channel',
        desc: 'Channel link se instant JID aur Metadata nikalein (.getcid <link>)',
        handler: async (ctx) => {
            const raw = ctx.args[0] || '';
            const info = await resolveChannelWithClusterFallback(ctx, raw);
            if (!info?.jid) {
                return ctx.reply(`Usage: *${ctx.prefix}getcid https://whatsapp.com/channel/CODE*`);
            }
            return ctx.reply(
                `╭━━━〔 📢 *CHANNEL METADATA* 〕━━━┈⊷\n` +
                `┃ 🏷️ *Name:* ${info.name}\n` +
                `┃ 🆔 *JID:* \`${info.jid}\`\n` +
                (info.followers != null ? `┃ 👥 *Subscribers:* ${info.followers}\n` : '') +
                (info.inviteCode ? `┃ 🔗 *Invite Code:* \`${info.inviteCode}\`\n` : '') +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'chinspect',
        aliases: ['inspect'],
        category: 'channel',
        desc: 'WhatsApp Channel ya Group invite link ko inspect karein (.chinspect <link>)',
        handler: async (ctx) => {
            const text = ctx.fullArgs || getTextFromContent(unwrapMessage(ctx.quotedMsg));
            if (!text) {
                return ctx.reply(`Usage: *${ctx.prefix}chinspect <channel-link ya group-invite-link>*`);
            }
            ctx.react('🔍');
            if (/whatsapp\.com\/channel\//i.test(text) || /@newsletter/i.test(text)) {
                const info = await resolveChannelTarget(ctx.sock, text, ctx.msg).catch(() => null);
                if (!info) return ctx.reply('❌ Channel inspect nahi ho saka!');
                return ctx.reply(
                    `╭━━━〔 ⚡ *CHANNEL INSPECTION* ⚡ 〕━━━┈⊷\n` +
                    `┃ 📢 *Name:* ${info.name}\n` +
                    `┃ 🆔 *JID:* \`${info.jid}\`\n` +
                    (info.followers != null ? `┃ 👥 *Subscribers:* ${info.followers}\n` : '') +
                    (info.inviteCode ? `┃ 🔗 *Code:* \`${info.inviteCode}\`\n` : '') +
                    (info.description ? `┃ 📝 *Bio:* ${info.description.slice(0, 260)}\n` : '') +
                    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
                );
            }
            const gMatch = text.match(/chat\.whatsapp\.com\/([0-9A-Za-z_-]{18,32})/i);
            if (gMatch && typeof ctx.sock.groupGetInviteInfo === 'function') {
                const g = await ctx.sock.groupGetInviteInfo(gMatch[1]).catch(() => null);
                if (!g) return ctx.reply('❌ Group invite inspect nahi ho saka (expired ya invalid link).');
                return ctx.reply(
                    `╭━━━〔 ⚡ *GROUP INVITE INSPECTION* ⚡ 〕━━━┈⊷\n` +
                    `┃ 🏷️ *Group:* ${g.subject || 'N/A'}\n` +
                    `┃ 🆔 *JID:* \`${g.id || 'N/A'}\`\n` +
                    `┃ 👥 *Members:* ${g.size ?? (g.participants || []).length ?? 'N/A'}\n` +
                    (g.desc ? `┃ 📝 *Description:* ${String(g.desc).slice(0, 260)}\n` : '') +
                    `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
                );
            }
            return ctx.reply('❌ Valid WhatsApp Channel ya Group invite link dein!');
        }
    },
    {
        name: 'setchannel',
        aliases: ['setnewsletter', 'viewchannel'],
        category: 'channel',
        desc: 'Bot replies ke neeche "View Channel" forward card channel set karein (Owner)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const cfg = configStore.getConfig();
            if (!ctx.fullArgs) {
                return ctx.reply(
                    `📢 *CURRENT VIEW-CHANNEL CARD:*\n` +
                    `• *Channel Name:* ${cfg.newsletterName}\n` +
                    `• *Newsletter JID:* \`${cfg.newsletterJid}\`\n` +
                    `• *Status:* ${cfg.channelCardEnabled ? 'ON' : 'OFF'}\n\n` +
                    `Usage:\n` +
                    `• *${ctx.prefix}setchannel <channel-link | @newsletter JID>*\n` +
                    `• *${ctx.prefix}setchannel <link> | Custom Name*\n` +
                    `• *${ctx.prefix}channelcard on/off*`
                );
            }
            const [targetPart, customName] = splitPipeArgs(ctx.fullArgs);
            const info = await resolveChannelTarget(ctx.sock, targetPart || ctx.args[0], ctx.msg);
            if (!info?.jid) return ctx.reply(`❌ Valid WhatsApp Channel link ya \`@newsletter\` JID dein (ya channel post par reply karein).`);
            const nameToSet = cfg.botName || 'SIGMA MD';
            configStore.updateConfig({
                newsletterJid: info.jid,
                newsletterName: nameToSet
            });
            await ctx.reply(
                `✅ *Bot Channel JID Updated!*\n` +
                `📛 *Bot Name:* ${nameToSet}\n` +
                `🆔 *JID:* \`${info.jid}\`\n\n` +
                `_Forwarded channel card by default OFF hai (on karne ke liye ${ctx.prefix}channelcard on)._`
            );
        }
    },
    {
        name: 'channelcard',
        aliases: ['viewcard', 'nlcard'],
        category: 'channel',
        desc: 'Messages ke neeche "View Channel" forward card ON/OFF karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const sub = (ctx.args[0] || '').toLowerCase();
            const cfg = configStore.getConfig();
            if (!['on', 'off'].includes(sub)) {
                return ctx.reply(`📢 *View Channel Card:* ${cfg.channelCardEnabled ? 'ON' : 'OFF'}\nChannel: *${cfg.newsletterName}* (\`${cfg.newsletterJid}\`)`);
            }
            configStore.updateConfig({ channelCardEnabled: sub === 'on', manualChannelCard: sub === 'on' });
            await ctx.reply(`✅ View Channel Forward Card ab *${sub.toUpperCase()}* hai.`);
        }
    },
    {
        name: 'chreactall',
        aliases: ['reactallch', 'allreact'],
        category: 'channel',
        desc: 'Channel ke recent 5 posts par all servers se react karein (.chreactall <link> 🔥)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '🔥', { skipLoosePostId: true });
            const lookup = parsed.code ? `https://whatsapp.com/channel/${parsed.code}` : (parsed.jid || ctx.args[0] || '');
            const info = await resolveChannelTarget(ctx.sock, lookup, ctx.msg).catch(() => null);
            const jid = info?.jid || parsed.jid;
            const code = info?.inviteCode || parsed.code;
            const chName = info?.name || parsed.name;
            if (!jid) return ctx.reply(`Usage: *${ctx.prefix}chreactall <channel-link | @newsletter JID> [emoji]*`);

            const emojiTokens = String(parsed.extraText || '🔥').split(/[\s,]+/).filter(Boolean);
            const emojiPool = emojiTokens.length ? emojiTokens : ['🔥'];
            const primaryEmoji = emojiPool[0];
            ctx.react('⏳');

            let posts = [];
            try {
                if (typeof ctx.sock.newsletterFetchMessages === 'function') {
                    const fetched = await withTimeout(ctx.sock.newsletterFetchMessages(jid, 10), 8000, 'Fetch posts');
                    posts = clusterMesh.parseMiniFetchedMessages(fetched).map((m) => m.serverId).filter(Boolean);
                }
            } catch (_) {}

            if (!posts.length && (parsed.postId || info?.postId)) {
                posts = [String(parsed.postId || info?.postId)];
            }
            if (!posts.length) {
                return ctx.reply(`❌ Channel ke recent posts fetch nahi ho sake. Post link ke sath *${ctx.prefix}chreact* use karein.`);
            }

            let okCount = 0;
            for (const sid of posts.slice(0, 5)) {
                broadcastToMiniCluster('chreact', {
                    jid,
                    code: code || null,
                    serverId: sid,
                    emojiPool,
                    customEmojis: emojiPool,
                    hasCustomEmoji: true,
                    emoji: primaryEmoji,
                    channelName: chName
                }).catch(() => {});
                await withTimeout(ctx.sock.newsletterReactMessage(jid, sid, primaryEmoji), 4500, 'React all').catch(() => {});
                okCount++;
                await sleep(900);
            }
            ctx.react('✅');
            await ctx.reply(`✅ *${okCount} Channel Posts* par ${emojiPool.join(' ')} reaction sent across all ${getMeshCount()} servers!`);
        }
    },
    {
        name: 'chunreact',
        aliases: ['unreactch', 'rmreact'],
        category: 'channel',
        desc: 'Channel post se apna emoji reaction hatayein (.chunreact <post-link>)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '');
            const lookup = parsed.code
                ? `https://whatsapp.com/channel/${parsed.code}${parsed.postId ? '/' + parsed.postId : ''}`
                : (parsed.jid || ctx.args[0] || '');
            const info = await resolveChannelTarget(ctx.sock, lookup, ctx.msg).catch(() => null);
            const jid = info?.jid || parsed.jid;
            const code = info?.inviteCode || parsed.code;
            const serverId = parsed.postId || info?.postId;
            if ((!jid && !code) || !serverId) {
                return ctx.reply(`Usage: *${ctx.prefix}chunreact <channel-post-link>* ya channel post par reply karein.`);
            }
            ctx.react('⏳');
            broadcastToMiniCluster('chreact', {
                jid,
                code: code || null,
                serverId: String(serverId),
                emojiPool: [''],
                customEmojis: [''],
                hasCustomEmoji: true,
                emoji: ''
            }).catch(() => {});
            if (jid && /^\d+@newsletter$/.test(jid)) {
                await withTimeout(ctx.sock.newsletterReactMessage(jid, String(serverId), ''), 5000, 'Channel unreact').catch(() => {});
            }
            ctx.react('✅');
            await ctx.reply(`✅ *Reaction Removed!* Channel Post #${serverId}`);
        }
    },
    {
        name: 'pollvote',
        aliases: ['votepoll'],
        category: 'channel',
        desc: 'Quoted ya linked Channel/Group Poll par vote karein (.pollvote 1)',
        ownerOnly: true,
        handler: async (ctx) => handleMiniChvote(ctx, null)
    },
    {
        name: 'pollrand',
        aliases: ['randomvote', 'randvote'],
        category: 'channel',
        desc: 'Quoted Channel Poll par random option par vote karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const qPoll = ctx.quotedMsg ? extractPollOptsFromObj(ctx.quotedMsg) : null;
            const totalOpts = qPoll?.options?.length || 2;
            const pickIdx = Math.floor(Math.random() * totalOpts) + 1;
            return handleMiniChvote(ctx, String(pickIdx));
        }
    },
    {
        name: 'pollunvote',
        aliases: ['unvote', 'rmvote'],
        category: 'channel',
        desc: 'Quoted Channel Poll se apna vote hatayein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            const unwrapped = unwrapMessage(ctx.msg?.message);
            const mCtx = getContextInfo(unwrapped);
            const fnmi = mCtx?.forwardedNewsletterMessageInfo || getContextInfo(unwrapMessage(ctx.quotedMsg))?.forwardedNewsletterMessageInfo;
            const parsed = parseMiniChannelInput(ctx.args, ctx.msg, '');
            const jid = fnmi?.newsletterJid || parsed.jid;
            const serverId = fnmi?.serverMessageId || fnmi?.newsletterServerMessageId || parsed.postId;

            if (!jid || !serverId || !/^\d+@newsletter$/.test(jid)) {
                return ctx.reply(`ℹ️ Kisi forwarded *Channel Poll* par reply karke *${ctx.prefix}pollunvote* likhein.`);
            }
            if (typeof ctx.sock.query === 'function') {
                const msgId = typeof ctx.sock.generateMessageTag === 'function' ? ctx.sock.generateMessageTag() : `${Date.now()}`;
                await withTimeout(ctx.sock.query({
                    tag: 'message',
                    attrs: { to: jid, id: msgId, type: 'poll', server_id: String(serverId) },
                    content: [
                        { tag: 'meta', attrs: { polltype: 'vote' } },
                        { tag: 'votes', attrs: {}, content: [] }
                    ]
                }), 5000, 'Channel poll unvote').catch(() => {});
            }
            await ctx.reply(`✅ *Channel Poll Unvoted!* (Post #${serverId})`);
        }
    },
    {
        name: 'pollvinfo',
        aliases: ['pollinfo', 'pinfo'],
        category: 'channel',
        desc: 'Quoted Channel ya Chat Poll ki options aur details dekhein',
        handler: async (ctx) => {
            const qPoll = ctx.quotedMsg ? extractPollOptsFromObj(ctx.quotedMsg) : null;
            if (!qPoll) {
                return ctx.reply(`❌ Kisi *Poll* par reply karke *${ctx.prefix}pollvinfo* likhein!`);
            }
            const unwrapped = unwrapMessage(ctx.msg?.message);
            const mCtx = getContextInfo(unwrapped);
            const fnmi = mCtx?.forwardedNewsletterMessageInfo || getContextInfo(unwrapMessage(ctx.quotedMsg))?.forwardedNewsletterMessageInfo;
            const optsText = qPoll.options.map((opt, idx) => `┃  ${idx + 1}. *${opt}*`).join('\n');
            await ctx.reply(
                `╭━━━〔 📊 *POLL INFORMATION* 〕━━━┈⊷\n` +
                `┃ ❓ *Question:* ${qPoll.name}\n` +
                `┃ 📺 *Type:* ${fnmi?.newsletterJid ? '📢 Channel Poll' : '💬 Chat Poll'}\n` +
                `┃ 🔢 *Options:* ${qPoll.options.length}\n` +
                `${optsText}\n` +
                (fnmi?.newsletterJid ? `┃ 🆔 *Channel:* \`${fnmi.newsletterJid}\`\n` : '') +
                (fnmi?.serverMessageId ? `┃ 📌 *Post:* #${fnmi.serverMessageId}\n` : '') +
                `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷`
            );
        }
    },
    {
        name: 'pollvfix',
        aliases: ['fixpoll', 'pollreset'],
        category: 'channel',
        desc: 'Poll aur channel resolver cache refresh karein',
        handler: async (ctx) => {
            const cleared = typeof clusterMesh.clearChannelResolveCache === 'function' ? clusterMesh.clearChannelResolveCache() : 0;
            globalThis.miniPollVotingCancelled = false;
            return ctx.reply(`🔧 *Poll cache & state refreshed!* (Cleared cached channel entries: ${cleared})`);
        }
    },
    {
        name: 'pollvstop',
        aliases: ['stoppoll', 'pollstop'],
        category: 'channel',
        desc: 'Active poll voting process ko stop karein',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!hasMasterChannelAccess(ctx)) return denyChannelOwner(ctx);
            globalThis.miniPollVotingCancelled = true;
            return ctx.reply('🛑 *Poll voting process stopped!*');
        }
    }
];

const commands = [...commandsHead, ...channelCommandsTail];

module.exports = commands;
