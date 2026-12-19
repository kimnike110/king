var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// shared/http.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
var AL = "de-DE,de;q=0.9,en;q=0.8";
var DEADLINE_MS = 35e3;
var running = 0;
var idle = [];
var deadline = Infinity;
var activeControllers = /* @__PURE__ */ new Set();
var remainingBudget = () => Math.max(0, deadline - Date.now());
var isAbortError = (e) => !!e && (e.name === "AbortError" || /abort|timeout|deadline/i.test(String(e.message || "")));
function abortAll() {
  for (const c of activeControllers) {
    try {
      c.abort();
    } catch (e) {
    }
  }
  activeControllers.clear();
}
function send(url, opts = {}) {
  if (Date.now() > deadline) return Promise.reject(new Error(`deadline reached, skipped ${url}`));
  const timeoutMs = Math.min(opts.timeoutMs || 8e3, Math.max(1e3, remainingBudget()));
  const fetchOpts = Object.assign({}, opts);
  delete fetchOpts.timeoutMs;
  delete fetchOpts.retries;
  let ctrl = null;
  let timer = null;
  if (typeof AbortController === "function" && !fetchOpts.signal) {
    ctrl = new AbortController();
    fetchOpts.signal = ctrl.signal;
    activeControllers.add(ctrl);
    if (typeof setTimeout === "function") {
      timer = setTimeout(() => {
        try {
          ctrl.abort();
        } catch (e) {
        }
      }, timeoutMs);
    }
  }
  running++;
  const done = () => {
    if (timer && typeof clearTimeout === "function") clearTimeout(timer);
    if (ctrl) activeControllers.delete(ctrl);
    if (--running === 0) idle.splice(0).forEach((resolve) => resolve());
  };
  return fetch(url, fetchOpts).then(
    (res) => {
      done();
      return res;
    },
    (err) => {
      done();
      throw err;
    }
  );
}
function safeUrl(url) {
  return typeof url === "string" && /^https?:\/\/[^\s]+$/i.test(url) ? url : null;
}
function safeHeaders(headers) {
  if (!headers || typeof headers !== "object") return void 0;
  const out = {};
  for (const k of Object.keys(headers)) {
    const v = headers[k];
    if (/^[A-Za-z0-9-]+$/.test(k) && typeof v === "string" && v && !/[\r\n]/.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : void 0;
}
var SUBBED = [
  [/ger(man)?[\s._-]*sub|untertitel deutsch|\bdt\.?\s*ut\b/i, "Original, dt. UT"],
  [/eng(lish)?[\s._-]*sub|untertitel englisch|\bengl\.?\s*ut\b/i, "Original, engl. UT"]
];
var LANGS = [
  [/japanisch, dt\. ut/i, "Japanisch, dt. UT"],
  [/japanisch, engl\. ut/i, "Japanisch, engl. UT"]
].concat(SUBBED, [
  [/\bomu\b/i, "OmU"],
  [/\bov\b/i, "OV"],
  [/englisch|english|\ben\b/i, "Englisch"],
  [/franz|\bfr\b/i, "Franz\xF6sisch"],
  [/spanisch/i, "Spanisch"],
  [/japanisch/i, "Japanisch"],
  [/deutsch|\bde\b/i, "Deutsch"]
]);
var fileNames = {};
function qualityOf(s, url) {
  if (s.quality && s.quality !== "auto") return String(s.quality);
  const m = `${url} ${fileNames[url] || ""}`.match(/[^\d](\d{3,4})p/i);
  if (m) return `${m[1]}p`;
  if (/\.m3u8|\/hls|master/i.test(url)) return "HLS";
  if (/\.mp4/i.test(url)) return "MP4";
  return "auto";
}
function qualityRank(q) {
  if (!q) return 200;
  const s = String(q).toUpperCase();
  if (s.includes("4K") || s.includes("2160")) return 2160;
  const m = s.match(/(\d{3,4})P?/);
  if (m) return Number(m[1]);
  if (s === "HLS") return 800;
  if (s === "MP4") return 300;
  return 200;
}
var RELIABLE_HOSTS = ["voe", "goofy-banana", "allisonargueworker", "loritrainingstate", "vidmoly", "filemoon", "byse", "bysesukior", "moflix", "vidhide", "filelions", "supervideo", "superplayer", "dr0pstream", "streamwish", "lulustream", "vidoza", "mixdrop", "streamtape"];
var SLOW_HOSTS = ["vidara", "upload.vc", "myvidplay", "playmogo", "d000d", "dood", "ds2play", "ds2video"];
function hostRank(url, title) {
  const hay = `${url} ${title || ""}`.toLowerCase();
  const good = RELIABLE_HOSTS.findIndex((h) => hay.includes(h));
  if (good !== -1) return good;
  const slow = SLOW_HOSTS.findIndex((h) => hay.includes(h));
  if (slow !== -1) return 90 + slow;
  return 50;
}
function decorate(s) {
  const url = safeUrl(s && s.url);
  if (!url) return null;
  const fname = fileNames[url] || "";
  const hit = LANGS.find(([re]) => re.test(s.title || ""));
  let lang = hit ? hit[1] : "Deutsch", title = s.title;
  const sub = SUBBED.find(([re]) => re.test(fname));
  if (sub && !/UT|OmU/.test(lang)) {
    lang = sub[1];
    title = hit ? title.replace(hit[0], lang) : [title, lang].filter(Boolean).join(" \xB7 ");
  } else if (fname && lang === "Deutsch" && /\b(english|eng)\b/i.test(fname) && !/\b(german|deutsch|ger)\b/i.test(fname)) {
    lang = "Englisch";
    title = hit ? title.replace(hit[0], lang) : [title, lang].filter(Boolean).join(" \xB7 ");
  }
  const quality2 = qualityOf(s, url);
  const host = ((s.title || "").split(" \xB7 ")[0].match(/^[\w-]+\.[a-z]{2,}$/) || [])[0];
  return {
    lang,
    qRank: qualityRank(quality2),
    stream: Object.assign({}, s, {
      url,
      name: [s.name, lang, host].filter(Boolean).join(" \xB7 "),
      title,
      quality: quality2,
      headers: safeHeaders(s.headers)
    })
  };
}
function verifyStream(url, headers) {
  return __async(this, null, function* () {
    if (!safeUrl(url)) return { ok: false, quality: null };
    const isHls = /\.m3u8(\?|$)|\/hls\b|master\.m3u8/i.test(url);
    try {
      const hdrs = Object.assign({}, headers || {});
      if (!isHls) hdrs.Range = "bytes=0-1";
      const res = yield send(url, { headers: hdrs, timeoutMs: 5e3 });
      if (!res || !res.ok && res.status !== 206) return { ok: false, status: res && res.status };
      if (!res.headers || typeof res.text !== "function") return { ok: true, quality: null };
      const ct = String(res.headers.get("content-type") || "");
      if (/text\/html/i.test(ct)) return { ok: false, status: res.status };
      if (isHls) {
        const body = yield res.text();
        if (!body.includes("#EXTM3U")) return { ok: false, status: res.status };
        let maxH = 0;
        const re = /RESOLUTION=\d+x(\d+)/gi;
        let m;
        while (m = re.exec(body)) maxH = Math.max(maxH, Number(m[1]));
        const q = maxH >= 2160 ? "2160p" : maxH >= 1080 ? "1080p" : maxH >= 720 ? "720p" : maxH >= 480 ? "480p" : maxH > 0 ? `${maxH}p` : null;
        return { ok: true, quality: q };
      }
      return { ok: res.status === 200 || res.status === 206, quality: null };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
}
function provider(getStreams2) {
  return {
    getStreams(tmdbId, mediaType, season, episode) {
      return __async(this, null, function* () {
        deadline = Date.now() + DEADLINE_MS;
        if (mediaType !== "movie") mediaType = "tv";
        let streams = [];
        try {
          streams = (yield getStreams2(tmdbId, mediaType, season, episode)) || [];
        } catch (e) {
          console.error(e.message);
        }
        if (remainingBudget() <= 1e3 && running) abortAll();
        if (running) yield new Promise((resolve) => idle.push(resolve));
        const rank = (lang) => lang === "Deutsch" ? 0 : /dt\. UT|OmU/.test(lang) ? 1 : 2;
        const seen = /* @__PURE__ */ new Set();
        const candidates = [];
        streams.forEach((s, i) => {
          const d = decorate(s);
          if (!d || seen.has(d.stream.url)) return;
          seen.add(d.stream.url);
          candidates.push({ d, i });
        });
        let verified = candidates;
        if (candidates.length && remainingBudget() > 2500) {
          const checked = yield Promise.all(candidates.map((c) => __async(null, null, function* () {
            const v = yield verifyStream(c.d.stream.url, c.d.stream.headers);
            if (!v.ok) return null;
            if (v.quality && qualityRank(v.quality) > qualityRank(c.d.stream.quality)) {
              c.d.stream.quality = v.quality;
              c.d.qRank = qualityRank(v.quality);
              if (!/\d{3,4}p/i.test(c.d.stream.title || "")) {
                c.d.stream.title = `${c.d.stream.title} \xB7 ${v.quality}`;
              }
            }
            return c;
          })));
          verified = checked.filter(Boolean);
        }
        if (running) {
          if (remainingBudget() <= 500) abortAll();
          if (running) yield new Promise((resolve) => idle.push(resolve));
        }
        const out = verified.map(({ d, i }) => [rank(d.lang), -d.qRank, hostRank(d.stream.url, d.stream.title), i, d.stream]);
        return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map((d) => d[4]);
      });
    }
  };
}
function request(_0) {
  return __async(this, arguments, function* (url, opts = {}) {
    if (!safeUrl(url)) throw new Error(`invalid url ${url}`);
    const headers = Object.assign({ "User-Agent": UA, "Accept-Language": AL }, safeHeaders(opts.headers));
    const reqOpts = Object.assign({}, opts, { headers });
    const retries = opts.retries != null ? opts.retries : 1;
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = yield send(url, reqOpts);
        if (res.ok) return res;
        lastErr = new Error(`HTTP ${res.status} ${url}`);
        if ((res.status === 429 || res.status >= 500) && attempt < retries && remainingBudget() > 2500) continue;
        throw lastErr;
      } catch (e) {
        lastErr = e;
        const retryable = isAbortError(e) || /fetch|network|reset|econn|enotfound|429|HTTP 5\d\d/i.test(String(e.message || ""));
        if (retryable && attempt < retries && remainingBudget() > 2500) continue;
        throw lastErr;
      }
    }
    throw lastErr;
  });
}
var getText = (url, opts) => __async(null, null, function* () {
  return (yield request(url, opts)).text();
});
var getJson = (url, opts) => __async(null, null, function* () {
  return JSON.parse(yield getText(url, opts));
});
var postJson = (url, body, opts = {}) => getJson(url, Object.assign({}, opts, {
  method: "POST",
  body: JSON.stringify(body),
  headers: Object.assign({ "Content-Type": "application/json" }, safeHeaders(opts.headers))
}));
var postForm = (url, form, opts = {}) => getText(url, Object.assign({}, opts, {
  method: "POST",
  body: Object.keys(form).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(form[k])).join("&"),
  headers: Object.assign({ "Content-Type": "application/x-www-form-urlencoded" }, safeHeaders(opts.headers))
}));
var mirrorCache = /* @__PURE__ */ new Map();
function logError(tag, step, err) {
  const msg = String(err && err.message || err || "unknown");
  const kind = /ENOTFOUND|DNS|ERR_NAME|EAI_AGAIN/i.test(msg) ? "DNS-Fehler" : /abort|timeout|deadline/i.test(msg) ? "Timeout" : /fetch failed|ECONN|SSL|CERT|socket/i.test(msg) ? "Verbindungsfehler" : /HTTP \d+/.test(msg) ? (msg.match(/HTTP \d+/) || ["HTTP-Fehler"])[0] : step;
  console.error(`[${tag}] ${kind}: ${msg}`);
}
function pickMirrors(bases, probePath = "/suche", validate = () => true) {
  return __async(this, null, function* () {
    const key = bases.join("|");
    const cached = mirrorCache.get(key);
    const ordered = cached && Date.now() - cached.ts < 6e5 ? [cached.base].concat(bases.filter((b) => b !== cached.base)) : bases;
    if (ordered.length <= 1) return ordered;
    if (cached && Date.now() - cached.ts < 6e5) return ordered;
    const okList = [];
    yield Promise.all(ordered.map((b) => __async(null, null, function* () {
      try {
        const html = yield getText(b + probePath, { timeoutMs: 5e3, retries: 0 });
        if (validate(html, b)) okList.push(b);
      } catch (e) {
      }
    })));
    if (okList.length) {
      const sorted = ordered.filter((b) => okList.includes(b));
      mirrorCache.set(key, { base: sorted[0], ts: Date.now() });
      return sorted;
    }
    return ordered;
  });
}
function absolute(u, base) {
  if (!u) return "";
  if (/^https?:/i.test(u)) return u;
  if (u.startsWith("//")) return "https:" + u;
  const orig = (String(base || "").match(/^https?:\/\/[^/]+/i) || [""])[0];
  return u.startsWith("/") ? orig + u : `${orig}/${u}`;
}

// shared/tmdb.js
var LATIN_ONLY = /^[\u0000-\u024F\u1E00-\u1EFF\s\d.,:;!?'"()[\]{}&+\-_/\\|@#$%^*~`]+$/;
var isLatin = (s) => LATIN_ONLY.test(String(s || "").trim());
function getMeta(tmdbId, mediaType) {
  return __async(this, null, function* () {
    const type = mediaType === "tv" ? "tv" : "movie";
    const d = yield getJson(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=${globalThis.TMDB_API_KEY}&language=de-DE&append_to_response=external_ids,translations,alternative_titles,seasons`);
    const tr = (d.translations || {}).translations || [];
    const en = tr.find((t) => t.iso_639_1 === "en" && t.iso_3166_1 === "US") || tr.find((t) => t.iso_639_1 === "en");
    const isAnime = d.original_language === "ja" || (d.genres || []).some((g) => g.id === 16);
    const keepIso = isAnime ? /^(DE|AT|US|GB|JP)$/ : /^(DE|AT|US|GB)$/;
    const alts = ((d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || []).filter((a) => keepIso.test(a.iso_3166_1 || "")).map((a) => a.title).filter(isLatin);
    const title = d.title || d.name;
    const originalTitle = d.original_title || d.original_name;
    const englishTitle = en && (en.data.title || en.data.name);
    const date = d.release_date || d.first_air_date || "";
    const seasonCounts = {};
    for (const s of d.seasons || []) seasonCounts[s.season_number] = s.episode_count || 0;
    const rawTitles = [title, englishTitle, originalTitle].concat(alts);
    return {
      tmdbId: String(tmdbId),
      type,
      title,
      originalTitle,
      englishTitle,
      isAnime,
      year: date ? Number(date.slice(0, 4)) : null,
      imdbId: (d.external_ids || {}).imdb_id || d.imdb_id || null,
      titles: rawTitles.filter((t, i, a) => t && isLatin(t) && a.indexOf(t) === i),
      allTitles: rawTitles.filter((t, i, a) => t && a.indexOf(t) === i),
      seasonCounts
    };
  });
}
function getEpisodeMeta(tmdbId, season, episode) {
  return __async(this, null, function* () {
    const key = globalThis.TMDB_API_KEY;
    const [de, en] = yield Promise.all([
      getJson(`https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}/episode/${episode}?api_key=${key}&language=de-DE`).catch(() => ({})),
      getJson(`https://api.themoviedb.org/3/tv/${tmdbId}/season/${season}/episode/${episode}?api_key=${key}&language=en-US`).catch(() => ({}))
    ]);
    const names = [de && de.name, en && en.name, de && de.original_name, en && en.original_name].filter((v, i, a) => v && a.indexOf(v) === i);
    return { names, season: Number(season), episode: Number(episode) };
  });
}

// shared/match.js
var ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
function norm(s) {
  s = String(s || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/ß/g, "ss").replace(/&/g, " and ").replace(/\(\s*(?:19|20)\d{2}\s*\)/g, " ").replace(/\b(stream|film|ganzer|deutsch|german)\b/gi, " ").replace(/\b(teil|part|vol\.?|volume)\b/gi, " ");
  return s.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).map((w) => ROMAN[w] ? String(ROMAN[w]) : w).join(" ");
}
function score(title, year, meta) {
  const t = norm(title);
  if (!t) return 0;
  const pool = (meta.allTitles || meta.titles || []).map(norm).filter(Boolean);
  let base = 0;
  for (const m of pool) {
    if (t === m) base = Math.max(base, 4);
    else if (m.length >= 5 && t.length >= 5 && (t.includes(m) || m.includes(t))) base = Math.max(base, 2);
  }
  if (!base) return 0;
  if (year && meta.year) {
    const d = Math.abs(Number(year) - meta.year);
    if (d === 0) return base + 3;
    if (d === 1) return base + 1;
    return base === 4 ? base - 1 : base - 3;
  }
  return base;
}

// shared/dom.js
var cheerio = require("cheerio");
var load = (html) => cheerio.load(html);
var all = ($, sel, ctx) => (ctx ? $(sel, ctx) : $(sel)).toArray().map((e) => $(e));

// shared/extractors/util.js
var origin = (url) => url.match(/^https?:\/\/[^/]+/)[0];
var scripts = (html) => (html.match(/<script[^>]*>[\s\S]*?<\/script>/gi) || []).map((s) => s.replace(/^<script[^>]*>|<\/script>$/gi, ""));
var fetchPage = (url, headers = {}, timeoutMs = 1e4) => getText(url, {
  timeoutMs,
  headers: Object.assign({ "User-Agent": UA, "Accept-Language": AL }, headers)
});
function quality(label) {
  const m = String(label || "").match(/(\d{3,4})p/i) || String(label || "").match(/^(\d{3,4})$/);
  return m ? `${m[1]}p` : "auto";
}
function unpack(text) {
  const packed = (text.match(/eval\(function\(p,a,c,k,e,[\s\S]*?\.split\('\|'\)[^)]*\)\)/) || [])[0];
  const m = packed && packed.match(/\}\s*\('([\s\S]*)',\s*(.*?),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/);
  if (!m) return null;
  const payload = m[1].replace(/\\'/g, "'");
  const radix = parseInt(m[2], 10) || 36;
  const symtab = m[4].split("|");
  if (symtab.length !== Number(m[3])) return null;
  const alphabet = radix > 36 ? (radix <= 62 ? "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ" : " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~").slice(0, radix) : null;
  const unbase = (w) => alphabet ? w.split("").reverse().reduce((n, ch, i) => n + Math.pow(radix, i) * alphabet.indexOf(ch), 0) : parseInt(w, radix);
  return payload.replace(/\b\w+\b/g, (w) => symtab[unbase(w)] || w);
}
function jwplayer(script, base) {
  const fix = (u) => {
    u = u.replace(/\\\//g, "/");
    return /^https?:/.test(u) ? u : u.startsWith("//") ? "https:" + u : u.startsWith("/") ? origin(base) + u : `${origin(base)}/${u}`;
  };
  const out = [];
  const re = /"?sources"?:\s*(\[.*?\])/g;
  let m;
  while (m = re.exec(script)) {
    try {
      const json = m[1].replace(/"?(file|label|type)"?\s*:/g, '"$1":').replace(/'/g, '"');
      for (const s of JSON.parse(json)) if (s.file) out.push({ url: fix(s.file), quality: quality(s.label) });
    } catch (e) {
    }
  }
  return out;
}

// shared/extractors/hosters.js
var CryptoJS = require("crypto-js");
function b64UrlToWordArray(b64u) {
  let b64 = String(b64u || "").replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  return CryptoJS.enc.Base64.parse(b64);
}
function wordArrayToBytes(wa) {
  const out = [];
  for (let i = 0; i < wa.sigBytes; i++) {
    out.push(wa.words[i >>> 2] >>> 24 - i % 4 * 8 & 255);
  }
  return out;
}
function bytesToWordArray(bytes) {
  const words = [];
  for (let i = 0; i < bytes.length; i++) {
    words[i >>> 2] = (words[i >>> 2] || 0) | (bytes[i] & 255) << 24 - i % 4 * 8;
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}
function decryptBysePayload(pb) {
  const v = Number(pb.version);
  const kp = pb.key_parts || [];
  const k1 = wordArrayToBytes(b64UrlToWordArray(kp[v - 1]));
  const k2 = wordArrayToBytes(b64UrlToWordArray(kp[31 - v - 1]));
  const keyWa = bytesToWordArray(k1.concat(k2));
  const ivBytes = wordArrayToBytes(b64UrlToWordArray(pb.iv));
  const raw = wordArrayToBytes(b64UrlToWordArray(pb.payload));
  const ct = raw.slice(0, Math.max(0, raw.length - 16));
  const out = [];
  for (let off = 0, ctr = 2; off < ct.length; off += 16, ctr++) {
    const blk = ivBytes.concat([ctr >>> 24 & 255, ctr >>> 16 & 255, ctr >>> 8 & 255, ctr & 255]);
    const ks = wordArrayToBytes(CryptoJS.AES.encrypt(bytesToWordArray(blk), keyWa, {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.NoPadding
    }).ciphertext);
    for (let j = 0; j < 16 && off + j < ct.length; j++) out.push(ct[off + j] ^ ks[j]);
  }
  return CryptoJS.enc.Utf8.stringify(bytesToWordArray(out));
}
function voe(url, referer) {
  return __async(this, null, function* () {
    let html = yield fetchPage(url, { Referer: referer || url });
    const redirect = html.match(/window\.location\.href\s*=\s*'([^']+)';/);
    if (redirect) {
      url = redirect[1];
      html = yield fetchPage(url, { Referer: referer || url });
    }
    const json = (html.match(/<script type="application\/json">([\s\S]*?)<\/script>/) || [])[1];
    if (!json) return [];
    let s = json.trim().replace(/^\["/, "").replace(/"\]$/, "");
    s = s.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= "Z" ? 65 : 97;
      return String.fromCharCode((c.charCodeAt(0) - base + 13) % 26 + base);
    });
    for (const p of ["@$", "^^", "~@", "%?", "*~", "!!", "#&"]) s = s.split(p).join("_");
    s = atob(s.replace(/_/g, ""));
    s = s.split("").map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).reverse().join("");
    const data = JSON.parse(atob(s));
    const headers = { Referer: origin(url) + "/", Origin: origin(url) };
    const file = (html.match(/<title>Watch ([^<|]*)/) || [])[1];
    const parsedQ = quality(file);
    const out = [];
    if (data.source) out.push({ url: data.source, quality: parsedQ, headers });
    if (data.direct_access_url) {
      const mp4Q = /_h\.mp4/i.test(data.direct_access_url) ? parsedQ : /_l\.mp4/i.test(data.direct_access_url) ? "480p" : "MP4";
      out.push({ url: data.direct_access_url, quality: mp4Q, headers: { Referer: url } });
    }
    if (file) for (const item of out) fileNames[item.url] = file;
    return out;
  });
}
function dood(url, referer) {
  return __async(this, null, function* () {
    const embed = url.replace("/d/", "/e/");
    const res = yield send(embed, { timeoutMs: 1e4, headers: { "User-Agent": UA, "Accept-Language": AL, Referer: referer || embed } });
    if (!res.ok) return [];
    const html = yield res.text();
    const finalUrl = res.url || embed;
    const host = origin(finalUrl);
    const pass = (html.match(/\/pass_md5\/[^'"]+/) || [])[0];
    if (!pass) return [];
    const raw = (yield getText(host + pass, { timeoutMs: 1e4, headers: { Referer: finalUrl } })).trim();
    if (!raw || !/^https?:/.test(raw)) return [];
    const rand = Array.from({ length: 10 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 62)]).join("");
    const token = pass.split("/").pop();
    return [{ url: `${raw}${rand}?token=${token}&expiry=${Date.now()}`, quality: "auto", headers: { Referer: host + "/", "User-Agent": UA } }];
  });
}
function vidstack(url) {
  return __async(this, null, function* () {
    const hash = url.split("#")[1];
    if (!hash) return [];
    const aesDecrypt = CryptoJS["AES"].decrypt;
    const enc = (yield getText(`${origin(url)}/api/v1/video?id=${hash}`, {
      timeoutMs: 1e4,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:134.0) Gecko/20100101 Firefox/134.0" }
    })).trim();
    const key = CryptoJS.enc.Utf8.parse("kiemtienmua911ca");
    for (const iv of ["1234567890oiuytr", "0123456789abcdef"]) {
      try {
        const text = aesDecrypt(CryptoJS.enc.Hex.parse(enc), key, { iv: CryptoJS.enc.Utf8.parse(iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }).toString(CryptoJS.enc.Latin1);
        const src = (text.match(/"source":"(.*?)"/) || [])[1];
        if (src) return [{ url: src.replace(/\\\//g, "/"), quality: "auto", headers: { Referer: url, Origin: origin(url) } }];
      } catch (e) {
      }
    }
    return [];
  });
}
function supervideo(url) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url);
    return jwplayer(unpack(html) || "", url).map((s) => Object.assign(s, { headers: { Referer: origin(url) + "/", Origin: origin(url), "User-Agent": UA, "Accept-Language": AL } }));
  });
}
function vidhidepro(url, referer) {
  return __async(this, null, function* () {
    const embed = url.replace(/\/(d|download|file|f)\//, "/v/");
    const html = yield fetchPage(embed, { Referer: referer || embed });
    const script = unpack(html) || scripts(html).find((s) => s.includes("sources:")) || "";
    return jwplayer(script, embed).map((s) => Object.assign(s, { headers: { Referer: origin(embed) + "/", Origin: origin(embed) } }));
  });
}
function streamwish(url, referer) {
  return __async(this, null, function* () {
    const embed = url.replace(/\/[fe]\//, "/");
    const html = yield fetchPage(embed, { Referer: referer || embed });
    const script = unpack(html) || scripts(html).find((s) => s.includes('jwplayer("vplayer").setup(')) || scripts(html).find((s) => s.includes("sources:")) || "";
    return jwplayer(script, embed).map((s) => Object.assign(s, { headers: { Referer: origin(embed) + "/", Origin: origin(embed) } }));
  });
}
function mixdrop(url) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url.replace("/f/", "/e/"));
    const link = ((unpack(html) || html).match(/wurl.*?=.*?"(.*?)";/) || [])[1];
    return link ? [{ url: link.startsWith("//") ? "https:" + link : link, quality: "auto", headers: { Referer: url, "User-Agent": UA, "Accept-Language": AL } }] : [];
  });
}
function filemoon(url, referer) {
  return __async(this, null, function* () {
    const code = url.split("?")[0].split("/").filter(Boolean).pop();
    const base = origin(url);
    if (code) {
      try {
        const d = yield getJson(`${base}/api/videos/${code}`, {
          timeoutMs: 1e4,
          headers: { Referer: url, "User-Agent": UA, "Accept-Language": AL }
        });
        if (d && d.playback && d.playback.payload && d.playback.key_parts) {
          const dec = JSON.parse(decryptBysePayload(d.playback));
          const list = (dec.sources || []).filter((s) => s.url).map((s) => ({
            url: s.url,
            quality: s.height ? `${s.height}p` : quality(s.label),
            headers: { Referer: `${base}/`, Origin: base, "User-Agent": UA }
          }));
          if (list.length) return list;
        }
      } catch (e) {
        console.error(`[filemoon] Byse: ${e.message}`);
      }
    }
    const headers = { Referer: referer || url, "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Site": "cross-site" };
    let html = yield fetchPage(url, headers);
    const iframe = (html.match(/<iframe[^>]+src="([^"]+)"/) || [])[1];
    if (iframe) html = yield fetchPage(iframe, Object.assign({}, headers, { "Accept-Language": "en-US,en;q=0.5" }));
    return jwplayer(unpack(html) || "", iframe || url).map((s) => Object.assign(s, { headers: { Referer: origin(iframe || url) + "/" } }));
  });
}
function vidmoly(url, referer) {
  return __async(this, null, function* () {
    const res = yield send(url, { timeoutMs: 1e4, headers: { "User-Agent": UA, "Accept-Language": AL, Referer: referer || url } });
    if (!res.ok) return [];
    const finalUrl = res.url || url;
    const html = yield res.text();
    const base = origin(finalUrl);
    const headers = { Referer: `${base}/`, Origin: base, "User-Agent": UA, "Accept-Language": AL };
    let found = jwplayer(scripts(html).find((s) => /sources\s*:/.test(s)) || html, finalUrl);
    if (!found.length) found = jwplayer(unpack(html) || "", finalUrl);
    return found.map((s) => Object.assign(s, { headers }));
  });
}
function vidoza(url) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url);
    const line = (html.match(/sourcesCode:\s*(\[[^\n]*\])/) || [])[1];
    if (!line) return [];
    return JSON.parse(line.replace(/"?(src|type|label|res)"?\s*:/g, '"$1":')).map((s) => ({ url: s.src, quality: quality(s.res || s.label), headers: { Referer: url } }));
  });
}
function streamtape(url) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url);
    const line = (html.match(/botlink'\)\.innerHTML\s*=\s*([^\n;]+)/) || [])[1];
    if (!line) return [];
    const value = line.split("+").map((part) => {
      let s = (part.match(/'([^']*)'/) || [])[1] || "";
      const re = /\.substring\((\d+)\)/g;
      let m;
      while (m = re.exec(part)) s = s.substring(Number(m[1]));
      return s;
    }).join("");
    return value ? [{ url: `https:${value}&stream=1`, quality: "auto", headers: { Referer: url } }] : [];
  });
}
function lulustream(url, referer) {
  return __async(this, null, function* () {
    const html = yield postForm(`${origin(url)}/dl`, { op: "embed", file_code: url.split("/").pop(), auto: "1", referer: referer || "" }, { timeoutMs: 1e4 });
    const script = scripts(html).find((s) => s.includes("vplayer")) || "";
    return jwplayer(script, url).map((s) => Object.assign(s, { headers: { Referer: origin(url) + "/" } }));
  });
}
function sniff(url, referer) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url, { Referer: referer || url });
    if (html.includes("/pass_md5/")) return dood(url, referer);
    if (html.includes('"/api/stream"') && html.includes("filecode")) {
      const d = yield getJson(origin(url) + "/api/stream", {
        timeoutMs: 1e4,
        method: "POST",
        body: JSON.stringify({ filecode: url.split("?")[0].split("/").filter(Boolean).pop(), device: "web" }),
        headers: { "Content-Type": "application/json", Referer: url }
      });
      return d.streaming_url ? [{ url: absolute(d.streaming_url, url), quality: quality(d.streaming_url), headers: { Referer: origin(url) + "/" } }] : [];
    }
    const blob = (html.match(/id="token-blob"[^>]*>([^<]*)</) || [])[1];
    if (blob) {
      const d = yield postJson(`${origin(url)}/api/videos/${url.split("?")[0].split("/").pop()}/resolve`, { blob: blob.trim() }, { timeoutMs: 1e4, headers: { Referer: url } });
      if (d.signedVideoUrl) {
        const u = absolute(d.signedVideoUrl, url);
        return [{ url: u, quality: /\/hd\//i.test(u) ? "720p" : quality(u), headers: { Referer: origin(url) + "/", Origin: origin(url) } }];
      }
      return [];
    }
    const hex = (html.match(/_0x1 = '([0-9a-f|]+)'/) || [])[1];
    if (hex) {
      const s = hex.split("|").join("").replace(/../g, (b) => String.fromCharCode(parseInt(b, 16)));
      return [{ url: s.split("").reverse().join(""), quality: "auto", headers: { Referer: origin(url) + "/" } }];
    }
    if (html.includes("application/json") && /window\.location\.href|voe/i.test(html)) return voe(url, referer);
    if (/window\.location\.href = 'https?:\/\/[^']+\/e\/\w+'/.test(html)) return voe(url, referer);
    if (html.includes("sourcesCode:")) return vidoza(url);
    if (html.includes("botlink').innerHTML")) return streamtape(url);
    let found = jwplayer(unpack(html) || "", url);
    if (!found.length) found = jwplayer(scripts(html).find((s) => s.includes("sources:")) || "", url);
    return found.map((s) => Object.assign(s, { headers: { Referer: origin(url) + "/", Origin: origin(url), "User-Agent": UA, "Accept-Language": AL } }));
  });
}

// shared/extractors/index.js
var HOSTS = [
  [voe, ["voe.sx", "goofy-banana.com", "allisonargueworker.com", "urochsunloath.com", "donaldlineelse.com", "charlestoughrace.com", "tubelessceliolymph.com", "simpulumlamerop.com", "nathanfromsubject.com", "yip.su", "metagnathtuggers.com"]],
  [vidmoly, ["vidmoly.net", "vidmoly.to", "vidmoly.biz", "vidmoly"]],
  [filemoon, ["filemoon", "byse", "bxpway.org"]],
  [vidstack, ["moflix.upns.xyz", "moflix.rpmplay.xyz"]],
  [supervideo, ["supervideo", "dropload", "abstream.to", "dr0pstream.com"]],
  [vidhidepro, ["vidhide", "filelions", "ryderjet.com", "moflix-stream.click", "smoothpre.com", "dhtpre.com", "peytonepre.com"]],
  [streamwish, ["streamwish", "luluvdo.com", "streamruby.com", "savefiles.com", "wishembed", "swdyu.com", "strwish"]],
  [lulustream, ["lulustream.com", "luluvdoo.com"]],
  [mixdrop, ["mixdrop", "mixdrp", "mxdrop", "mdy48tn97.com"]],
  [vidoza, ["vidoza.net", "videzz.net"]],
  [streamtape, ["streamtape", "watchadsontape.com", "shavetape.cash"]]
];
var BLOCKED = ["dood", "d000d.com", "vide0.net", "dsvplay.com", "dooodster.com", "doods.pro", "playmogo.com", "d0000d.com", "ds2play.com", "ds2video.com", "doodstream.com", "doodstream.co", "dood.li", "dood.re", "dood.watch", "myvidplay.com", "vinovo.to", "do7go.com", "my3cloud.com"];
var hostOf = (url) => (url.match(/^https?:\/\/(?:www\.)?([^/:?#]+)/i) || [])[1] || "";
var listed = (host, names) => names.some((n) => host === n || !n.includes(".") && host.includes(n));
var isBlockedHost = (url) => listed(hostOf(url), BLOCKED);
function decoderFor(url) {
  const hit = HOSTS.find(([, names]) => listed(hostOf(url), names));
  return hit ? hit[0] : sniff;
}
function resolveEmbed(url, referer) {
  return __async(this, null, function* () {
    if (!url) return [];
    if (url.startsWith("//")) url = "https:" + url;
    if (isBlockedHost(url)) return [];
    try {
      const host = url.split("/")[2].replace(/^www\./, "");
      return (yield decoderFor(url)(url, referer)).filter((s) => s.url).map((s) => Object.assign(s, { host }));
    } catch (e) {
      console.error(`[extractor] ${url}: ${e.message}`);
      return [];
    }
  });
}

// src/serienstream/common.js
var epNorm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/&/g, " and ").replace(/\[[^\]]*\]/g, " ").replace(/\(pilot\)|\(pilot\b[^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
var GENERIC = /^(episode|folge|ep|e|teil|part)\s*\d+$/;
var usable = (t) => t && t.length >= 4 && !GENERIC.test(t);
var hasPhrase = (hay, needle) => ` ${hay} `.includes(` ${needle} `);
function matchEpisode(tmdb, site) {
  const names = [...new Set((tmdb.names || []).map(epNorm).filter(usable))];
  const siteCountOf = {};
  site.forEach((e) => {
    siteCountOf[e.season] = (siteCountOf[e.season] || 0) + 1;
  });
  const seasonAgrees = (s) => !!siteCountOf[s] && (tmdb.seasonCounts || {})[s] === siteCountOf[s];
  const haveAbsTags = site.some((e) => e.abs != null);
  const flat = site.filter((e) => e.season >= 1).sort((a, b) => a.season - b.season || a.episode - b.episode);
  const scored = site.filter((e) => e.season >= (tmdb.season === 0 ? 0 : 1)).map((e) => {
    const text = epNorm(e.text);
    let s = 0;
    const why = [];
    if (names.some((n) => hasPhrase(text, n))) {
      s += 100;
      why.push("titel");
    }
    if (haveAbsTags && tmdb.absolute && e.abs === tmdb.absolute) {
      s += 80;
      why.push("abs-tag");
    }
    if (e.season === tmdb.season && e.episode === tmdb.episode && seasonAgrees(e.season)) {
      s += 40;
      why.push("s/e");
    }
    const idx = flat.indexOf(e);
    if (tmdb.absolute && idx === tmdb.absolute - 1) {
      s += 10;
      why.push("position");
    }
    return { e, score: s, why: why.join("+") };
  }).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 10) return null;
  return best;
}
function pickSeries(items, meta, base) {
  return __async(this, null, function* () {
    const hits = items.filter((i) => score(i.title, null, meta) >= 3);
    if (hits.length > 1 && meta.imdbId) {
      for (const h of hits) {
        const html = yield getText(base + h.link).catch(() => "");
        if (html.includes(meta.imdbId)) return h;
      }
    }
    return hits[0] || null;
  });
}
function bySlug(base, prefix, meta) {
  return __async(this, null, function* () {
    const titles = (meta.titles || []).filter(Boolean);
    for (const t of titles) {
      const slug = t.toLowerCase().replace(/['’]/g, "").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!slug) continue;
      const link = prefix + slug;
      const html = yield getText(base + link).catch(() => "");
      if (!html) continue;
      if (meta.imdbId && html.includes(meta.imdbId)) return { link, title: t };
      if (score(load(html)("h1").first().text().trim(), null, meta) >= 4) return { link, title: t };
    }
    return null;
  });
}
var CACHE_TTL = 10 * 60 * 1e3;
var siteCache = /* @__PURE__ */ new Map();
function parseSeasonRows(html, seasonNum, linkPrefix) {
  const $ = load(html);
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  all($, "tr.episode-row, .episode-section .episode-row").forEach((row) => {
    const onclick = String(row.attr("onclick") || "");
    const aHref = String(row.find('a[href*="/episode-"]').first().attr("href") || "");
    const rawLink = (onclick.match(/['"]([^'"]*\/episode-\d+[^'"]*)['"]/) || [])[1] || aHref;
    const em = rawLink.match(/\/episode-(\d+)/);
    if (!em || seen.has(rawLink)) return;
    seen.add(rawLink);
    const epNum = Number(em[1]);
    const titleCell = row.find(".episode-title-cell").first();
    const text = (titleCell.length ? titleCell.text() : row.text()).replace(/\s+/g, " ").trim();
    const absM = text.match(/\[Episode\s*(\d+)\]/i);
    out.push({
      season: seasonNum,
      episode: epNum,
      text,
      abs: absM ? Number(absM[1]) : null,
      link: rawLink.startsWith("/") ? rawLink : `${linkPrefix}/staffel-${seasonNum}/episode-${epNum}`
    });
  });
  if (!out.length) {
    all($, 'a[href*="/episode-"]').forEach((a) => {
      const href = String(a.attr("href") || "");
      const em = href.match(/\/episode-(\d+)/);
      if (!em || seen.has(href)) return;
      seen.add(href);
      const text = a.text().replace(/\s+/g, " ").trim();
      const absM = text.match(/\[Episode\s*(\d+)\]/i);
      out.push({ season: seasonNum, episode: Number(em[1]), text, abs: absM ? Number(absM[1]) : null, link: href });
    });
  }
  return out;
}
function loadSiteEpisodes(base, link, tag) {
  return __async(this, null, function* () {
    const key = `${base}${link}`;
    const cached = siteCache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.episodes;
    const seriesHtml = yield getText(key);
    const sNums = /* @__PURE__ */ new Set();
    const sRe = new RegExp(`${link.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/staffel-(\\d+)`, "gi");
    let m;
    while (m = sRe.exec(seriesHtml)) sNums.add(Number(m[1]));
    if (new RegExp(`${link.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/filme\\b`, "i").test(seriesHtml)) sNums.add(0);
    const seasons = [...sNums].sort((a, b) => a - b);
    if (!seasons.length) throw new Error(`[${tag}] keine suchbaren Staffeln auf ${key}`);
    const episodes = [];
    for (let i = 0; i < seasons.length; i += 4) {
      const batch = seasons.slice(i, i + 4);
      const pages = yield Promise.all(batch.map((s) => __async(null, null, function* () {
        const sUrl = s === 0 && !seriesHtml.includes(`${link}/staffel-0`) ? `${key}/filme` : `${key}/staffel-${s}`;
        try {
          const html = yield getText(sUrl);
          return parseSeasonRows(html, s, link);
        } catch (e) {
          if (isAbortError(e)) throw e;
          return [];
        }
      })));
      pages.forEach((p) => episodes.push(...p));
    }
    if (episodes.length) siteCache.set(key, { ts: Date.now(), episodes });
    return episodes;
  });
}
function resolveEpisode(base, link, meta, season, episode, tag = "Serienstream") {
  return __async(this, null, function* () {
    const counts = meta.seasonCounts || {};
    let absolute2 = Number(episode);
    for (let n = 1; n < Number(season); n++) absolute2 += counts[n] || 0;
    const [epMeta, siteEps] = yield Promise.all([
      getEpisodeMeta(meta.tmdbId, season, episode),
      loadSiteEpisodes(base, link, tag)
    ]);
    const best = matchEpisode({
      season: Number(season),
      episode: Number(episode),
      absolute: absolute2,
      names: epMeta.names,
      seasonCounts: counts
    }, siteEps);
    if (!best) {
      console.error(`[${tag}] S${season}E${episode} -> Episode nicht gefunden (siteEps=${siteEps.length})`);
      return null;
    }
    console.log(`[${tag}] S${season}E${episode} -> ${best.e.link} (${best.why || "match"}, ${best.score})`);
    return best.e.link;
  });
}

// src/serienstream/pow.js
var K = [
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
].map((x) => x | 0);
var H0 = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225].map((x) => x | 0);
function utf8(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 128) out.push(c);
    else if (c < 2048) out.push(192 | c >> 6, 128 | c & 63);
    else out.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
  }
  return out;
}
function compress(h, words, nWords, w) {
  for (let off = 0; off < nWords; off += 16) {
    for (let i = 0; i < 16; i++) w[i] = words[off + i];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = (a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3;
      const s1 = (b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 | 0;
    }
    let A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = (E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7);
      const t1 = H + S1 + (E & F ^ ~E & G) + K[i] + w[i] | 0;
      const S0 = (A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10);
      const t2 = S0 + (A & B ^ A & C ^ B & C) | 0;
      H = G;
      G = F;
      F = E;
      E = D + t1 | 0;
      D = C;
      C = B;
      B = A;
      A = t1 + t2 | 0;
    }
    h[0] = h[0] + A | 0;
    h[1] = h[1] + B | 0;
    h[2] = h[2] + C | 0;
    h[3] = h[3] + D | 0;
    h[4] = h[4] + E | 0;
    h[5] = h[5] + F | 0;
    h[6] = h[6] + G | 0;
    h[7] = h[7] + H | 0;
  }
}
function solvePow(salt, challenge, max) {
  const target = [];
  for (let i = 0; i < 8; i++) target.push(parseInt(challenge.slice(i * 8, i * 8 + 8), 16) | 0);
  const prefix = utf8(salt), h = new Int32Array(8), w = new Int32Array(64);
  const full = prefix.length >> 6 << 6, mid = H0.slice();
  if (full) {
    const pre = new Int32Array(full >> 2);
    for (let i = 0; i < full; i++) pre[i >> 2] |= prefix[i] << 24 - (i & 3) * 8;
    compress(mid, pre, pre.length, w);
  }
  const rest = prefix.slice(full);
  let digits = 0, words = null, nWords = 0;
  for (let n = 0, next = 1; n <= max; n++) {
    if (n === 0 || n === next) {
      if (n) {
        digits++;
        next *= 10;
      } else {
        digits = 1;
        next = 10;
      }
      const len = rest.length + digits, total = len + 9 + 63 >> 6 << 4;
      words = new Int32Array(total);
      nWords = total;
      for (let i = 0; i < rest.length; i++) words[i >> 2] |= rest[i] << 24 - (i & 3) * 8;
      words[len >> 2] |= 128 << 24 - (len & 3) * 8;
      words[total - 1] = (full + len) * 8;
    }
    let m = n;
    for (let d = digits - 1; d >= 0; d--) {
      const i = rest.length + d, sh = 24 - (i & 3) * 8;
      words[i >> 2] = words[i >> 2] & ~(255 << sh) | 48 + m % 10 << sh;
      m = m / 10 | 0;
    }
    for (let i = 0; i < 8; i++) h[i] = mid[i];
    compress(h, words, nWords, w);
    if (h[0] === target[0] && h[1] === target[1] && h[2] === target[2] && h[3] === target[3] && h[4] === target[4] && h[5] === target[5] && h[6] === target[6] && h[7] === target[7]) return n;
  }
  return null;
}

// src/serienstream/gate.js
function createGate(base) {
  const jar = {};
  const cookieStr = () => Object.entries(jar).map(([k, v]) => k + "=" + v).join("; ");
  const harvest = (res) => {
    const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : (res.headers.get("set-cookie") || "").split(/,(?=\s*[\w-]+=)/).filter(Boolean);
    for (const c of list) {
      const kv = c.split(";")[0];
      const i = kv.indexOf("=");
      if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
    }
  };
  function walk(url, extra, method, body) {
    return __async(this, null, function* () {
      let res;
      for (let hop = 0; hop < 6; hop++) {
        const headers = Object.assign({ "User-Agent": UA, "Accept-Language": AL, Cookie: cookieStr() }, extra);
        res = yield send(url, { method, body, redirect: "manual", timeoutMs: 8e3, headers });
        harvest(res);
        const loc = res.headers.get("location");
        if (method === "GET" && loc && [301, 302, 303, 307, 308].includes(res.status)) {
          url = absolute(loc, url);
          continue;
        }
        return res;
      }
      return res;
    });
  }
  return {
    episode(epUrl) {
      return __async(this, null, function* () {
        const res = yield walk(epUrl, {}, "GET");
        const html = res && res.ok ? yield res.text() : "";
        return { html, csrf: (html.match(/name="_token" value="([^"]+)"/) || [])[1] || "" };
      });
    },
    tryDirect(playUrl, epUrl) {
      return __async(this, null, function* () {
        const direct = yield send(absolute(playUrl.replace(/&amp;/g, "&"), base), {
          redirect: "manual",
          timeoutMs: 8e3,
          headers: { "User-Agent": UA, "Accept-Language": AL, Cookie: cookieStr(), Referer: epUrl }
        }).catch(() => null);
        if (!direct) return null;
        harvest(direct);
        const to = direct.headers.get("location");
        if (to && [301, 302, 303, 307, 308].includes(direct.status)) {
          const target = absolute(to, base);
          if (!target.startsWith(base)) return target;
        }
        return null;
      });
    },
    solveAltcha(playUrl, epUrl, csrf) {
      return __async(this, null, function* () {
        if (remainingBudget() < 3500) return null;
        const t = decodeURIComponent((playUrl.match(/[?&]t=([^&]+)/) || [])[1] || "");
        if (!t || !csrf) return null;
        const init = yield walk(base + "/api/inline/verify-init", { Referer: epUrl }, "GET");
        if (!init || !init.ok) return null;
        const ch = yield init.json();
        if (!ch || ch.algorithm !== "SHA-256") return null;
        const number = solvePow(ch.salt, ch.challenge, ch.maxnumber);
        if (number == null) return null;
        const altcha = btoa(JSON.stringify({ algorithm: ch.algorithm, challenge: ch.challenge, number, salt: ch.salt, signature: ch.signature }));
        const res = yield walk(
          base + "/r",
          { Referer: epUrl, Origin: base, "Content-Type": "application/x-www-form-urlencoded" },
          "POST",
          `_token=${encodeURIComponent(csrf)}&t=${encodeURIComponent(t)}&altcha=${encodeURIComponent(altcha)}`
        );
        const loc = res && res.headers.get("location");
        return loc && [301, 302, 303, 307, 308].includes(res.status) ? absolute(loc, base) : null;
      });
    },
    pass(playUrl, epUrl, csrf) {
      return __async(this, null, function* () {
        return (yield this.tryDirect(playUrl, epUrl)) || (yield this.solveAltcha(playUrl, epUrl, csrf));
      });
    }
  };
}

// src/aniworld/index.js
var BASES = ["https://aniworld.to", "https://aniworld.cc"];
var LANG = { "1": "Deutsch", "3": "Japanisch, dt. UT", "2": "Japanisch, engl. UT", "4": "Englisch" };
var HOST_PRIO = ["voe", "vidmoly", "filemoon", "vidhide", "supervideo", "vidoza", "streamtape", "mixdrop"];
var hostOrder = (name) => {
  const n = String(name || "").toLowerCase();
  const i = HOST_PRIO.findIndex((h) => n.includes(h));
  return i === -1 ? 50 : i;
};
var clean = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function buildQueries(titles, lastPart) {
  const out = [];
  for (const t of titles) {
    const parts = t.split(/\s[-–:]\s|:\s/);
    const sub = (lastPart ? parts[parts.length - 1] : parts[0]).trim();
    out.push(t);
    if (sub && sub !== t) out.push(sub);
  }
  return out.filter((x, i, a) => x && x.length > 2 && a.indexOf(x) === i).slice(0, 5);
}
function searchShows(base, term) {
  return __async(this, null, function* () {
    const html = yield getText(`${base}/suche?term=${encodeURIComponent(term)}&type=shows`, { timeoutMs: 8e3, headers: { Referer: `${base}/suche` } });
    if (!/aniworld/i.test(html)) throw new Error("blocked search response");
    const $ = load(html);
    return all($, "a.show-cover").map((a) => ({ link: a.attr("href"), title: clean($("img", a).attr("alt")) })).filter((i) => /^\/anime\/[^/]+$/.test(i.link || ""));
  });
}
function searchEpisodes(base, term) {
  return __async(this, null, function* () {
    const html = yield getText(`${base}/suche?term=${encodeURIComponent(term)}&type=episodes`, { timeoutMs: 8e3, headers: { Referer: `${base}/suche` } });
    if (!/aniworld/i.test(html)) throw new Error("blocked search response");
    const $ = load(html);
    return all($, "a.search-row").map((a) => ({ link: a.attr("href"), title: clean($(".search-row__title", a).html()) }));
  });
}
function findSeries(base, meta, lastPart) {
  return __async(this, null, function* () {
    const terms = buildQueries(meta.titles || [], lastPart);
    const lists = yield Promise.all(terms.map((t) => searchShows(base, t).catch(() => null)));
    const validLists = lists.filter(Boolean);
    for (const items of validLists) {
      const hit = yield pickSeries(items, meta, base);
      if (hit) return { series: hit, searchWorked: true };
    }
    const slugHit = yield bySlug(base, "/anime/", meta);
    return { series: slugHit, searchWorked: validLists.length > 0 };
  });
}
function findMovie(base, meta) {
  return __async(this, null, function* () {
    const res = yield findSeries(base, meta, true);
    if (res.series) return { path: res.series.link + "/staffel-1/episode-1", searchWorked: true };
    const wanted = (meta.titles || []).map(norm);
    const terms = buildQueries(meta.titles || [], true);
    for (const term of terms) {
      const eps = yield searchEpisodes(base, term).catch(() => []);
      const films = eps.filter((i) => /^\/anime\/[^/]+\/(?:staffel-0\/episode-\d+|filme.*)$/.test(i.link || ""));
      const film = films.find((i) => wanted.includes(norm(i.title))) || films.find((i) => norm(i.title).includes(norm(term)));
      if (film) return { path: film.link, searchWorked: true };
    }
    return { path: null, searchWorked: res.searchWorked };
  });
}
function resolveLinks(gate, links, epUrl, csrf) {
  return __async(this, null, function* () {
    const ordered = links.slice().sort((a, b) => hostOrder(a.host) - hostOrder(b.host));
    const embeds = yield Promise.all(ordered.map((l) => gate.tryDirect(l.url, epUrl).catch(() => null)));
    if (embeds.every(Boolean) || !csrf) {
      return ordered.map((l, i) => ({ link: l, embed: embeds[i] }));
    }
    const out = [];
    for (let i = 0; i < ordered.length; i++) {
      if (embeds[i]) {
        out.push({ link: ordered[i], embed: embeds[i] });
      } else if (remainingBudget() > 3500) {
        const embed = yield gate.solveAltcha(ordered[i].url, epUrl, csrf).catch(() => null);
        out.push({ link: ordered[i], embed });
      }
    }
    return out;
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const meta = yield getMeta(tmdbId, mediaType);
      const mirrors = yield pickMirrors(BASES, "/suche", (html) => /aniworld/i.test(html));
      for (const BASE of mirrors) {
        try {
          let path = null;
          let searchWorked = false;
          if (mediaType === "movie") {
            const f = yield findMovie(BASE, meta);
            path = f.path;
            searchWorked = f.searchWorked;
          } else if (season != null && episode != null) {
            const f = yield findSeries(BASE, meta, false);
            searchWorked = f.searchWorked;
            if (f.series) path = yield resolveEpisode(BASE, f.series.link, meta, season, episode, "Aniworld");
          }
          if (!path) {
            console.error(`[Aniworld] keine Suchtreffer/Episode auf ${BASE} f\xFCr "${meta.title}"`);
            if (searchWorked) return [];
            continue;
          }
          const gate = createGate(BASE);
          const epUrl = BASE + path;
          const { html, csrf } = yield gate.episode(epUrl);
          const $ = load(html);
          const rawLinks = all($, "button[data-play-url]").filter((b) => b.attr("data-provider-name") !== "Anbieter").map((b) => ({
            url: b.attr("data-play-url"),
            host: b.attr("data-provider-name") || "",
            langId: String(b.attr("data-language-id") || "1")
          })).filter((l) => l.url && LANG[l.langId]);
          const resolvedPairs = yield resolveLinks(gate, rawLinks, epUrl, csrf);
          const out = yield Promise.all(resolvedPairs.map((_0) => __async(null, [_0], function* ({ link, embed }) {
            if (!embed) {
              console.error(`[Aniworld] Hoster nicht aufl\xF6sbar (${link.host} \xB7 ${LANG[link.langId]})`);
              return [];
            }
            return (yield resolveEmbed(embed, epUrl)).map((s) => ({
              name: "Aniworld",
              title: `${s.host} \xB7 ${LANG[link.langId]}`,
              url: s.url,
              quality: s.quality,
              headers: s.headers
            }));
          })));
          const streams = [].concat(...out);
          if (streams.length) return streams;
        } catch (err) {
          logError("Aniworld", BASE, err);
          continue;
        }
      }
    } catch (e) {
      logError("Aniworld", "getStreams", e);
    }
    return [];
  });
}
module.exports = provider(getStreams);
