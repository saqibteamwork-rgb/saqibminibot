'use strict';

/**
 * Shared YouTube Downloader Engine for SIGMA Mini Bot
 * Tier 1: Direct YouTube Innertube API (ANDROID -> IOS -> ANDROID_VR)
 * Tier 2: backend1.tioo.eu.org (ab-downloader)
 * Tier 3: yt-dl-api.faizankhichi.me
 * Tier 4: ytdl-lite
 * Tier 5: savetube.vip (AES-128-CBC)
 * Tier 6: savenow.to polling
 */

const crypto = require('crypto');
const https = require('https');
const { httpClient, withTtlCache, sleep } = require('./mediaHelper');

let _yts = null;
let _ytdl = null;
const getYts = () => (_yts || (_yts = require('yt-search')));
const getYtdl = () => (_ytdl || (_ytdl = require('ytdl-lite')));

const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const tlsAgent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
const ytStreamCache = new Map();

function getYtStreamCached(key) {
    const item = ytStreamCache.get(key);
    if (!item) return null;
    if (Date.now() > item.exp) {
        ytStreamCache.delete(key);
        return null;
    }
    return item.val;
}

function setYtStreamCached(key, val, ttlMs = 600000) {
    if (ytStreamCache.size >= 100) {
        const firstKey = ytStreamCache.keys().next().value;
        if (firstKey) ytStreamCache.delete(firstKey);
    }
    ytStreamCache.set(key, { val, exp: Date.now() + ttlMs });
}

function deleteYtStreamCached(type, targetUrl) {
    if (!targetUrl) return;
    ytStreamCache.delete(`yt:${type}:${targetUrl}`);
}

const INNERTUBE_CLIENTS = [
    {
        id: 'android',
        ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
        clientNameHeader: '3',
        clientVersionHeader: '20.10.38',
        client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            androidSdkVersion: 34,
            osName: 'Android',
            osVersion: '14',
            hl: 'en',
            gl: 'US'
        }
    },
    {
        id: 'ios',
        ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)',
        clientNameHeader: '5',
        clientVersionHeader: '20.10.4',
        client: {
            clientName: 'IOS',
            clientVersion: '20.10.4',
            deviceMake: 'Apple',
            deviceModel: 'iPhone16,2',
            osName: 'iPhone',
            osVersion: '18.3.2.22D82',
            hl: 'en',
            gl: 'US'
        }
    },
    {
        id: 'android_vr',
        ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
        clientNameHeader: '28',
        clientVersionHeader: '1.60.19',
        client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.60.19',
            androidSdkVersion: 32,
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            osName: 'Android',
            osVersion: '12L',
            hl: 'en',
            gl: 'US'
        }
    }
];

function extractYtId(url) {
    const str = String(url || '').trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const patterns = [
        /youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/v\/([a-zA-Z0-9_-]{11})/,
        /youtu\.be\/([a-zA-Z0-9_-]{11})/
    ];
    for (const p of patterns) {
        const m = str.match(p);
        if (m) return m[1];
    }
    return null;
}

function toCanonicalYtUrl(url) {
    const id = extractYtId(url);
    return id ? `https://www.youtube.com/watch?v=${id}` : String(url || '').trim();
}

function formatDurationSeconds(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n) || n <= 0) return '';
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
}

function pickInnertubeFormat(streamingData, isAudio, quality = '360') {
    const muxed = (streamingData?.formats || []).filter((f) => f && f.url);
    const adaptive = (streamingData?.adaptiveFormats || []).filter((f) => f && f.url);

    if (isAudio) {
        const audioStreams = adaptive.filter((f) => /^audio\//i.test(f.mimeType || ''));
        const mp4Audio = audioStreams
            .filter((f) => /audio\/mp4/i.test(f.mimeType || ''))
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const otherAudio = audioStreams
            .filter((f) => !/audio\/mp4/i.test(f.mimeType || ''))
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const ordered = [...mp4Audio, ...otherAudio, ...muxed];
        if (!ordered.length) return null;
        return { primary: ordered[0], fallback: ordered[1] || null };
    }

    const muxedMp4 = muxed.filter((f) => /video\/mp4/i.test(f.mimeType || ''));
    const targetH = parseInt(quality, 10) || 360;
    const sorted = (muxedMp4.length ? muxedMp4 : muxed).sort((a, b) => {
        const da = Math.abs((a.height || 360) - targetH);
        const db = Math.abs((b.height || 360) - targetH);
        return da - db;
    });
    if (!sorted.length) return null;
    return { primary: sorted[0], fallback: sorted[1] || null };
}

async function probeStreamUrl(url, headers = null) {
    if (!url) return false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const res = await httpClient.get(url, {
            responseType: 'stream',
            signal: ctrl.signal,
            timeout: 8000,
            headers: {
                'User-Agent': DEFAULT_UA,
                Accept: '*/*',
                ...(headers && typeof headers === 'object' ? headers : {})
            }
        });
        if (res.status !== 200 && res.status !== 206) {
            try { res.data?.destroy?.(); } catch (_) {}
            return false;
        }
        const ct = String(res.headers?.['content-type'] || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json')) {
            try { res.data?.destroy?.(); } catch (_) {}
            return false;
        }
        const sample = await new Promise((resolve) => {
            let buf = Buffer.alloc(0);
            res.data.on('data', (chunk) => {
                buf = Buffer.concat([buf, chunk]);
                if (buf.length >= 128) {
                    try { res.data.destroy(); ctrl.abort(); } catch (_) {}
                    resolve(buf);
                }
            });
            res.data.on('end', () => resolve(buf));
            res.data.on('error', () => resolve(buf));
        });
        if (!sample || sample.length < 32) return false;
        const head = sample.slice(0, 64).toString('utf8').trimStart().toLowerCase();
        if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{')) {
            return false;
        }
        return true;
    } catch (_) {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

async function innertubeResolve(videoId, type = 'audio', quality = '360') {
    if (!videoId) return null;
    const isAudio = type === 'audio' || type === 'mp3';

    for (const c of INNERTUBE_CLIENTS) {
        try {
            const { data } = await httpClient.post(
                'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
                {
                    context: { client: c.client },
                    videoId,
                    contentCheckOk: true,
                    racyCheckOk: true
                },
                {
                    timeout: 12000,
                    headers: {
                        'User-Agent': c.ua,
                        'Content-Type': 'application/json',
                        'X-YouTube-Client-Name': c.clientNameHeader,
                        'X-YouTube-Client-Version': c.clientVersionHeader,
                        Origin: 'https://www.youtube.com'
                    }
                }
            );
            if (data?.playabilityStatus?.status !== 'OK' || !data?.streamingData) continue;

            const picked = pickInnertubeFormat(data.streamingData, isAudio, quality);
            if (!picked?.primary?.url) continue;

            const streamHeaders = { 'User-Agent': c.ua, Accept: '*/*' };
            let finalUrl = picked.primary.url;
            let altUrl = picked.fallback?.url || null;
            if (!(await probeStreamUrl(finalUrl, streamHeaders))) {
                if (altUrl && await probeStreamUrl(altUrl, streamHeaders)) {
                    finalUrl = altUrl;
                    altUrl = null;
                } else {
                    continue;
                }
            }

            const details = data.videoDetails || {};
            const thumbs = details.thumbnail?.thumbnails || [];
            return {
                source: `youtube-innertube-${c.id}`,
                title: details.title || '',
                author: details.author || '',
                duration: formatDurationSeconds(details.lengthSeconds),
                thumb: thumbs.length ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                url: finalUrl,
                fallbackUrl: altUrl,
                mimetype: picked.primary.mimeType || (isAudio ? 'audio/mp4' : 'video/mp4'),
                headers: streamHeaders
            };
        } catch (_) {}
    }
    return null;
}

async function tiooResolve(canonicalUrl, type = 'audio') {
    const isAudio = type === 'audio' || type === 'mp3';
    const { data } = await httpClient.get(
        `https://backend1.tioo.eu.org/api/downloader/youtube?url=${encodeURIComponent(canonicalUrl)}`,
        { timeout: 12000, headers: { 'User-Agent': DEFAULT_UA, Accept: 'application/json' } }
    );
    const dlUrl = isAudio ? (data?.mp3 || data?.audio) : (data?.mp4 || data?.video);
    if (!data?.status || !dlUrl) return null;
    return {
        source: 'ab-downloader',
        title: data.title || '',
        author: data.author || '',
        thumb: data.thumbnail || '',
        url: dlUrl,
        fallbackUrl: null
    };
}

async function faizankhichiResolve(canonicalUrl, type = 'audio', quality = '360') {
    const isAudio = type === 'audio' || type === 'mp3';
    const endpoint = isAudio
        ? `https://yt-dl-api.faizankhichi.me/?url=${encodeURIComponent(canonicalUrl)}&format=mp3`
        : `https://yt-dl-api.faizankhichi.me/?url=${encodeURIComponent(canonicalUrl)}&format=mp4&quality=${quality}`;
    const res = await httpClient.get(endpoint, {
        timeout: 18000,
        headers: { 'User-Agent': DEFAULT_UA, Accept: 'application/json' }
    });
    const d = res.data;
    if (!d?.success) throw new Error(d?.error || 'faizankhichi api failed');
    const dlUrl = d.downloadUrl || d.directUrl;
    if (!dlUrl) throw new Error('faizankhichi empty url');
    const cleanTitle = (d.title && String(d.title).trim().toLowerCase() !== 'unknown')
        ? String(d.title).trim()
        : '';
    return {
        source: 'faizankhichi',
        url: dlUrl,
        fallbackUrl: (d.directUrl && d.directUrl !== dlUrl) ? d.directUrl : null,
        title: cleanTitle,
        thumb: d.thumbnail || ''
    };
}

async function januxytResolve(canonicalUrl, type = 'audio') {
    const isAudio = type === 'audio' || type === 'mp3';
    const endpoints = isAudio ? ['ytaudio', 'ytmp3'] : ['ytvideo', 'ytmp4'];
    for (const ep of endpoints) {
        try {
            const { data } = await httpClient.get(
                `https://januxyt.vercel.app/api/${ep}?url=${encodeURIComponent(canonicalUrl)}`,
                { timeout: 18000, headers: { 'User-Agent': DEFAULT_UA, Accept: 'application/json' } }
            );
            const dlUrl = data?.download || data?.url;
            if (data?.ok && dlUrl && /^https?:\/\//i.test(dlUrl)) {
                const cleanTitle = (data.title && String(data.title).trim().toLowerCase() !== 'unknown')
                    ? String(data.title).trim()
                    : '';
                return {
                    source: `januxyt-${ep}`,
                    url: dlUrl,
                    fallbackUrl: null,
                    title: cleanTitle,
                    author: data.author || '',
                    duration: data.duration ? formatDurationSeconds(data.duration) : '',
                    thumb: data.thumbnail || ''
                };
            }
        } catch (_) {}
    }
    return null;
}

async function savetubeResolve(url, type = 'audio') {
    const id = extractYtId(url);
    if (!id) return null;
    const headers = {
        accept: '*/*',
        'content-type': 'application/json',
        origin: 'https://save-tube.com',
        referer: 'https://save-tube.com/',
        'user-agent': DEFAULT_UA
    };
    const { data: cdnRes } = await httpClient.get('https://media.savetube.vip/api/random-cdn', { headers, timeout: 7000 });
    const cdn = cdnRes?.cdn;
    if (!cdn) return null;
    const { data: infoRes } = await httpClient.post(`https://${cdn}/v2/info`, { url: `https://www.youtube.com/watch?v=${id}` }, { headers, timeout: 9000 });
    if (!infoRes?.data) return null;

    const raw = Buffer.from(infoRes.data, 'base64');
    const decipher = crypto.createDecipheriv('aes-128-cbc', Buffer.from('C5D58EF67A7584E4A29F6C35BBC4EB12', 'hex'), raw.subarray(0, 16));
    const decrypted = JSON.parse(Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString());

    const isAudio = type === 'audio' || type === 'mp3';
    const { data: dl } = await httpClient.post(`https://${cdn}/download`, {
        id,
        downloadType: isAudio ? 'audio' : 'video',
        quality: isAudio ? '128' : '360',
        key: decrypted.key
    }, { headers, timeout: 10000 });
    if (dl?.data?.downloadUrl) {
        return {
            source: 'savetube',
            url: dl.data.downloadUrl,
            title: decrypted.title || 'YouTube Media',
            thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
        };
    }
    return null;
}

async function savenowResolve(targetUrl, type = 'audio') {
    const fmt = (type === 'audio' || type === 'mp3') ? 'mp3' : '360';
    const { data: init } = await httpClient.get('https://p.savenow.to/ajax/download.php', {
        params: { copyright: 0, format: fmt, url: targetUrl, api: 'dfcb6d76f2f6a9894gjkege8a4ab232222' },
        httpsAgent: tlsAgent,
        timeout: 10000,
        headers: { 'User-Agent': DEFAULT_UA, Referer: 'https://savenow.to/' }
    });
    if (init?.progress_url) {
        for (let i = 0; i < 10; i++) {
            await sleep(1200);
            const { data: p } = await httpClient.get(init.progress_url, { httpsAgent: tlsAgent, timeout: 8000 });
            if (p?.download_url) return { source: 'savenow', title: init.info?.title || '', url: p.download_url };
            if (p?.success === -1) break;
        }
    }
    return null;
}

async function resolveYoutubeStream(queryOrUrl, type = 'audio', quality = '360', opts = {}) {
    let targetUrl = queryOrUrl;
    let meta = { title: 'YouTube Media', duration: '', author: '', thumb: '' };

    const directId = extractYtId(targetUrl);
    if (!directId) {
        const v = await withTtlCache(`yts1:${String(queryOrUrl || '').toLowerCase()}`, 300000, async () => {
            const search = await getYts()(queryOrUrl);
            if (!search?.videos?.length) throw new Error('Koi YouTube result nahi mila.');
            return search.videos[0];
        });
        targetUrl = v.url;
        meta = { title: v.title, duration: v.timestamp, author: v.author?.name || '', thumb: v.thumbnail };
    } else {
        targetUrl = `https://www.youtube.com/watch?v=${directId}`;
        const vMeta = await withTtlCache(`ytsid:${directId}`, 300000, async () => {
            return await getYts()({ videoId: directId }).catch(() => null);
        }).catch(() => null);
        if (vMeta?.title) {
            meta = {
                title: vMeta.title,
                duration: vMeta.timestamp || '',
                author: vMeta.author?.name || '',
                thumb: vMeta.thumbnail || ''
            };
        }
    }

    const vid = extractYtId(targetUrl);
    const cacheKey = `yt:${type}:${targetUrl}`;
    const bypassCache = Boolean(opts?.bypassCache || opts?.skipInnertube);
    if (!bypassCache) {
        const cached = getYtStreamCached(cacheKey);
        if (cached) return cached;
    } else {
        ytStreamCache.delete(cacheKey);
    }

    const excluded = new Set(
        (Array.isArray(opts?.excludeSources) ? opts.excludeSources : [])
            .map((s) => String(s || '').toLowerCase())
            .filter(Boolean)
    );
    const isExcluded = (name) => {
        for (const ex of excluded) {
            if (ex === name || ex.includes(name) || name.includes(ex)) return true;
        }
        return false;
    };

    const rawTiers = [];
    if (!opts?.skipInnertube) {
        rawTiers.push({ name: 'innertube', preProbed: true, fn: () => innertubeResolve(vid, type, quality) });
    }
    rawTiers.push(
        { name: 'ytdl-lite', preProbed: false, fn: async () => {
            const ytdl = getYtdl();
            const r = (type === 'audio' || type === 'mp3')
                ? await ytdl.ytmp3(targetUrl)
                : await ytdl.ytmp4(targetUrl, quality);
            return r?.url ? { source: 'ytdl-lite', title: r.title || '', url: r.url } : null;
        } },
        { name: 'januxyt', preProbed: false, fn: () => januxytResolve(targetUrl, type) },
        { name: 'faizankhichi', preProbed: false, fn: () => faizankhichiResolve(targetUrl, type, quality) },
        { name: 'ab-downloader', preProbed: false, fn: () => tiooResolve(targetUrl, type) },
        { name: 'savetube', preProbed: false, fn: () => savetubeResolve(targetUrl, type) },
        { name: 'savenow', preProbed: false, fn: () => savenowResolve(targetUrl, type) }
    );
    const tiers = rawTiers.filter((t) => !isExcluded(t.name));

    for (const t of tiers) {
        try {
            const r = await t.fn();
            if (r?.url) {
                if (!t.preProbed) {
                    const ok = await probeStreamUrl(r.url, r.headers);
                    if (!ok) {
                        if (r.fallbackUrl && await probeStreamUrl(r.fallbackUrl, r.headers)) {
                            r.url = r.fallbackUrl;
                            r.fallbackUrl = null;
                        } else {
                            continue;
                        }
                    }
                }
                const out = {
                    ...meta,
                    targetUrl,
                    title: r.title || meta.title,
                    author: r.author || meta.author,
                    duration: r.duration || meta.duration,
                    thumb: r.thumb || meta.thumb,
                    url: r.url,
                    fallbackUrl: r.fallbackUrl || null,
                    headers: r.headers || null,
                    mimetype: r.mimetype || null,
                    source: r.source || 'yt-engine'
                };
                setYtStreamCached(cacheKey, out, 600000);
                return out;
            }
        } catch (_) {}
    }

    throw new Error('YouTube download server abhi busy hai, thodi der baad try karein.');
}

function looksLikeHtmlOrJson(buf) {
    if (!buf || !buf.length) return false;
    const head = buf.slice(0, 128).toString('utf8').trimStart().toLowerCase();
    return head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{');
}

async function fetchGooglevideoChunked(url, maxBytes, headers, chunkBytes = 1572864) {
    if (!/googlevideo\.com/i.test(String(url || ''))) return null;
    try {
        const fetchSlice = (s, e) => httpClient.get(url, {
            responseType: 'arraybuffer',
            timeout: 18000,
            headers: { ...headers, Range: `bytes=${s}-${e}` }
        });
        const first = await fetchSlice(0, chunkBytes - 1);
        const ct = String(first.headers?.['content-type'] || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json')) return null;

        const firstBuf = Buffer.from(first.data);
        if (firstBuf.length <= 5000 || looksLikeHtmlOrJson(firstBuf)) return null;
        if (first.status === 200) return firstBuf.length <= maxBytes ? firstBuf : null;

        const match = String(first.headers?.['content-range'] || '').match(/bytes\s+(\d+)-(\d+)\/(\d+)/i);
        if (first.status !== 206 || !match) return null;

        const firstEnd = Number(match[2]);
        const totalSize = Number(match[3]);
        if (!Number.isFinite(totalSize) || totalSize <= 5000 || totalSize > maxBytes) return null;

        const outBuf = Buffer.allocUnsafe(totalSize);
        firstBuf.copy(outBuf, 0);
        const ranges = [];
        for (let s = firstEnd + 1; s < totalSize; s += chunkBytes) {
            ranges.push([s, Math.min(s + chunkBytes - 1, totalSize - 1)]);
        }
        for (let i = 0; i < ranges.length; i += 2) {
            const batch = ranges.slice(i, i + 2);
            await Promise.all(batch.map(async ([s, e]) => {
                const res = await fetchSlice(s, e);
                if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
                const b = Buffer.from(res.data);
                b.copy(outBuf, s, 0, Math.min(b.length, totalSize - s));
            }));
        }
        return outBuf;
    } catch (_) {
        return null;
    }
}

async function fetchMediaBufferSafe(url, maxBytes = 25 * 1024 * 1024, extraHeaders = null) {
    if (!url) return null;
    const headers = {
        'User-Agent': DEFAULT_UA,
        Accept: '*/*',
        ...(extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {})
    };
    if (/googlevideo\.com/i.test(String(url || ''))) {
        const chunked = await fetchGooglevideoChunked(url, maxBytes, headers);
        if (Buffer.isBuffer(chunked) && chunked.length > 5000 && !looksLikeHtmlOrJson(chunked)) {
            return chunked;
        }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 35000);
    try {
        const res = await httpClient.get(url, {
            responseType: 'arraybuffer',
            timeout: 35000,
            signal: ctrl.signal,
            maxContentLength: maxBytes,
            headers
        });
        const ct = String(res.headers?.['content-type'] || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json')) return null;
        const buf = Buffer.from(res.data);
        if (buf.length <= 5000 || looksLikeHtmlOrJson(buf)) return null;
        return buf;
    } catch (_) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchYoutubeBufferWithFallback(resolved, queryOrUrl, type = 'audio', quality = '360', maxBytes = 25 * 1024 * 1024) {
    let cur = resolved;
    let buf = await fetchMediaBufferSafe(cur?.url, maxBytes, cur?.headers);
    if (!buf && cur?.fallbackUrl) {
        buf = await fetchMediaBufferSafe(cur.fallbackUrl, maxBytes, cur.headers);
    }
    if (!buf && (queryOrUrl || cur?.targetUrl)) {
        deleteYtStreamCached(type, cur?.targetUrl || queryOrUrl);
        try {
            cur = await resolveYoutubeStream(cur?.targetUrl || queryOrUrl, type, quality, {
                skipInnertube: /innertube/i.test(cur?.source || ''),
                excludeSources: cur?.source ? [cur.source] : [],
                bypassCache: true
            });
            buf = await fetchMediaBufferSafe(cur?.url, maxBytes, cur?.headers);
            if (!buf && cur?.fallbackUrl) {
                buf = await fetchMediaBufferSafe(cur.fallbackUrl, maxBytes, cur.headers);
            }
        } catch (_) {}
    }
    return { buffer: buf || null, resolved: cur };
}

module.exports = {
    extractYtId,
    toCanonicalYtUrl,
    innertubeResolve,
    tiooResolve,
    faizankhichiResolve,
    januxytResolve,
    savetubeResolve,
    savenowResolve,
    resolveYoutubeStream,
    fetchMediaBufferSafe,
    fetchYoutubeBufferWithFallback
};
