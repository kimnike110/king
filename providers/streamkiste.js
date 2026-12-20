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
function pickBest(items, meta) {
  let best = null, bestScore = 2;
  for (const it of items) {
    const s = score(it.title, it.year, meta);
    if (s > bestScore) {
      best = it;
      bestScore = s;
    }
  }
  return best;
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
var PRIORITY = ["voe", "goofy-banana", "vidhide", "filelions", "moflix", "filemoon", "supervideo", "dropload", "vidara", "firefreestream", "streamwish", "lulustream", "vidoza", "mixdrop", "streamtape"];
var hostScore = (url) => {
  const host = hostOf(url).toLowerCase();
  const idx = PRIORITY.findIndex((p) => host.includes(p));
  return idx === -1 ? 50 : idx;
};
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
function resolveAll(urls, referer, maxMirrors = 6) {
  return __async(this, null, function* () {
    const clean = urls.filter(Boolean).map((u) => u.startsWith("//") ? "https:" + u : u).filter((u, i, a) => a.indexOf(u) === i && !listed(hostOf(u), BLOCKED)).sort((a, b) => hostScore(a) - hostScore(b));
    const byHost = {};
    const picked = [];
    for (const u of clean) {
      const h = hostOf(u).toLowerCase();
      if ((byHost[h] || 0) >= 2) continue;
      byHost[h] = (byHost[h] || 0) + 1;
      picked.push(u);
      if (picked.length >= maxMirrors) break;
    }
    return [].concat(...yield Promise.all(picked.map((u) => resolveEmbed(u, referer))));
  });
}

// src/streamkiste/index.js
var BASES = ["https://kkiste-io.ink", "https://streamkiste.love", "https://www.hdfilme-tv.co"];
var DV = "https://devideosrc.co";
var MC = "https://meinecloud.click";
function resolveWrapper(url, pageRef) {
  return __async(this, null, function* () {
    try {
      if (url.includes("devideosrc.co/movie/")) {
        const html = yield getText(url, { headers: { Referer: pageRef } });
        const tok = (html.match(/token:\s*"([^"]+)"/) || [])[1];
        const imdb = (url.match(/tt\d{7,9}/) || [])[0];
        if (!tok || !imdb) return [];
        const d = yield postJson(`${DV}/api/embed-links`, { type: "movie", id: imdb, token: tok }, { headers: { Referer: url, Origin: DV } });
        return (d.sources || []).map((s) => s.url).filter(Boolean);
      }
      if (url.includes("meinecloud.click/movie/")) {
        const html = yield getText(url, { headers: { Referer: pageRef } });
        const m = html.match(/type:\s*['"](\w+)['"],\s*id:\s*"([^"]+)",\s*token:\s*"([^"]+)"/);
        if (!m) return [];
        const d = yield postJson(`${MC}/api/embed-links`, { type: m[1], id: m[2], token: m[3] }, { headers: { Referer: url, Origin: MC } });
        return (d.sources || []).map((s) => s.url).filter(Boolean);
      }
    } catch (e) {
    }
    return [];
  });
}
function searchSite(base, q) {
  return __async(this, null, function* () {
    const html = yield postForm(`${base}/`, { do: "search", subaction: "search", story: q }, { headers: { Referer: `${base}/` } });
    const $ = load(html);
    const items = [];
    all($, "article.short, .movie-preview, .search-item").forEach((el) => {
      const a = el.find("h2 a, .movie-poster a, a").first();
      const img = el.find("img").first();
      const href = String(a.attr("href") || "");
      const rawTitle = String(img.attr("alt") || a.attr("title") || a.text() || "").trim();
      const ym = rawTitle.match(/\((\d{4})\)/);
      if (href && rawTitle) {
        items.push({
          title: rawTitle.replace(/\s*\(\d{4}\)\s*$/, "").replace(/\s*stream.*$/i, "").trim(),
          year: ym ? Number(ym[1]) : void 0,
          href: absolute(href, `${base}/`)
        });
      }
    });
    if (!items.length) {
      all($, "a[href]").forEach((a) => {
        const href = String(a.attr("href") || "");
        if (!/\/\d+-[^/]+\.html$/.test(href)) return;
        const img = a.find("img").first();
        const rawTitle = String(img.attr("alt") || a.attr("title") || a.text() || "").trim();
        const ym = rawTitle.match(/\((\d{4})\)/);
        if (rawTitle) {
          items.push({
            title: rawTitle.replace(/\s*\(\d{4}\)\s*$/, "").replace(/\s*stream.*$/i, "").trim(),
            year: ym ? Number(ym[1]) : void 0,
            href: absolute(href, `${base}/`)
          });
        }
      });
    }
    const seen = /* @__PURE__ */ new Set();
    return items.filter((i) => seen.has(i.href) ? false : (seen.add(i.href), true));
  });
}
function getStreams(tmdbId, mediaType) {
  return __async(this, null, function* () {
    if (mediaType !== "movie") return [];
    try {
      const meta = yield getMeta(tmdbId, mediaType);
      for (const BASE of BASES) {
        try {
          let hit = null;
          for (const q of meta.titles.slice(0, 3)) {
            const items = yield searchSite(BASE, q);
            hit = pickBest(items, meta);
            if (hit) break;
          }
          if (!hit) continue;
          const detail = yield getText(hit.href, { headers: { Referer: `${BASE}/` } });
          const imdb = (detail.match(/tt\d{7,9}/) || [])[0];
          if (meta.imdbId && imdb && imdb !== meta.imdbId) continue;
          const $ = load(detail);
          const rawLinks = [];
          all($, "[data-stream], [data-link], iframe[src]").forEach((el) => {
            const u = el.attr("data-stream") || el.attr("data-link") || el.attr("src");
            if (u && /^https?:/.test(u) && !/youtube|vpn|vixeo\.io|adaptdivinity/i.test(u)) rawLinks.push(u);
          });
          const direct = [];
          const wrappers = [];
          for (const u of rawLinks) {
            if (/devideosrc\.co\/movie\/|meinecloud\.click\/movie\//.test(u)) wrappers.push(u);
            else direct.push(u);
          }
          const extra = [].concat(...yield Promise.all(wrappers.slice(0, 2).map((w) => resolveWrapper(w, hit.href))));
          const allEmbeds = direct.concat(extra);
          if (!allEmbeds.length) continue;
          const resolved = yield resolveAll(allEmbeds, `${BASE}/`, 6);
          if (!resolved.length) continue;
          return resolved.map((s) => ({
            name: "StreamKiste",
            title: `${s.host} \xB7 Deutsch${s.quality !== "auto" ? " \xB7 " + s.quality : ""}`,
            url: s.url,
            quality: s.quality,
            headers: s.headers
          }));
        } catch (err) {
          continue;
        }
      }
    } catch (e) {
      console.error(`[StreamKiste] ${e.message}`);
    }
    return [];
  });
}
module.exports = provider(getStreams);
