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
var DEADLINE_MS = 25e3;
var running = 0;
var idle = [];
var deadline = Infinity;
function send(url, opts) {
  if (Date.now() > deadline) return Promise.reject(new Error(`deadline reached, skipped ${url}`));
  running++;
  const done = () => {
    if (--running === 0) idle.splice(0).forEach((resolve) => resolve());
  };
  return fetch(url, opts).then((res) => {
    done();
    return res;
  }, (err) => {
    done();
    throw err;
  });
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
  [/ger(man)?[\s._-]*sub|untertitel deutsch/i, "Original, dt. UT"],
  [/eng(lish)?[\s._-]*sub|untertitel englisch/i, "Original, engl. UT"]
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
var RELIABLE_HOSTS = ["voe", "goofy-banana", "loritrainingstate", "vidmoly", "filemoon", "bysesukior", "moflix", "vidhide", "filelions", "supervideo", "superplayer", "dr0pstream"];
var SLOW_HOSTS = ["vidara", "upload.vc", "streamtape", "vidoza", "mixdrop"];
function hostRank(url, title) {
  const hay = `${url} ${title || ""}`.toLowerCase();
  const good = RELIABLE_HOSTS.findIndex((h) => hay.includes(h));
  if (good !== -1) return good;
  if (SLOW_HOSTS.some((h) => hay.includes(h))) return 90;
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
        if (running) yield new Promise((resolve) => idle.push(resolve));
        const rank = (lang) => lang === "Deutsch" ? 0 : /dt\. UT|OmU/.test(lang) ? 1 : 2;
        const seen = /* @__PURE__ */ new Set();
        const out = [];
        streams.forEach((s, i) => {
          const d = decorate(s);
          if (!d || seen.has(d.stream.url)) return;
          seen.add(d.stream.url);
          out.push([rank(d.lang), -d.qRank, hostRank(d.stream.url, d.stream.title), i, d.stream]);
        });
        return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map((d) => d[4]);
      });
    }
  };
}
function request(_0) {
  return __async(this, arguments, function* (url, opts = {}) {
    if (!safeUrl(url)) throw new Error(`invalid url ${url}`);
    const headers = Object.assign({ "User-Agent": UA }, safeHeaders(opts.headers));
    const res = yield send(url, Object.assign({}, opts, { headers }));
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res;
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
function absolute(url, base) {
  if (!url) return url;
  if (url.startsWith("//")) return "https:" + url;
  if (/^https?:/.test(url)) return url;
  const cleanBase = base.split(/[?#]/)[0];
  const origin2 = cleanBase.match(/^https?:\/\/[^/]+/)[0];
  return url.startsWith("/") ? origin2 + url : cleanBase.replace(/[^/]*$/, "") + url;
}

// shared/tmdb.js
function getMeta(tmdbId, mediaType) {
  return __async(this, null, function* () {
    const type = mediaType === "tv" ? "tv" : "movie";
    const d = yield getJson(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=${globalThis.TMDB_API_KEY}&language=de-DE&append_to_response=external_ids,translations,alternative_titles,seasons`);
    const tr = (d.translations || {}).translations || [];
    const en = tr.find((t) => t.iso_639_1 === "en" && t.iso_3166_1 === "US") || tr.find((t) => t.iso_639_1 === "en");
    const alts = ((d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || []).filter((a) => a.iso_3166_1 === "DE" || a.iso_3166_1 === "AT").map((a) => a.title);
    const title = d.title || d.name;
    const originalTitle = d.original_title || d.original_name;
    const englishTitle = en && (en.data.title || en.data.name);
    const date = d.release_date || d.first_air_date || "";
    const seasonCounts = {};
    for (const s of d.seasons || []) seasonCounts[s.season_number] = s.episode_count || 0;
    return {
      tmdbId: String(tmdbId),
      type,
      title,
      originalTitle,
      englishTitle,
      year: date ? Number(date.slice(0, 4)) : null,
      imdbId: (d.external_ids || {}).imdb_id || d.imdb_id || null,
      titles: [title, originalTitle, englishTitle].concat(alts).filter((t, i, a) => t && a.indexOf(t) === i),
      seasonCounts
    };
  });
}

// shared/match.js
function norm(s) {
  s = String(s || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return s.replace(/ß/g, "ss").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}
function score(title, year, meta) {
  const t = norm(title);
  if (!t) return 0;
  let s = 0;
  for (const m of meta.titles.map(norm)) {
    if (!m) continue;
    if (t === m) s = Math.max(s, 3);
    else if (m.length >= 5 && t.length >= 5 && (t.includes(m) || m.includes(t))) s = Math.max(s, 1);
  }
  if (!s) return 0;
  if (year && meta.year) {
    const d = Math.abs(Number(year) - meta.year);
    s += d === 0 ? 3 : d === 1 ? 1 : -4;
  }
  return s;
}

// shared/dom.js
var cheerio = require("cheerio");
var load = (html) => cheerio.load(html);
var all = ($, sel, ctx) => (ctx ? $(sel, ctx) : $(sel)).toArray().map((e) => $(e));

// shared/extractors/util.js
var origin = (url) => url.match(/^https?:\/\/[^/]+/)[0];
var scripts = (html) => (html.match(/<script[^>]*>[\s\S]*?<\/script>/gi) || []).map((s) => s.replace(/^<script[^>]*>|<\/script>$/gi, ""));
var fetchPage = (url, headers = {}) => getText(url, { headers: Object.assign({ "User-Agent": UA, "Accept-Language": AL }, headers) });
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
  if (!out.length) {
    const urlRe = /[:=]\s*"([^"\s]+(\.m3u8|master\.txt)[^"\s]*)/g;
    while (m = urlRe.exec(script)) out.push({ url: fix(m[1]), quality: "auto" });
  }
  return out;
}

// shared/extractors/hosters.js
var CryptoJS = require("crypto-js");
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
      const mp4Q = /_h\.mp4/i.test(data.direct_access_url) ? parsedQ : / _l\.mp4|_l\.mp4/i.test(data.direct_access_url) ? "480p" : "MP4";
      out.push({ url: data.direct_access_url, quality: mp4Q, headers: { Referer: url } });
    }
    if (file) for (const s2 of out) fileNames[s2.url] = file;
    return out;
  });
}
function dood(url) {
  return __async(this, null, function* () {
    const embed = url.replace("/d/", "/e/");
    const res = yield send(embed, { headers: { "User-Agent": UA } });
    const html = yield res.text();
    const host = origin(res.url || embed);
    const pass = (html.match(/\/pass_md5\/[^']*/) || [])[0];
    if (!pass) return [];
    const prefix = yield getText(host + pass, { headers: { Referer: res.url || embed } });
    let token = "";
    const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (let i = 0; i < 10; i++) token += abc[Math.floor(Math.random() * abc.length)];
    const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    return [{ url: `${prefix}${token}?token=${pass.split("/").pop()}&expiry=${Date.now()}`, quality: quality(title), headers: { Referer: host + "/" } }];
  });
}
function aesDecrypt(cipherBytes, key, opts) {
  return CryptoJS.AES.decrypt(CryptoJS.lib.CipherParams.create({ ciphertext: cipherBytes }), key, opts);
}
function vidstack(url) {
  return __async(this, null, function* () {
    const hash = url.split("#").pop().split("/").pop();
    const enc = (yield getText(`${origin(url)}/api/v1/video?id=${hash}`, {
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
    const headers = { Referer: url, "Sec-Fetch-Dest": "iframe", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Site": "cross-site" };
    let html = yield fetchPage(url, headers);
    const iframe = (html.match(/<iframe[^>]+src="([^"]+)"/) || [])[1];
    if (iframe) html = yield fetchPage(iframe, Object.assign({}, headers, { "Accept-Language": "en-US,en;q=0.5" }));
    return jwplayer(unpack(html) || "", iframe || url).map((s) => Object.assign(s, { headers: { Referer: origin(iframe || url) + "/" } }));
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
    const html = yield postForm(`${origin(url)}/dl`, { op: "embed", file_code: url.split("/").pop(), auto: "1", referer: referer || "" });
    const script = scripts(html).find((s) => s.includes("vplayer")) || "";
    return jwplayer(script, url).map((s) => Object.assign(s, { headers: { Referer: origin(url) + "/" } }));
  });
}
function sniff(url, referer) {
  return __async(this, null, function* () {
    const html = yield fetchPage(url, { Referer: referer || url });
    if (html.includes("/pass_md5/")) return dood(url);
    if (html.includes('"/api/stream"') && html.includes("filecode")) {
      const d = yield getJson(origin(url) + "/api/stream", { method: "POST", body: JSON.stringify({ filecode: url.split("?")[0].split("/").filter(Boolean).pop(), device: "web" }), headers: { "Content-Type": "application/json", Referer: url } });
      return d.streaming_url ? [{ url: absolute(d.streaming_url, url), quality: quality(d.streaming_url), headers: { Referer: origin(url) + "/" } }] : [];
    }
    const blob = (html.match(/id="token-blob"[^>]*>([^<]*)</) || [])[1];
    if (blob) {
      const d = yield postJson(`${origin(url)}/api/videos/${url.split("?")[0].split("/").pop()}/resolve`, { blob: blob.trim() }, { headers: { Referer: url } });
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
  [voe, ["voe.sx", "goofy-banana.com", "urochsunloath.com", "donaldlineelse.com", "charlestoughrace.com", "tubelessceliolymph.com", "simpulumlamerop.com", "nathanfromsubject.com", "yip.su", "metagnathtuggers.com"]],
  [vidstack, ["moflix.upns.xyz", "moflix.rpmplay.xyz"]],
  [supervideo, ["supervideo", "dropload", "abstream.to", "dr0pstream.com"]],
  [vidhidepro, ["vidhide", "filelions", "ryderjet.com", "moflix-stream.click", "smoothpre.com", "dhtpre.com", "peytonepre.com"]],
  [streamwish, ["streamwish", "luluvdo.com", "streamruby.com", "savefiles.com", "wishembed", "swdyu.com", "strwish"]],
  [lulustream, ["lulustream.com", "luluvdoo.com"]],
  [mixdrop, ["mixdrop", "mixdrp", "mxdrop", "mdy48tn97.com"]],
  [filemoon, ["filemoon"]],
  [vidoza, ["vidoza.net", "videzz.net"]],
  [streamtape, ["streamtape", "watchadsontape.com", "shavetape.cash"]]
];
var BLOCKED = ["dood", "d000d.com", "vide0.net", "dsvplay.com", "dooodster.com", "doods.pro", "playmogo.com", "d0000d.com", "ds2play.com", "ds2video.com", "doodstream.com", "doodstream.co", "dood.li", "dood.re", "dood.watch", "myvidplay.com", "vinovo.to", "do7go.com"];
var hostOf = (url) => (url.match(/^https?:\/\/(?:www\.)?([^/:?#]+)/i) || [])[1] || "";
var listed = (host, names) => names.some((n) => host === n || !n.includes(".") && host.includes(n));
function decoderFor(url) {
  const hit = HOSTS.find(([, names]) => listed(hostOf(url), names));
  return hit ? hit[0] : sniff;
}
function resolveEmbed(url, referer) {
  return __async(this, null, function* () {
    if (!url) return [];
    if (url.startsWith("//")) url = "https:" + url;
    if (listed(hostOf(url), BLOCKED)) return [];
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
function pickSeries(items, meta, base) {
  return __async(this, null, function* () {
    const hits = items.filter((i) => score(i.title, null, meta) >= 3);
    if (hits.length > 1 && meta.imdbId) {
      for (const h of hits) if ((yield getText(base + h.link)).includes(meta.imdbId)) return h;
    }
    return hits[0] || null;
  });
}
function resolveEpisodePath(base, link, season, episode, seasonCounts) {
  return __async(this, null, function* () {
    const counts = seasonCounts || {};
    const haveCounts = Object.keys(counts).some((k) => +k >= 1 && counts[k] > 0);
    if (!haveCounts && season > 1) return `${link}/staffel-${season}/episode-${episode}`;
    let abs = episode;
    for (let n = 1; n < season; n++) abs += counts[n] || 0;
    const seriesHtml = yield getText(base + link).catch(() => "");
    const staffeln = [...new Set((seriesHtml.match(new RegExp(`${link}/staffel-(\\d+)`, "g")) || []).map((m) => Number(m.match(/staffel-(\d+)$/)[1])))].filter((s) => s >= 1).sort((a, b) => a - b);
    if (!staffeln.length) return `${link}/staffel-${season}/episode-${episode}`;
    for (const s of staffeln) {
      const html = yield getText(`${base}${link}/staffel-${s}`).catch(() => "");
      const count = new Set(html.match(new RegExp(`${link}/staffel-${s}/episode-\\d+`, "g"))).size;
      if (!count) continue;
      if (abs <= count) return `${link}/staffel-${s}/episode-${abs}`;
      abs -= count;
    }
    return null;
  });
}
function bySlug(base, prefix, meta) {
  return __async(this, null, function* () {
    if (!meta.imdbId) return null;
    for (const t of meta.titles) {
      const link = prefix + t.toLowerCase().replace(/['’]/g, "").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const html = yield getText(base + link).catch(() => "");
      if (html.includes(meta.imdbId)) return { link, title: t };
    }
    return null;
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
        const headers = Object.assign({ "User-Agent": UA, "Accept-Language": "de-DE,de;q=0.9", Cookie: cookieStr() }, extra);
        res = yield send(url, { method, body, redirect: "manual", headers });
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
    // GET the episode page keeping its cookies; return the html and the CSRF token for POST /r
    episode(epUrl) {
      return __async(this, null, function* () {
        const res = yield walk(epUrl, {}, "GET");
        const html = res.ok ? yield res.text() : "";
        return { html, csrf: (html.match(/name="_token" value="([^"]+)"/) || [])[1] || "" };
      });
    },
    // solve the gate for one hoster link (data-play-url = /r?t=TOKEN) -> the final hoster URL, or null
    pass(playUrl, epUrl, csrf) {
      return __async(this, null, function* () {
        const direct = yield send(absolute(playUrl.replace(/&amp;/g, "&"), base), {
          redirect: "manual",
          headers: { "User-Agent": UA, "Accept-Language": "de-DE,de;q=0.9", Cookie: cookieStr(), Referer: epUrl }
        }).catch(() => null);
        if (direct) {
          harvest(direct);
          const to = direct.headers.get("location");
          if (to && [301, 302, 303, 307, 308].includes(direct.status)) {
            const target = absolute(to, base);
            if (!target.startsWith(base)) return target;
          }
        }
        const t = decodeURIComponent((playUrl.match(/[?&]t=([^&]+)/) || [])[1] || "");
        if (!t || !csrf) return null;
        const init = yield walk(base + "/api/inline/verify-init", { Referer: epUrl }, "GET");
        if (!init.ok) return null;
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
        const loc = res.headers.get("location");
        return loc && [301, 302, 303, 307, 308].includes(res.status) ? absolute(loc, base) : null;
      });
    }
  };
}

// src/aniworld/index.js
var BASES = ["https://aniworld.to", "https://aniworld.cc"];
var LANG = { 1: "Deutsch", 3: "Japanisch, dt. UT", 2: "Japanisch, engl. UT" };
var clean = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function searchPage(base, term, type) {
  return __async(this, null, function* () {
    const html = yield getText(`${base}/suche?term=${encodeURIComponent(term)}&type=${type}`, { headers: { Referer: `${base}/suche` } });
    if (!/aniworld/i.test(html)) throw new Error("blocked search response");
    return load(html);
  });
}
function searchShows(base, term) {
  return __async(this, null, function* () {
    const $ = yield searchPage(base, term, "shows");
    return all($, "a.show-cover").map((a) => ({ link: a.attr("href"), title: clean($("img", a).attr("alt")) })).filter((i) => /^\/anime\/[^/]+$/.test(i.link || ""));
  });
}
function searchEpisodes(base, term) {
  return __async(this, null, function* () {
    const $ = yield searchPage(base, term, "episodes");
    return all($, "a.search-row").map((a) => ({ link: a.attr("href"), title: clean($(".search-row__title", a).html()) }));
  });
}
var queries = (titles, part) => [].concat(...titles.slice(0, 2).map((t) => [t, part(t.split(/\s[-–:]\s|:\s/))])).filter((x, i, a) => x && x.length > 3 && a.indexOf(x) === i).slice(0, 3);
function findSeries(base, meta, part) {
  return __async(this, null, function* () {
    for (const term of queries(meta.titles, part)) {
      const series = yield pickSeries(yield searchShows(base, term), meta, base);
      if (series) return series;
    }
    return bySlug(base, "/anime/", Object.assign({}, meta, { titles: meta.titles.slice(0, 2) }));
  });
}
function findMovie(base, meta) {
  return __async(this, null, function* () {
    const last = (p) => p[p.length - 1];
    const series = yield findSeries(base, meta, last);
    if (series) return series.link + "/staffel-1/episode-1";
    const wanted = meta.titles.map(norm);
    for (const term of queries(meta.titles, last)) {
      const films = (yield searchEpisodes(base, term)).filter((i) => /^\/anime\/[^/]+\/staffel-0\/episode-\d+$/.test(i.link || ""));
      const film = films.find((i) => wanted.includes(norm(i.title))) || films.find((i) => norm(i.title).includes(norm(term)));
      if (film) return film.link;
    }
    return null;
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const meta = yield getMeta(tmdbId, mediaType);
      for (const BASE of BASES) {
        try {
          let path = null;
          if (mediaType === "movie") path = yield findMovie(BASE, meta);
          else if (season != null && episode != null) {
            const series = yield findSeries(BASE, meta, (p) => p[0]);
            if (series) path = yield resolveEpisodePath(BASE, series.link, season, episode, meta.seasonCounts);
          }
          if (!path) return [];
          const gate = createGate(BASE);
          const epUrl = BASE + path;
          const { html, csrf } = yield gate.episode(epUrl);
          const $ = load(html);
          const links = all($, "button[data-play-url]").filter((b) => b.attr("data-provider-name") !== "Anbieter").map((b) => ({
            url: b.attr("data-play-url"),
            langId: b.attr("data-language-id")
          })).filter((l) => l.url);
          const resolve = (l, embed) => __async(null, null, function* () {
            return (yield resolveEmbed(embed, epUrl)).map((s) => ({
              name: "Aniworld",
              title: `${s.host} \xB7 ${LANG[l.langId] || ""}`,
              url: s.url,
              quality: s.quality,
              headers: s.headers
            }));
          });
          for (const langId of ["1", "3", "2"]) {
            const group = links.filter((l) => l.langId === langId).slice(0, 3);
            if (!group.length) continue;
            const first = yield gate.pass(group[0].url, epUrl, csrf).catch(() => null);
            if (!first) {
              console.error(`[Aniworld] ${BASE} hoster redirect gate closed, trying next mirror`);
              break;
            }
            const rest = yield Promise.all(group.slice(1).map((l) => __async(null, null, function* () {
              return resolve(l, yield gate.pass(l.url, epUrl, csrf).catch(() => null));
            })));
            const streams = [].concat(yield resolve(group[0], first), ...rest);
            if (streams.length) return streams;
          }
        } catch (err) {
          continue;
        }
      }
    } catch (e) {
      console.error(`[Aniworld] ${e.message}`);
    }
    return [];
  });
}
module.exports = provider(getStreams);
