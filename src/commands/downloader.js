'use strict';

/**
 * SIGMA MD :: Multi-Platform Downloader & Media Saver Commands (20 commands)
 * Uses pure JS + streaming URL payloads to stay well within Heroku 512MB RAM.
 */

const configStore = require('../configStore');
const tenantManager = require('../tenantManager');
const viewOnceEngine = require('../viewOnceEngine');
const { httpClient, withTtlCache, extractMedia, getContextInfo, isSafePublicHttpUrl, formatBytes, sleep } = require('../mediaHelper');
const { resolveYoutubeStream, fetchMediaBufferSafe, fetchYoutubeBufferWithFallback } = require('../ytEngine');

let _yts = null;
const getYts = () => (_yts || (_yts = require('yt-search')));

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function resolveYoutubeMedia(queryOrUrl, type = 'audio', opts = {}) {
    return resolveYoutubeStream(queryOrUrl, type, '360', opts);
}

async function fetchTikWM(url) {
    return await withTtlCache(`tt:${url}`, 300000, async () => {
        const res = await httpClient.get(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
            timeout: 9000,
            headers: { 'User-Agent': UA }
        });
        if (res.data?.code === 0 && res.data?.data) {
            const d = res.data.data;
            let videoUrl = d.play || d.hdplay || d.wmplay || null;
            if (videoUrl && videoUrl.startsWith('/')) videoUrl = `https://www.tikwm.com${videoUrl}`;
            return {
                videoUrl,
                images: Array.isArray(d.images) ? d.images : null,
                audioUrl: d.music || d.music_info?.play || null,
                title: d.title || 'TikTok Video',
                author: d.author?.nickname || 'TikTok'
            };
        }
        throw new Error('TikTok media extract nahi ho saki.');
    });
}

async function fetchSocialMedia(url) {
    const servers = [
        'https://all-media-downloader-api.onrender.com',
        'https://all-media-downloader-api-0rts.onrender.com'
    ];
    try {
        return await Promise.any(servers.map(async (base) => {
            const res = await httpClient.get(`${base}/api/download?url=${encodeURIComponent(url)}&api_key=m41nul`, { timeout: 12000 });
            if (res.data?.success && (res.data.video_url || res.data.hd || res.data.sd)) {
                return {
                    url: res.data.hd || res.data.video_url || res.data.sd,
                    title: res.data.title || 'Media Download'
                };
            }
            throw new Error('No media');
        }));
    } catch (_) {
        throw new Error('Social downloader API se media nahi mili.');
    }
}

async function runPlay(ctx) {
    if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}play <song name or YouTube link>*`);
    ctx.react('🎵');
    const initial = await resolveYoutubeMedia(ctx.fullArgs, 'audio');
    if (initial.thumb) {
        ctx.sock.sendMessage(ctx.from, { image: { url: initial.thumb }, caption: `🎵 *${initial.title}*\n⏳ ${initial.duration || 'Audio'}\n📥 Sending Audio...` }, ctx.quoteOpt).catch(() => {});
    }
    const { buffer: audioBuf, resolved } = await fetchYoutubeBufferWithFallback(initial, ctx.fullArgs, 'audio', '360', 25 * 1024 * 1024);
    const r = resolved || initial;
    const cleanBase = String(r.title || 'audio').replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'audio';
    if (audioBuf) {
        const isFtyp = audioBuf.length > 12 &&
            (audioBuf.slice(4, 8).toString('ascii') === 'ftyp' || audioBuf.slice(0, 3).toString('hex') === '000000');
        await ctx.sock.sendMessage(ctx.from, {
            audio: audioBuf,
            mimetype: isFtyp ? 'audio/mp4' : 'audio/mpeg',
            fileName: `${cleanBase}.${isFtyp ? 'm4a' : 'mp3'}`
        }, ctx.quoteOpt);
    } else if (!/innertube/i.test(r.source || '') && r.url) {
        await ctx.sock.sendMessage(ctx.from, { audio: { url: r.url }, mimetype: 'audio/mpeg', fileName: `${cleanBase}.mp3` }, ctx.quoteOpt);
    } else {
        throw new Error('Audio download buffer fetch failed.');
    }
    ctx.react('✅');
}

async function runVideo(ctx) {
    if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}video <video name or YouTube link>*`);
    ctx.react('🎬');
    const initial = await resolveYoutubeMedia(ctx.fullArgs, 'video');
    const caption = `🎬 *${initial.title}*\n⏳ ${initial.duration || 'HD'}\n⚡ _${configStore.getConfig().botName || 'SIGMA MD'}_`;
    const { buffer: videoBuf, resolved } = await fetchYoutubeBufferWithFallback(initial, ctx.fullArgs, 'video', '360', 32 * 1024 * 1024);
    const r = resolved || initial;
    if (videoBuf) {
        await ctx.sock.sendMessage(ctx.from, {
            video: videoBuf,
            mimetype: 'video/mp4',
            caption
        }, ctx.quoteOpt);
    } else if (!/innertube/i.test(r.source || '') && r.url) {
        try {
            await ctx.sock.sendMessage(ctx.from, {
                video: { url: r.url },
                mimetype: 'video/mp4',
                caption
            }, ctx.quoteOpt);
        } catch (err) {
            if (!r.fallbackUrl) throw err;
            await ctx.sock.sendMessage(ctx.from, {
                video: { url: r.fallbackUrl },
                mimetype: 'video/mp4',
                caption
            }, ctx.quoteOpt);
        }
    } else {
        throw new Error('Video download buffer fetch failed.');
    }
    ctx.react('✅');
}

async function runTiktok(ctx, audioOnly = false) {
    const url = ctx.args[0];
    if (!url || !/(tiktok\.com|douyin\.com)/i.test(url)) {
        return ctx.reply(`Usage: *${ctx.prefix}${audioOnly ? 'ttmp3' : 'tiktok'} <tiktok link>*`);
    }
    ctx.react('⏳');
    const data = await fetchTikWM(url);
    if (audioOnly && data.audioUrl) {
        await ctx.sock.sendMessage(ctx.from, { audio: { url: data.audioUrl }, mimetype: 'audio/mpeg' }, ctx.quoteOpt);
    } else if (data.images?.length) {
        for (const img of data.images.slice(0, 5)) {
            await ctx.sock.sendMessage(ctx.from, { image: { url: img }, caption: data.title }, ctx.quoteOpt);
            await sleep(700);
        }
    } else if (data.videoUrl) {
        await ctx.sock.sendMessage(ctx.from, {
            video: { url: data.videoUrl },
            mimetype: 'video/mp4',
            caption: `🎵 *TikTok:* ${data.title}\n👤 *Author:* ${data.author}`
        }, ctx.quoteOpt);
    }
    ctx.react('✅');
}

async function runFb(ctx) {
    const url = ctx.args[0];
    if (!url || !/(facebook\.com|fb\.watch|fb\.com)/i.test(url)) return ctx.reply(`Usage: *${ctx.prefix}fb <facebook video link>*`);
    ctx.react('⏳');
    const res = await fetchSocialMedia(url);
    await ctx.sock.sendMessage(ctx.from, { video: { url: res.url }, mimetype: 'video/mp4', caption: `📘 *Facebook Video:* ${res.title}` }, ctx.quoteOpt);
    ctx.react('✅');
}

async function runIg(ctx) {
    const url = ctx.args[0];
    if (!url || !/(instagram\.com|instagr\.am)/i.test(url)) return ctx.reply(`Usage: *${ctx.prefix}ig <instagram reel/post link>*`);
    ctx.react('⏳');
    try {
        const home = await httpClient.get('https://saveinsta.to/en/highlights', { headers: { 'User-Agent': UA }, timeout: 7000 });
        const expMatch = home.data.match(/k_exp\s*=\s*["']([^"']+)["']/);
        const tokenMatch = home.data.match(/k_token\s*=\s*["']([^"']+)["']/);
        if (expMatch && tokenMatch) {
            const params = new URLSearchParams({ k_exp: expMatch[1], k_token: tokenMatch[1], q: url, t: 'media', lang: 'en', v: 'v2' });
            const sr = await httpClient.post('https://saveinsta.to/api/ajaxSearch', params, {
                headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://saveinsta.to', Referer: 'https://saveinsta.to/en/highlights' },
                timeout: 8000
            });
            if (sr.data?.status === 'ok' && sr.data?.data) {
                const html = String(sr.data.data);
                const btnMatch = html.match(/class=["'][^"']*download-items__btn[^"']*["'][\s\S]*?<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
                    || html.match(/<a[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*title=["'][^"']*Download/i);
                const dl = btnMatch?.[1]?.replace(/&amp;/g, '&');
                if (dl) {
                    const isVid = /\.(mp4|mov|webm)/i.test(dl) || /video/i.test(btnMatch?.[2] || '');
                    await ctx.sock.sendMessage(ctx.from, isVid ? { video: { url: dl }, caption: '📸 *Instagram Video*' } : { image: { url: dl }, caption: '📸 *Instagram Photo*' }, ctx.quoteOpt);
                    return ctx.react('✅');
                }
            }
        }
    } catch (_) {}
    const fb = await fetchSocialMedia(url);
    await ctx.sock.sendMessage(ctx.from, { video: { url: fb.url }, caption: `📸 *Instagram:* ${fb.title}` }, ctx.quoteOpt);
    ctx.react('✅');
}

const commands = [
    {
        name: 'dl',
        aliases: ['download', 'down'],
        category: 'downloader',
        desc: 'Universal Auto-Downloader (YT, TT, IG, FB, CapCut, MF, Drive)',
        handler: async (ctx) => {
            const url = ctx.args[0];
            if (!url || !isSafePublicHttpUrl(url)) {
                return ctx.reply(`📥 *UNIVERSAL DOWNLOADER*\nUsage: *${ctx.prefix}dl <valid public link>*\nSupports: YouTube, TikTok, Instagram, Facebook, CapCut, MediaFire, Drive`);
            }
            const l = url.toLowerCase();
            if (l.includes('youtube.com') || l.includes('youtu.be')) return runVideo(ctx);
            if (l.includes('tiktok.com') || l.includes('douyin.com')) return runTiktok(ctx, false);
            if (l.includes('instagram.com') || l.includes('instagr.am')) return runIg(ctx);
            if (l.includes('facebook.com') || l.includes('fb.watch')) return runFb(ctx);
            if (l.includes('capcut.com')) return commands.find((c) => c.name === 'capcut').handler(ctx);
            if (l.includes('mediafire.com')) return commands.find((c) => c.name === 'mf').handler(ctx);
            if (l.includes('drive.google.com')) return commands.find((c) => c.name === 'gdrive').handler(ctx);
            return ctx.reply('❌ Link type pehchana nahi gaya. Specific command try karein: `.tiktok`, `.ig`, `.fb`, `.ytmp4`, `.apk`');
        }
    },
    { name: 'play', aliases: ['song', 'ytmp3', 'mp3', 'yta', 'audio', 'music', 'gaana', 'gana'], category: 'downloader', desc: 'YouTube se MP3 song/audio download karein', handler: runPlay },
    { name: 'video', aliases: ['ytmp4', 'yt', 'mp4', 'vid', 'ytv', 'ytdl', 'playvideo'], category: 'downloader', desc: 'YouTube se MP4 video download karein', handler: runVideo },
    {
        name: 'yts',
        aliases: ['ytsearch'],
        category: 'downloader',
        desc: 'YouTube par top 5 videos search karein',
        handler: async (ctx) => {
            if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}yts <search topic>*`);
            const vids = await withTtlCache(`yts5:${ctx.fullArgs.toLowerCase()}`, 300000, async () => {
                const res = await getYts()(ctx.fullArgs);
                return (res?.videos || []).slice(0, 5);
            });
            if (!vids.length) return ctx.reply('❌ Koi video nahi mili.');
            const lines = vids.map((v, i) => `${i + 1}. *${v.title}*\n   ⏱️ ${v.timestamp} | 👁️ ${v.views}\n   🔗 ${v.url}`);
            await ctx.reply(`🔎 *YOUTUBE SEARCH (${ctx.fullArgs}):*\n\n${lines.join('\n\n')}`);
        }
    },
    { name: 'tiktok', aliases: ['tt', 'ttdl', 'tik', 'tktok', 'tikdl', 'tiktokdl'], category: 'downloader', desc: 'TikTok video without watermark download karein', handler: (ctx) => runTiktok(ctx, false) },
    { name: 'ttmp3', aliases: ['ttaudio', 'tiktokaudio', 'tiktokmp3'], category: 'downloader', desc: 'TikTok video ki MP3 audio nikalein', handler: (ctx) => runTiktok(ctx, true) },
    { name: 'ig', aliases: ['instagram', 'insta', 'igdl', 'instadl', 'reel', 'reels'], category: 'downloader', desc: 'Instagram Reel / Video / Photo download karein', handler: runIg },
    { name: 'fb', aliases: ['facebook', 'fbdl', 'fbvid', 'fbvideo'], category: 'downloader', desc: 'Facebook Video / Reel HD download karein', handler: runFb },
    {
        name: 'capcut',
        aliases: ['cc'],
        category: 'downloader',
        desc: 'CapCut template video download karein',
        handler: async (ctx) => {
            const url = ctx.args[0];
            if (!url || !url.includes('capcut.com')) return ctx.reply(`Usage: *${ctx.prefix}capcut <capcut link>*`);
            ctx.react('⏳');
            let vid = null;
            let title = 'CapCut Template';
            const apis = [
                `https://api.ryzendesu.vip/api/downloader/capcut?url=${encodeURIComponent(url)}`,
                `https://backend1.tioo.eu.org/capcut?url=${encodeURIComponent(url)}`
            ];
            try {
                const winner = await Promise.any(apis.map(async (api) => {
                    const res = await httpClient.get(api, { timeout: 9000, headers: { 'User-Agent': UA } });
                    const d = res.data || {};
                    const cand = d.videoUrl || d.originalVideoUrl || d.video_url || d.result?.video || d.data?.url;
                    if (!cand) throw new Error('no video');
                    return { vid: cand, title: d.title || d.result?.title || title };
                }));
                vid = winner.vid;
                title = winner.title;
            } catch (_) {}
            if (!vid) throw new Error('CapCut video nahi mili.');
            await ctx.sock.sendMessage(ctx.from, { video: { url: vid }, caption: `🎬 *CapCut:* ${title}` }, ctx.quoteOpt);
            ctx.react('✅');
        }
    },
    {
        name: 'apk',
        aliases: ['apkdl', 'appdl', 'getapk'],
        category: 'downloader',
        desc: 'Android APK search karke direct bhejein',
        handler: async (ctx) => {
            if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}apk WhatsApp*`);
            ctx.react('⏳');
            const apkData = await withTtlCache(`apk:${ctx.fullArgs.toLowerCase()}`, 600000, async () => {
                // Tier 1: Aptoide official search JSON API (fast & reliable)
                try {
                    const r = await httpClient.get(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(ctx.fullArgs)}&limit=1`, { timeout: 9000, headers: { 'User-Agent': UA } });
                    const app = r.data?.datalist?.list?.[0];
                    if (app?.file?.path) {
                        return {
                            name: app.name || ctx.fullArgs,
                            package: app.package || 'android',
                            size: formatBytes(app.file.filesize || 0),
                            dllink: app.file.path
                        };
                    }
                } catch (_) {}

                // Tier 2: Race fallback APK APIs
                try {
                    return await Promise.any([
                        `https://api.princetechn.com/api/download/apkdl?apikey=prince&appName=${encodeURIComponent(ctx.fullArgs)}`,
                        `https://bk9.fun/download/apk?q=${encodeURIComponent(ctx.fullArgs)}`
                    ].map(async (ep) => {
                        const r = await httpClient.get(ep, { timeout: 8000 });
                        const d = r.data?.result || r.data?.BK9;
                        if (!d?.dllink) throw new Error('no apk');
                        return d;
                    }));
                } catch (_) {
                    return null;
                }
            });

            if (!apkData?.dllink) return ctx.reply(`❌ APK nahi mili: *${ctx.fullArgs}*`);
            await ctx.sock.sendMessage(ctx.from, {
                document: { url: apkData.dllink },
                mimetype: 'application/vnd.android.package-archive',
                fileName: `${String(apkData.name || ctx.fullArgs).replace(/[^a-zA-Z0-9_-]/g, '_')}.apk`,
                caption: `📱 *App:* ${apkData.name}\n📦 *Pkg:* ${apkData.package || 'android'}\n📏 *Size:* ${apkData.size || 'Unknown'}`
            }, ctx.quoteOpt);
            ctx.react('✅');
        }
    },
    {
        name: 'mf',
        aliases: ['mediafire', 'mfire', 'mfdl'],
        category: 'downloader',
        desc: 'MediaFire file link se direct file bhejein',
        handler: async (ctx) => {
            const url = ctx.args[0];
            if (!url || !isSafePublicHttpUrl(url) || !url.includes('mediafire.com')) return ctx.reply(`Usage: *${ctx.prefix}mf <mediafire link>*`);
            ctx.react('⏳');
            const res = await httpClient.get(url, { timeout: 10000, headers: { 'User-Agent': UA } });
            const html = String(res.data || '');
            const dlMatch = html.match(/id=["']downloadButton["'][^>]*href=["']([^"']+)["']/i)
                || html.match(/href=["']([^"']+)["'][^>]*id=["']downloadButton["']/i);
            const dl = dlMatch?.[1];
            const nameMatch = html.match(/class=["'][^"']*promo_ss_file_name[^"']*["'][^>]*>([^<]+)</i)
                || html.match(/class=["'][^"']*dl-btn-label[^"']*["'][^>]*title=["']([^"']+)["']/i);
            const sizeMatch = html.match(/class=["'][^"']*promo_ss_file_size[^"']*["'][^>]*>([^<]+)</i);
            const name = nameMatch?.[1]?.trim() || 'mediafire_file';
            const size = sizeMatch?.[1]?.trim() || 'Unknown';
            if (!dl) throw new Error('Direct download link nahi mila.');
            await ctx.sock.sendMessage(ctx.from, { document: { url: dl }, mimetype: 'application/octet-stream', fileName: name, caption: `📁 *MediaFire:* ${name} (${size})` }, ctx.quoteOpt);
            ctx.react('✅');
        }
    },
    {
        name: 'gdrive',
        aliases: ['drive', 'gd', 'gdrivedl'],
        category: 'downloader',
        desc: 'Public Google Drive link se file download karein',
        handler: async (ctx) => {
            const url = ctx.args[0] || '';
            const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]{20,})|id=([a-zA-Z0-9_-]{20,})/);
            const fileId = m?.[1] || m?.[2];
            if (!fileId) return ctx.reply(`Usage: *${ctx.prefix}gdrive <google drive file link>*`);
            ctx.react('⏳');
            const dl = `https://docs.google.com/uc?export=download&id=${fileId}`;
            let fileName = `gdrive_${fileId}`;
            let size = 'Unknown';
            try {
                const head = await httpClient.head(dl, { timeout: 6000, maxRedirects: 5, headers: { 'User-Agent': UA } });
                const disp = head.headers['content-disposition'] || '';
                const fm = disp.match(/filename="?([^"]+)"?/i);
                if (fm) fileName = fm[1];
                if (head.headers['content-length']) size = formatBytes(head.headers['content-length']);
            } catch (_) {}
            await ctx.sock.sendMessage(ctx.from, { document: { url: dl }, mimetype: 'application/octet-stream', fileName, caption: `☁️ *GDrive File:* ${fileName}\n📏 *Size:* ${size}` }, ctx.quoteOpt);
            ctx.react('✅');
        }
    },
    {
        name: 'pin',
        aliases: ['pinterest', 'pindl', 'pinterestdl'],
        category: 'downloader',
        desc: 'Pinterest images search & download (.pin cat | 2)',
        handler: async (ctx) => {
            if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}pin cute cat | 2*`);
            const [q, cnt] = ctx.fullArgs.split('|').map((s) => s.trim());
            const amount = Math.min(5, Math.max(1, parseInt(cnt, 10) || 1));
            const items = await withTtlCache(`pin:${q.toLowerCase()}`, 300000, async () => {
                const res = await httpClient.get(`https://apis.davidcyril.name.ng/search/pinterest?text=${encodeURIComponent(q)}&apikey=`, { timeout: 10000 });
                return res.data?.result || [];
            });
            if (!items.length) return ctx.reply('❌ Pinterest par koi image nahi mili.');
            for (const item of items.slice(0, amount)) {
                await ctx.sock.sendMessage(ctx.from, { image: { url: item.image }, caption: `📌 *${q}*` }, ctx.quoteOpt);
                if (amount > 1) await sleep(350);
            }
        }
    },
    {
        name: 'wallpaper',
        aliases: ['wp'],
        category: 'downloader',
        desc: 'HD wallpapers search & send karein',
        handler: async (ctx) => {
            if (!ctx.fullArgs) return ctx.reply(`Usage: *${ctx.prefix}wallpaper dark anime*`);
            ctx.fullArgs = `${ctx.fullArgs} wallpaper | 1`;
            return commands.find((c) => c.name === 'pin').handler(ctx);
        }
    },
    {
        name: 'gitclone',
        aliases: ['gitzip'],
        category: 'downloader',
        desc: 'GitHub repository ZIP download karein',
        handler: async (ctx) => {
            const m = (ctx.args[0] || '').match(/github\.com\/([^/\s]+)\/([^/\s#.]+)/i);
            if (!m) return ctx.reply(`Usage: *${ctx.prefix}gitclone https://github.com/user/repo*`);
            const [, user, repo] = m;
            const zipUrl = `https://api.github.com/repos/${user}/${repo}/zipball`;
            await ctx.sock.sendMessage(ctx.from, { document: { url: zipUrl }, mimetype: 'application/zip', fileName: `${repo}.zip`, caption: `🐙 *GitHub Repo:* ${user}/${repo}` }, ctx.quoteOpt);
        }
    },
    {
        name: 'npm',
        aliases: ['npmjs'],
        category: 'downloader',
        desc: 'NPM package info aur tarball link dekhein',
        handler: async (ctx) => {
            const pkg = ctx.args[0];
            if (!pkg) return ctx.reply(`Usage: *${ctx.prefix}npm axios*`);
            const data = await withTtlCache(`npm:${pkg.toLowerCase()}`, 300000, async () => {
                const res = await httpClient.get(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`, { timeout: 8000 });
                return res.data;
            });
            const latest = data['dist-tags']?.latest;
            const info = data.versions?.[latest] || {};
            await ctx.reply(
                `📦 *NPM PACKAGE: ${data.name}*\n` +
                `🏷️ *Latest:* ${latest}\n` +
                `📄 *Desc:* ${data.description || 'N/A'}\n` +
                `⚖️ *License:* ${data.license || 'N/A'}\n` +
                `🔗 *Tarball:* ${info.dist?.tarball || 'N/A'}`
            );
        }
    },
    {
        name: 'vv',
        aliases: ['antivo', 'viewonce', 'vo', 'retrieve', 'vv1'],
        category: 'downloader',
        desc: 'Quoted View-Once image/video/audio recover karein',
        handler: async (ctx) => {
            const mCtx = getContextInfo(ctx.content);
            const stanzaId = mCtx?.stanzaId || '';
            if (!ctx.quotedMsg && !stanzaId) {
                return ctx.reply('❌ Kisi View-Once photo/video/voice par reply karke `.vv` bhejein.');
            }
            ctx.react('🔓');
            const media = await viewOnceEngine.resolveQuotedViewOnce(ctx.sock, {
                quotedMsg: ctx.quotedMsg,
                stanzaId,
                from: ctx.from,
                participant: mCtx?.participant
            });
            if (!media || !media.buffer) {
                return ctx.reply('❌ View-Once media extract nahi ho saki (shayed client ne media key expire kar di hai).\n\n💡 *Tip:* `.autovv on` rakhein taake har incoming View-Once aate hi "You" chat mein save ho jaye.');
            }
            const caption = `🔓 *Recovered View-Once (${media.mediaType.toUpperCase()})*${media.caption ? `\n📝 ${media.caption}` : ''}`;
            const payload = media.mediaType === 'image'
                ? { image: media.buffer, caption }
                : media.mediaType === 'video'
                    ? { video: media.buffer, caption }
                    : media.mediaType === 'audio'
                        ? { audio: media.buffer, mimetype: media.mimetype || 'audio/mp4', ptt: Boolean(media.ptt) }
                        : { document: media.buffer, mimetype: media.mimetype || 'application/octet-stream', fileName: media.fileName || `viewonce_${Date.now()}.bin`, caption };
            await ctx.sock.sendMessage(ctx.from, payload, ctx.quoteOpt);
            ctx.react('✅');
        }
    },
    {
        name: 'autovv',
        aliases: ['autoviewonce'],
        category: 'downloader',
        desc: 'Auto View-Once forwarding to Self-Chat on/off (Owner)',
        ownerOnly: true,
        handler: async (ctx) => {
            if (!ctx.isOwner) return ctx.reply('🔒 Sirf Bot Owner `.autovv` change kar sakta hai.');
            const sub = (ctx.args[0] || '').toLowerCase();
            const current = (ctx.tenantConfig || configStore.getConfig()).autovv !== false;
            if (!['on', 'off'].includes(sub)) {
                return ctx.reply(`🔓 *Auto-VV Status:* ${current ? '✅ ON' : '❌ OFF'}\n\nUse: \`${ctx.prefix}autovv on\` ya \`${ctx.prefix}autovv off\``);
            }
            const enabled = sub === 'on';
            if (ctx.sessionId) {
                tenantManager.setSessionToggle(ctx.sessionId, { autovv: enabled });
                ctx.tenantConfig = { ...(ctx.tenantConfig || {}), autovv: enabled };
            } else {
                configStore.updateConfig({ autovv: enabled });
            }
            await ctx.reply(`✅ Auto View-Once ab *${sub.toUpperCase()}* hai (Self-Chat par aayega).`);
        }
    },
    {
        name: 'save',
        aliases: ['savestatus', 'steal', 'saveme', 'statussave', 'downloadstatus', 'ssave'],
        category: 'downloader',
        desc: 'Quoted WhatsApp Status/Media ko bot se forward/save karein',
        handler: async (ctx) => {
            if (!ctx.quotedMsg) return ctx.reply('❌ Kisi Status ya media par reply karke `.save` bhejein.');
            const media = await extractMedia(ctx.quotedMsg);
            if (!media) return ctx.reply('❌ Media nahi mili.');
            const payload = media.mediaType === 'image'
                ? { image: media.buffer, caption: media.caption || '💾 Saved Media' }
                : media.mediaType === 'video'
                    ? { video: media.buffer, caption: media.caption || '💾 Saved Video' }
                    : media.mediaType === 'audio'
                        ? { audio: media.buffer, mimetype: media.mimetype || 'audio/mp4' }
                        : { document: media.buffer, mimetype: media.mimetype || 'application/octet-stream', fileName: media.fileName };
            await ctx.sock.sendMessage(ctx.from, payload, ctx.quoteOpt);
        }
    },
    {
        name: 'getfile',
        aliases: ['fetchfile'],
        category: 'downloader',
        desc: 'Kisi public direct URL se file download karke bhejein',
        handler: async (ctx) => {
            const safeUrl = isSafePublicHttpUrl(ctx.args[0]);
            if (!safeUrl) return ctx.reply(`Usage: *${ctx.prefix}getfile https://example.com/file.pdf*`);
            const head = await httpClient.head(safeUrl, { timeout: 7000, maxRedirects: 5 }).catch(() => null);
            const len = Number(head?.headers?.['content-length'] || 0);
            if (len > 45 * 1024 * 1024) return ctx.reply('❌ File 45 MB se bari hai (WhatsApp/RAM limit).');
            const ct = String(head?.headers?.['content-type'] || 'application/octet-stream').split(';')[0];
            if (ct.startsWith('image/')) return ctx.sock.sendMessage(ctx.from, { image: { url: safeUrl } }, ctx.quoteOpt);
            if (ct.startsWith('video/')) return ctx.sock.sendMessage(ctx.from, { video: { url: safeUrl } }, ctx.quoteOpt);
            const name = decodeURIComponent(safeUrl.split('/').pop().split('?')[0] || 'downloaded_file');
            await ctx.sock.sendMessage(ctx.from, { document: { url: safeUrl }, mimetype: ct, fileName: name }, ctx.quoteOpt);
        }
    }
];

module.exports = commands;
