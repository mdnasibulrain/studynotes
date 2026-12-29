var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
import { WorkflowEntrypoint } from "cloudflare:workers";
var now = /* @__PURE__ */ __name(() => Date.now(), "now");
var esc = /* @__PURE__ */ __name((t) => String(t == null ? "" : t), "esc");
var GRAPH = /* @__PURE__ */ __name((env) => `https://graph.facebook.com/${env.GRAPH_VERSION || "v24.0"}`, "GRAPH");
var OFFSET = /* @__PURE__ */ __name((env) => Number(env.CURRENCY_OFFSET || 100), "OFFSET");
var major = /* @__PURE__ */ __name((env, minor) => Math.round(Number(minor || 0) / OFFSET(env) * 100) / 100, "major");
var acct = /* @__PURE__ */ __name((env) => String(env.AD_ACCOUNT_ID).startsWith("act_") ? String(env.AD_ACCOUNT_ID) : "act_" + env.AD_ACCOUNT_ID, "acct");
var getJ = /* @__PURE__ */ __name(async (env, k, d = null) => {
  try {
    const v = await env.ADS.get(k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
}, "getJ");
var putJ = /* @__PURE__ */ __name((env, k, v) => env.ADS.put(k, JSON.stringify(v)), "putJ");
async function tg(env, method, body, isForm) {
  const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, { method: "POST", headers: isForm ? void 0 : { "content-type": "application/json" }, body: isForm ? body : JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
__name(tg, "tg");
var say = /* @__PURE__ */ __name((env, text, extra = {}) => tg(env, "sendMessage", { chat_id: env.TG_OWNER_CHAT_ID, text: text.slice(0, 4e3), disable_web_page_preview: true, ...extra }), "say");
var MENU = { reply_markup: { keyboard: [[{ text: "➕ नयाँ Ad" }, { text: "📊 Report" }], [{ text: "📋 Campaigns" }, { text: "⏸ सबै Pause" }], [{ text: "▶️ सबै Resume" }, { text: "⛔ सबै Stop" }], [{ text: "⚙️ Settings" }]], resize_keyboard: true } };
var kb = /* @__PURE__ */ __name((rows) => ({ reply_markup: { inline_keyboard: rows } }), "kb");
async function meta(env, method, path, params = {}) {
  const url = `${GRAPH(env)}/${path}`;
  const init = method === "GET" ? void 0 : { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...params, access_token: env.META_TOKEN }) };
  const qs = method === "GET" ? "?" + new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)])), access_token: env.META_TOKEN }) : "";
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15e3);
  let r;
  try {
    r = await fetch(url + qs, { ...init || {}, signal: ctl.signal });
  } catch (e) {
    throw new Error(e && e.name === "AbortError" ? "Meta ले ढिलो जवाफ दियो (timeout)" : String(e.message || e));
  } finally {
    clearTimeout(tm);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    throw new Error(`Meta ${r.status}: ${e.error_user_msg || e.message || JSON.stringify(j).slice(0, 200)}${e.code ? " (code " + e.code + (e.error_subcode ? "/" + e.error_subcode : "") + ")" : ""}`);
  }
  return j;
}
__name(meta, "meta");
async function uploadImage(env, imgUrl) {
  const ck = "imh:" + imgUrl;
  try {
    const h = await env.ADS.get(ck);
    if (h) return h;
  } catch {
  }
  const hash = await uploadImage0(env, imgUrl);
  try {
    await env.ADS.put(ck, hash, { expirationTtl: 2592e3 });
  } catch {
  }
  return hash;
}
__name(uploadImage, "uploadImage");
async function uploadImage0(env, imgUrl) {
  const b = await (await fetch(imgUrl)).blob();
  const fd = new FormData();
  fd.append("access_token", env.META_TOKEN);
  fd.append("filename", b, "cover.jpg");
  const r = await fetch(`${GRAPH(env)}/${acct(env)}/adimages`, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  const first = j.images && Object.values(j.images)[0];
  if (!first || !first.hash) throw new Error("Image upload: " + JSON.stringify(j).slice(0, 200));
  return first.hash;
}
__name(uploadImage0, "uploadImage0");
async function catalog(env) {
  const r = await fetch(`${env.SITE_ORIGIN}/data/products.json?cb=${Math.floor(now() / 6e5)}`);
  const j = await r.json();
  const all = j.products || [];
  const siteRec = all.find((x) => x && x.id === "__site__");
  const offers = siteRec && siteRec.site && Array.isArray(siteRec.site.offers) ? siteRec.site.offers : [];
  const live = all.filter((p) => p && p.status === "published" && p.availability !== "unavailable" && p.availability !== "sold_out" && p.availability !== "soldout");
  return live.map((p) => {
    let q = { ...p, _offers: offers };
    if (p.kind === "bundle" && !(Number(p.regularPrice) > 0)) q.regularPrice = (p.includes || []).reduce((a, id) => a + Number((live.find((x) => x.id === id) || {}).regularPrice || 0), 0);
    return q;
  });
}
__name(catalog, "catalog");
var GQ = false;
var GE = "";
var NEPAL_TZ = "+05:45";
var numOrNull = /* @__PURE__ */ __name((v) => {
  if (v === null || v === void 0 || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}, "numOrNull");
function parseT(v) {
  if (v === null || v === void 0 || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v).trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) t += "T00:00";
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(t)) t += NEPAL_TZ;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}
__name(parseT, "parseT");
function inWin(a0, b0, t) {
  const a = parseT(a0), b = parseT(b0);
  if (a !== null && t < a) return false;
  if (b !== null && t >= b) return false;
  return true;
}
__name(inWin, "inWin");
function pinfo(p, t = Date.now()) {
  const regular = numOrNull(p.regularPrice) || 0;
  const op = numOrNull(p.offerPrice);
  const own = p.offerActive !== false && op !== null && op < regular && inWin(p.offerStart, p.offerEndsAt, t) ? op : null;
  const linked = (p._offers || []).filter((o) => o && o.active !== false && inWin(o.start, o.end, t) && ((o.productIds || []).includes(p.id) || (o.bundleIds || []).includes(p.id)));
  let price = regular, win = null;
  if (own !== null) {
    price = own;
    win = { own: true };
  }
  for (const o of linked) {
    const pc = numOrNull(o.discountPercent);
    if (pc > 0 && pc < 100) {
      const q = Math.round(regular * (100 - pc) / 100);
      if (q < price) {
        price = q;
        win = { offer: o };
      }
    }
  }
  const has = price < regular;
  const camp = win && win.offer || linked[0] || null;
  let endMs = null;
  if (has && win && win.own) endMs = parseT(p.offerEndsAt);
  else if (has && win && win.offer) endMs = parseT(win.offer.end);
  if (endMs === null && camp) endMs = parseT(camp.end);
  if (endMs === null && has) endMs = parseT(p.offerEndsAt);
  if (endMs !== null && endMs <= t) endMs = null;
  const S2 = /* @__PURE__ */ __name((v) => v === null || v === void 0 ? "" : String(v).trim(), "S2");
  const label = has && win && win.own && S2(p.offerLabel) || camp && S2(camp.badge) || S2(p.badge) || (has ? S2(p.offerLabel) : "");
  return { regular, price, has, discount: has && regular > 0 ? Math.round((regular - price) / regular * 100) : 0, label, endMs, showCountdown: !!(endMs && p.countdownVisible !== false && (has || camp)) };
}
__name(pinfo, "pinfo");
var priceOf = /* @__PURE__ */ __name((p) => pinfo(p).price, "priceOf");
function siteFacts(p) {
  const t = Date.now(), pi = pinfo(p, t), L = [];
  L.push(`Price today (as shown on the website now): Rs ${pi.price}`);
  if (pi.has) {
    L.push(`Regular price (shown struck-through): Rs ${pi.regular}`);
    L.push(`Discount: ${pi.discount}% off`);
  }
  if (pi.label) L.push(`Label on website: ${pi.label}`);
  if (pi.has && pi.endMs) L.push(`Offer ends (Nepal time): ${new Date(pi.endMs + 345 * 6e4).toISOString().slice(0, 16).replace("T", " ")}`);
  if (pi.showCountdown) L.push("Countdown timer: shown on website");
  const u = String(p.urgencyLabel || "").trim();
  if (u) L.push(`Urgency tag on website: ${u}`);
  const rt = numOrNull(p.rating), rc = numOrNull(p.reviewCount), sc = numOrNull(p.soldCopies), cl = numOrNull(p.copiesLeft);
  if (rt > 0) L.push(`Rating: ${rt}/5${rc > 0 ? ` (${rc} reviews)` : ""}`);
  if (sc > 0) L.push(`Sold copies: ${sc}`);
  if (cl > 0) L.push(`Copies left: ${cl}`);
  return L.join("\n");
}
__name(siteFacts, "siteFacts");
var abs = /* @__PURE__ */ __name((env, u) => /^https?:/.test(u) ? u : `${env.SITE_ORIGIN}/${String(u).replace(/^\//, "")}`, "abs");
async function pickProduct(env, cat, forced) {
  if (forced) {
    const p = cat.find((x) => String(x.id).toUpperCase() === String(forced).toUpperCase());
    if (p) return p;
  }
  const hist = await getJ(env, "hist", {});
  return [...cat].sort((a, b) => (hist[a.id] || 0) - (hist[b.id] || 0) || (b.featured ? 1 : 0) - (a.featured ? 1 : 0))[0];
}
__name(pickProduct, "pickProduct");
async function gemModels(env, deep = false) {
  const key = deep ? "gem_models_deep" : "gem_models";
  const c = await env.ADS.get(key).catch(() => null);
  if (c) {
    try {
      return JSON.parse(c);
    } catch {
    }
  }
  let list = [];
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": env.GEMINI_API_KEY } });
    if (r.ok) {
      const j = await r.json();
      list = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name.replace(/^models\//, "")).filter((n) => (deep ? /^gemini-[\d.]+-(flash|pro)/ : /^gemini-[\d.]+-flash/).test(n) && !/(tts|image|live|embed|audio|robot|computer|exp|thinking|vision)/.test(n)).sort((a, b) => parseFloat(b.split("-")[1]) - parseFloat(a.split("-")[1]) || (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0) || (deep ? (/pro/.test(b) ? 1 : 0) - (/pro/.test(a) ? 1 : 0) : 0)).slice(0, deep ? 4 : 3);
    }
  } catch {
  }
  if (!list.includes("gemini-flash-lite-latest")) list.push("gemini-flash-lite-latest");
  await env.ADS.put(key, JSON.stringify(list), { expirationTtl: 86400 }).catch(() => {
  });
  return list;
}
__name(gemModels, "gemModels");
async function gemJson(env, sys, user, deep = false) {
  if (!env.GEMINI_API_KEY) return null;
  const T0 = Date.now();
  for (const model of await gemModels(env, deep)) {
    if (deep && Date.now() - T0 > 15e4) return null;
    for (const think of deep ? /^gemini-3/.test(model) ? [{ thinkingLevel: "high" }, null] : /^gemini-2\.5/.test(model) ? [{ thinkingBudget: 4096 }, null] : [null] : /^gemini-3/.test(model) ? [{ thinkingLevel: "minimal" }, null] : /^gemini-2\.5/.test(model) ? [{ thinkingBudget: 0 }, null] : [null]) {
      try {
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), deep ? 7e4 : 12e3);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.8, maxOutputTokens: deep ? 8e3 : 1500, responseMimeType: "application/json", ...think ? { thinkingConfig: think } : {} } }) });
        clearTimeout(tm);
        if (r.ok) {
          const j = await r.json();
          const raw = ((((j.candidates || [])[0] || {}).content || {}).parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("").trim();
          try {
            const jo = JSON.parse(raw.replace(/^```json\s*|```$/g, ""));
            GE += `${model}: JSON ok (${((jo && (jo.variants || jo.all)) || []).length}) | `;
            return jo;
          } catch {
            GE += `${model}: JSON पढ्न सकिएन | `;
            break;
          }
        }
        GE += `${model} ${r.status} | `;
        if (r.status === 429) GQ = true;
        if (r.status !== 400) break;
      } catch (e) {
        GE += `${model}: ${String(e && e.message || e).slice(0, 40)} | `;
        break;
      }
    }
  }
  return null;
}
__name(gemJson, "gemJson");
var BAN = /(ग्यारेन्टी|guarantee|100\s?%|पक्का\s*(जागिर|job)|जागिर\s*पक्का|visa\s*(पक्का|guarantee)|लाखौं|लाख\s*कमा|रातारात|धनी|बेरोजगार|तपाईं(को)?\s*(ऋण|कर्जा|तौल|उमेर)|मोटो|दिमाग|ठग|fake|scam|नि:?शुल्क\s*पैसा|earn\s*(lakh|money fast))/i;
var clean = /* @__PURE__ */ __name((t, max) => esc(t).replace(/\s+/g, " ").trim().slice(0, max), "clean");
function fallbackCopy(p, env) {
  const price = priceOf(p);
  return ((a) => a.map((x) => ({ ...x, fb: true })))([
    { angle: "career", headline: clean(`${p.short || p.title} — नेपालीमा`, 40), primary: clean(`📘 ${p.short || p.title}
✅ सरल नेपाली भाषामा चरणबद्ध सिकाइ
📱 मोबाइलमै पढ्न मिल्ने Ebook
💰 रु. ${price} मात्र
👇 WhatsApp मा सन्देश पठाउनुहोस्`, 500), desc: "Digital Ebook", autofill: `${p.id} Ebook बारे जानकारी चाहियो` },
    { angle: "practical", headline: clean("पढ्नुहोस्, अभ्यास गर्नुहोस्", 40), primary: clean(`🎯 व्यावहारिक सीप सिक्न सुरु गर्नुहोस्।
📘 ${p.short || p.title}
🎁 Bonus Resources सहित
💬 थप जानकारीका लागि WhatsApp मा सोध्नुहोस्।`, 500), desc: "Bonus सहित", autofill: `${p.id} को बारेमा जानकारी चाहियो` },
    { angle: "offer", headline: clean(`रु. ${price} मा Ebook`, 40), primary: clean(`💡 सही तयारीको पहिलो कदम।
📘 ${p.short || p.title}
💰 रु. ${price}
📲 Order गर्न WhatsApp मा सन्देश पठाउनुहोस्।`, 500), desc: "Order WhatsApp मा", autofill: `${p.id} Order गर्न चाहन्छु` }
  ]);
}
__name(fallbackCopy, "fallbackCopy");
var COPY_POLICY = `STRICT POLICY: use only the facts given; never promise a job, visa, income or any result; no fake ratings, sold counts, countdowns or scarcity; WEBSITE FACTS RULE: price, regular price, discount, offer label, offer end date, countdown, ratings, review count, sold copies, copies left and limited/urgency wording may be used ONLY if that exact fact is listed in the product data, using the numbers exactly as given; if a fact is not listed, never mention it or hint at it (no "limited time", "offer", "discount", "bestseller", rating or sold numbers); never show a regular/strike-through price unless "Regular price" is listed; do not address personal attributes (do not ask "are you unemployed / in debt / how old are you"); no exaggeration, no clickbait, no misleading claims; no casual buddy-style words (never use words like सोध्नुस्, आइपुग्छ, लेख्नुस्, जानुहोस्-style casual phrasing; always formal, polite and professional).`;
var COPY_SCHEMA = `{"angle":"short label","headline":"<=36 chars","primary":"<=380 chars, 4-6 short lines with emojis 📘✅💡🎯📱","desc":"<=28 chars","autofill":"WhatsApp first message, mentions the ebook ID"}`;
var factsOf = /* @__PURE__ */ __name((p) => `ID: ${p.id}
Title: ${p.title}
Short: ${p.short || ""}
Summary: ${esc(p.summary).slice(0, 400)}
Who for: ${[].concat(p.forWho || []).slice(0, 4).join(" | ")}
Outcomes: ${[].concat(p.learningOutcomes || []).slice(0, 5).join(" | ")}
Pages: ${p.pages}, Chapters: ${p.chapters}
${siteFacts(p)}
Bonus: ${p.bonus && p.bonus.enabled ? "Yes (workbook, forms, CV/interview kit...)" : "No"}`, "factsOf");
var normV = /* @__PURE__ */ __name((arr, p) => (Array.isArray(arr) ? arr : []).map((x) => ({ angle: clean(x.angle, 12), headline: ((h) => h.length <= 40 ? h : h.slice(0, 40).replace(/\s+\S*$/, "") || h.slice(0, 40))(clean(x.headline, 200)), primary: esc(x.primary).trim().slice(0, 600), desc: clean(x.desc, 30), autofill: clean(x.autofill || `${p.id} बारे जानकारी चाहियो`, 120), format: ["image", "carousel", "video"].includes(x.format) ? x.format : void 0 })).filter((x) => x.headline && x.primary && !BAN.test(x.headline + " " + x.primary + " " + x.desc)), "normV");
async function makeCopy(env, p) {
  const sys = `You write Facebook/Instagram ads (Click-to-WhatsApp) for StudyNotes, a Nepali digital-ebook store. Output ONLY JSON: {"variants":[${COPY_SCHEMA}]} — exactly 3 variants with different angles (career/future benefit, practical learning, price+bonus offer). Language: formal, polite, professional Nepali in Devanagari (English terms allowed). Strong, motivating and clear value; end with a call to message us on WhatsApp.
${COPY_POLICY}`;
  const o = await gemJson(env, sys, factsOf(p));
  let v = normV(o && o.variants, p);
  if (v.length < 3) throw new Error(GQ ? "आज Gemini सीमा सकियो, पछि फेरि प्रयास गर्नुस्।" : "Gemini ले Copy बनाउन सकेन — पछि फेरि प्रयास गर्नुस्।");
  return v.slice(0, 3);
}
__name(makeCopy, "makeCopy");
async function researchBrief(env, p, cat) {
  const sys = `You are a senior direct-response strategist for Click-to-WhatsApp ads that sell Nepali digital job-skill ebooks (StudyNotes). Study the product and output ONLY JSON: {"persona":"who exactly buys this and why (1 sentence)","pains":["3-5 honest, non-sensitive learner worries, e.g. not knowing where to start"],"desires":["3 positive outcomes the learner wants"],"objections":["3 likely doubts, each with an honest answer taken ONLY from the facts"],"hooks":[{"angle":"label","line":"Nepali hook <=60 chars"}] (5 hooks, strongest first),"proof":["facts only from the product data: pages, chapters, bonus resources, formats"],"offer":"how to present the price/bonus honestly"}. Never invent numbers, ratings, testimonials or promises. Never use sensitive attributes.`;
  const demand = (cat || []).map((x) => `${x.id}: ${x.short || x.title} | ${x.category}`).join("\n");
  return await gemJson(env, sys, `${factsOf(p)}
Category: ${p.category}
Tags: ${[].concat(p.tags || []).join(", ")}
Career relevance: ${[].concat(p.careerRelevance || []).slice(0, 5).join(" | ")}

STORE CATALOG
${demand}`, true) || {};
}
__name(researchBrief, "researchBrief");
var FMT = { image: "🖼 Image", carousel: "🎠 Carousel", video: "🎬 Video" };
var FMT_ORDER = ["image", "carousel", "video"];
var NUM = ["①", "②", "③", "④", "⑤", "⑥"];
var FMT_SCHEMA = `{"format":"image|carousel|video","angle":"short label","headline":"<=36 chars","primary":"<=380 chars, 4-6 short lines with emojis 📘✅💡🎯📱","desc":"<=28 chars","autofill":"WhatsApp first message, mentions the ebook ID"}`;
function fmtFix(list) {
  const out = list.slice(0, 6).map((x) => ({ ...x }));
  const cnt = { image: 0, carousel: 0, video: 0 };
  out.forEach((x) => {
    if (cnt[x.format] !== void 0) cnt[x.format]++;
  });
  if (!(out.length === 6 && FMT_ORDER.every((f) => cnt[f] === 2))) out.forEach((x, i) => {
    x.format = FMT_ORDER[Math.min(2, Math.floor(i / 2))];
  });
  return out.map((x, i) => [x, i]).sort((a, b) => FMT_ORDER.indexOf(a[0].format) - FMT_ORDER.indexOf(b[0].format) || a[1] - b[1]).map((x) => x[0]);
}
__name(fmtFix, "fmtFix");
async function draftCopies(env, p, brief) {
  const ask = /* @__PURE__ */ __name(async (need, used) => {
    const total = FMT_ORDER.reduce((a, k) => a + (need[k] || 0), 0);
    const sys = `You write Facebook/Instagram ads (Click-to-WhatsApp) for StudyNotes, a Nepali digital-ebook store. Using the strategy brief, output ONLY JSON: {"variants":[${FMT_SCHEMA}]} — EXACTLY ${total} variants and EVERY variant MUST have "format" set: ${FMT_ORDER.filter((k) => need[k]).map((k) => `${need[k]} with "format":"${k}"`).join(", ")}. Copies of the same format must use clearly different angles (choose from: career/future benefit, practical learning, price+bonus offer, problem→solution, curiosity question, step-by-step first step).${used && used.length ? ` Avoid these angles already used for the same format: ${used.join(", ")}.` : ""}
Format guidance:
- image: a single-image feed ad. One clear benefit, 3-5 short lines, punchy.
- carousel: a swipe-through ad. The copy teases what the cards show (chapters, steps, bonus resources, what you will learn) and politely invites the reader to swipe and see.
- video: a short-video ad. The first line is a spoken-style hook for the first 3 seconds (a problem or a curious question), then a quick solution and benefit.
Language: formal, polite, professional Nepali in Devanagari (English terms allowed). Open with a strong hook line, show concrete value from the facts, end with a polite call to message us on WhatsApp.
${COPY_POLICY}`;
    const o = await gemJson(env, sys, `${factsOf(p)}

STRATEGY BRIEF
${JSON.stringify(brief).slice(0, 3e3)}`, true);
    return normV(o && o.variants, p).filter((x) => x.format);
  }, "ask");
  let v = await ask({ image: 2, carousel: 2, video: 2 });
  const cnt = /* @__PURE__ */ __name((k) => v.filter((x) => x.format === k).length, "cnt");
  const miss = {};
  for (const k of FMT_ORDER) if (cnt(k) < 2) miss[k] = 2 - cnt(k);
  if (Object.keys(miss).length) {
    const more = await ask(miss, v.map((x) => x.angle));
    for (const m of more) if (miss[m.format] > 0) {
      v.push(m);
      miss[m.format]--;
    }
  }
  const keep = [];
  for (const k of FMT_ORDER) keep.push(...v.filter((x) => x.format === k).slice(0, 2));
  v = keep;
  if (v.length < 3) v = [...v, ...fallbackCopy(p, env)].slice(0, 6);
  return fmtFix(v);
}
__name(draftCopies, "draftCopies");
async function reviewCopies(env, p, drafts) {
  const sys = `You are a strict senior Meta Ads copy editor and policy reviewer for Nepali. You receive draft ad variants, each tagged with a "format" (image, carousel or video). Score each 1-10 on: hook strength, clarity of the benefit, specificity (facts only), WhatsApp call-to-action, Meta policy safety (no guarantees, no personal-attribute targeting language, no clickbait), fit to its format, and correct formal, polite, professional Nepali. Improve weak lines while keeping every fact true. Output ONLY JSON: {"all":[${FMT_SCHEMA}] (ALL drafts, edited, in the SAME order and with the SAME "format" as the input; never drop or merge one),"best":[three zero-based indexes into "all": the 3 strongest overall, ideally one image + one carousel + one video, with different angles],"notes":"one short Nepali sentence on what you improved"}.
${COPY_POLICY}`;
  const o = await gemJson(env, sys, `${factsOf(p)}

DRAFTS
${JSON.stringify(drafts).slice(0, 8e3)}`, true);
  let all = normV(o && o.all, p);
  if (all.length !== drafts.length) all = drafts.map((x) => ({ ...x }));
  all = all.map((x, i) => ({ ...x, format: drafts[i].format || FMT_ORDER[Math.min(2, Math.floor(i / 2))] }));
  if (all.length < 3) all = [...all, ...fallbackCopy(p, env).map((x, i) => ({ ...x, format: FMT_ORDER[i % 3] }))];
  let best = (o && Array.isArray(o.best) ? o.best : []).map(Number).filter((i, k, a2) => Number.isInteger(i) && i >= 0 && i < all.length && a2.indexOf(i) === k).slice(0, 3);
  for (const f of FMT_ORDER) {
    if (best.length >= 3) break;
    const i = all.findIndex((x, k) => x.format === f && !best.includes(k));
    if (i >= 0) best.push(i);
  }
  for (let i = 0; best.length < 3 && i < all.length; i++) if (!best.includes(i)) best.push(i);
  best.sort((a2, b2) => FMT_ORDER.indexOf(all[a2].format) - FMT_ORDER.indexOf(all[b2].format) || a2 - b2);
  return { copies: best.map((i) => all[i]), all, best, notes: clean(o && o.notes, 200) };
}
__name(reviewCopies, "reviewCopies");
var EDU = { "high_school": [1, 4, 13], "undergrad": [2, 5, 6], "alumni": [3], "grad": [7, 8, 9, 10, 11] };
async function analyzeAudience(env, p, cat, brief) {
  const learned = await getJ(env, "aud", {});
  const demand = cat.map((x) => `${x.id}: ${x.short || x.title} | ${x.category} | sold:${x.soldCopies || "?"}`).join("\n");
  const sys = `You are a Meta Ads audience strategist for StudyNotes (Nepali digital ebooks teaching job skills). Analyse the product and the store data and output ONLY JSON:
{"interests":["<=8 short Meta interest search keywords in English that real buyers follow. Mix: 3-4 CORE intent interests (the exact skill/job this ebook teaches, job seeking, skill courses) + 3-4 ADJACENT interests (related tools, careers, exams, certifications). Each must be a real, specific Meta interest (e.g. 'Microsoft Office','Data entry','Job hunting','Supermarket','Accounting'); never generic ones like 'Facebook','Education','Internet','Shopping'>"],
 "majors":["<=3 Meta fields of study e.g. 'Computer Science','Business Administration','Management'>"],
 "education":["high_school"|"undergrad"|"alumni"|"grad" ... choose the levels whose people would understand the value and can afford it],
 "age_min":18-24,"age_max":30-55,
 "diaspora":true|false (are Nepali people working/living abroad likely buyers of this ebook?),
 "reason":"1-2 short Nepali sentences explaining why this audience will buy"}
Base choices on the product's category, who it is for, outcomes and career relevance, and on what has performed. Never use sensitive attributes (health, religion, politics, finances/debt, race, sexuality). Keep it broad enough for a small daily budget.`;
  const user = `PRODUCT
ID: ${p.id}
Title: ${p.title}
Category: ${p.category}
Tags: ${[].concat(p.tags || []).join(", ")}
Who for: ${[].concat(p.forWho || []).slice(0, 5).join(" | ")}
Career relevance: ${[].concat(p.careerRelevance || []).slice(0, 5).join(" | ")}
Outcomes: ${[].concat(p.learningOutcomes || []).slice(0, 5).join(" | ")}
Price: ${priceOf(p)}

STORE CATALOG (demand signals)
${demand}

LEARNED RESULTS (audience -> spend, conversations)
${JSON.stringify(learned).slice(0, 600)}${brief ? `

STRATEGY BRIEF
${JSON.stringify(brief).slice(0, 1800)}` : ""}`;
  const o = await gemJson(env, sys, user, !!brief) || {};
  const arr = /* @__PURE__ */ __name((x, n) => (Array.isArray(x) ? x : []).map((v) => clean(v, 40)).filter(Boolean).slice(0, n), "arr");
  const edu = [...new Set(arr(o.education, 4).flatMap((k) => EDU[k] || []))];
  return { fallbackKeys: [...[].concat(p.tags || []).slice(0, 4), p.category].map((v) => clean(v, 40)).filter(Boolean), interests: arr(o.interests, 8).length ? arr(o.interests, 8) : [p.category, ...[].concat(p.tags || []).slice(0, 4)].map((v) => clean(v, 40)).filter(Boolean), majors: arr(o.majors, 3), edu: edu.length ? edu : [2, 3, 5, 6, 4], ageMin: Math.max(18, Math.min(24, Number(o.age_min) || Number(env.AGE_MIN || 18))), ageMax: Math.max(30, Math.min(55, Number(o.age_max) || Number(env.AGE_MAX || 45))), diaspora: o.diaspora !== false, reason: clean(o.reason, 220) || "Ebook को विषय र पाठकको शिक्षा/रुचि अनुसार छानिएको।" };
}
__name(analyzeAudience, "analyzeAudience");
var SDBG = [];
var DBGMSG = [];
async function searchIds(env, type, q, extra = {}) {
  try {
    const j = await meta(env, "GET", "search", { type, q, limit: type === "adinterest" ? 8 : 5, ...extra });
    const d = j.data || [];
    if (type !== "adinterest") {
      const ql = String(q || "").toLowerCase();
      const best = d.find((x) => String(x.name).toLowerCase() === ql) || d.find((x) => String(x.name).toLowerCase().includes(ql)) || d[0];
      return best ? [{ id: best.id, name: best.name }] : [];
    }
    const pk = pickInterest(d, q);
    if (!pk) SDBG.push(`"${q}": Meta मा भेटिएन (${d.length} नतिजा)`);
    return [pk].filter(Boolean).map((x) => ({ id: x.id, name: x.name }));
  } catch (e) {
    SDBG.push(`"${q}": ${String(e.message).slice(0, 90)}`);
    return [];
  }
}
__name(searchIds, "searchIds");
var isz = /* @__PURE__ */ __name((x) => Number(x.audience_size_upper_bound || x.audience_size_lower_bound || x.audience_size || 0), "isz");
function pickInterest(list, q) {
  const ql = String(q || "").toLowerCase().trim(), MIN = 15e4, MAX = 3e8;
  const ok = list.filter((x) => x && x.id && x.name && !x.disable_reason);
  const good = ok.filter((x) => {
    const z = isz(x);
    return !z || z >= MIN && z <= MAX;
  });
  const pool = good.length ? good : ok;
  if (!pool.length) return null;
  const score = /* @__PURE__ */ __name((x) => {
    const n = x.name.toLowerCase();
    return (n === ql ? 100 : n.includes(ql) || ql.includes(n) ? 50 : 0) + (isz(x) ? Math.min(20, Math.log10(isz(x))) : 0);
  }, "score");
  return pool.slice().sort((a, b) => score(b) - score(a))[0];
}
__name(pickInterest, "pickInterest");
async function relatedInterests(env, seeds, have) {
  if (!seeds.length) return [];
  try {
    const j = await meta(env, "GET", "search", { type: "adinterestsuggestion", interest_list: JSON.stringify(seeds.slice(0, 3).map((x) => x.name)), limit: 12 });
    return (j.data || []).filter((x) => x && x.id && x.name && !x.disable_reason && !have.find((h) => h.id === x.id) && (!isz(x) || isz(x) >= 15e4 && isz(x) <= 3e8)).slice(0, 3).map((x) => ({ id: x.id, name: x.name }));
  } catch {
    return [];
  }
}
__name(relatedInterests, "relatedInterests");
async function resolveTargets(env, prof) {
  SDBG = [];
  const one = /* @__PURE__ */ __name(async (type, q) => (await searchIds(env, type, q))[0], "one");
  const seq = /* @__PURE__ */ __name(async (arr, type) => {
    const out = [];
    for (let i = 0; i < arr.length; i += 4) out.push(...await Promise.all(arr.slice(i, i + 4).map((q) => one(type, q))));
    return out;
  }, "seq");
  const [ir, mr, expat] = await Promise.all([
    seq(prof.interests, "adinterest"),
    seq(prof.majors, "adeducationmajor"),
    (async () => {
      let e = await env.ADS.get("expat_nepal").catch(() => null);
      e = e ? JSON.parse(e) : null;
      if (!e) {
        try {
          const j = await meta(env, "GET", "search", { type: "adTargetingCategory", class: "behaviors", limit: 1e3 });
          const f = (j.data || []).find((x) => /expat/i.test(x.name) && /nepal/i.test(x.name));
          if (f) {
            e = { id: f.id, name: f.name };
            await env.ADS.put("expat_nepal", JSON.stringify(e), { expirationTtl: 604800 });
          }
        } catch {
        }
      }
      return e;
    })()
  ]);
  const interests = [];
  for (const r of ir) if (r && !interests.find((i) => i.id === r.id)) interests.push(r);
  if (interests.length < 2) {
    const fb = [.../* @__PURE__ */ new Set([...prof.fallbackKeys || [], "Job hunting"])].filter((k) => !prof.interests.includes(k)).slice(0, 6);
    for (const r of await seq(fb, "adinterest")) if (r && !interests.find((i) => i.id === r.id)) interests.push(r);
  }
  for (const r of await relatedInterests(env, interests, interests)) if (interests.length < 10) interests.push(r);
  const good = await validateInterests(env, interests.slice(0, 8));
  return { interests: good, majors: mr.filter(Boolean), expat, dbg: SDBG.slice(0, 4) };
}
__name(resolveTargets, "resolveTargets");
async function validateInterests(env, list) {
  const ok = [];
  for (let i = 0; i < list.length; i += 5) {
    const res = await Promise.all(list.slice(i, i + 5).map(async (it) => {
      try {
        await meta(env, "GET", `${acct(env)}/delivery_estimate`, { targeting_spec: { age_min: 18, age_max: 65, geo_locations: { countries: [env.COUNTRY || "NP"] }, flexible_spec: [{ interests: [{ id: it.id, name: it.name }] }] }, optimization_goal: "CONVERSATIONS" });
        return it;
      } catch (e) {
        SDBG.push(`✗ "${it.name}": ${String(e.message).slice(0, 110)}`);
        return null;
      }
    }));
    ok.push(...res.filter(Boolean));
  }
  return ok;
}
__name(validateInterests, "validateInterests");
function stripInterestIds(t, ids) {
  const sp = JSON.parse(JSON.stringify(t));
  let changed = false;
  sp.flexible_spec = (sp.flexible_spec || []).map((f) => {
    if (!f.interests) return f;
    const k = f.interests.filter((x) => !ids.includes(String(x.id)));
    if (k.length !== f.interests.length) changed = true;
    const o = { ...f };
    if (k.length) o.interests = k;
    else delete o.interests;
    return o;
  }).filter((f) => Object.keys(f).length);
  if (!sp.flexible_spec.length) delete sp.flexible_spec;
  return changed ? sp : null;
}
__name(stripInterestIds, "stripInterestIds");
var DIASPORA = /* @__PURE__ */ __name((env) => String(env.DIASPORA_COUNTRIES || "AE,QA,SA,KW,BH,OM,MY,KR,JP,AU,GB,US,CA,IL").split(",").map((x) => x.trim()).filter(Boolean), "DIASPORA");
function targetingTiers(env, kind, prof, tg2) {
  const base = { age_min: prof.ageMin, age_max: prof.ageMax };
  const flex = /* @__PURE__ */ __name((withEdu, withInt) => {
    const g = {};
    if (withInt && tg2.interests.length) g.interests = tg2.interests;
    if (withEdu && tg2.majors.length) g.education_majors = tg2.majors;
    return Object.keys(g).length ? [g] : void 0;
  }, "flex");
  const build = /* @__PURE__ */ __name((withEdu, withInt, off) => {
    const advOn = !off && kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1";
    const t = { ...advOn ? { age_min: Math.min(25, prof.ageMin), age_max: 65, age_range: [prof.ageMin, prof.ageMax] } : base, geo_locations: { countries: kind === "NP" ? [env.COUNTRY || "NP"] : DIASPORA(env) }, targeting_automation: { advantage_audience: !off && kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1" ? 1 : 0 } };
    if (withEdu && !advOn) t.education_statuses = prof.edu;
    const f = flex(withEdu, withInt);
    const bh = kind === "DIASPORA" && tg2.expat ? [{ id: tg2.expat.id, name: tg2.expat.name }] : null;
    if (f || bh) {
      t.flexible_spec = [];
      if (f) t.flexible_spec.push(f[0]);
      if (bh) t.flexible_spec.push({ behaviors: bh });
    }
    return t;
  }, "build");
  const adv = kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1", mk = /* @__PURE__ */ __name((e, i2, label) => ({ t: build(e, i2), alt: adv ? build(e, i2, true) : void 0, label }), "mk");
  return [mk(true, true, "शिक्षा + रुचि"), mk(false, true, "रुचि मात्र"), mk(true, false, "शिक्षा मात्र"), mk(false, false, "सामान्य")];
}
__name(targetingTiers, "targetingTiers");
async function buildAd(env, p, forcedCopy, cat, pre) {
  const campP = meta(env, "POST", `${acct(env)}/campaigns`, { name: `SN | ${p.id} | ${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}`, objective: "OUTCOME_ENGAGEMENT", status: "PAUSED", special_ad_categories: [], buying_type: "AUCTION", is_adset_budget_sharing_enabled: false });
  campP.catch(() => {
  });
  try {
    return await buildAdInner(env, p, forcedCopy, cat, campP, pre);
  } catch (e) {
    try {
      const c = await campP;
      await meta(env, "POST", c.id, { status: "DELETED" });
    } catch {
    }
    throw e;
  }
}
__name(buildAd, "buildAd");
async function buildAdInner(env, p, forcedCopy, cat, campP, pre) {
  const total = Math.min(Number(env.DAILY_BUDGET || 5), Number(env.MAX_DAILY_BUDGET || 8));
  cat = cat || await catalog(env);
  const imgs = [p.cover, ...(p.preview || {}).pages || []].filter(Boolean).slice(0, 3);
  while (imgs.length < 3) imgs.push(p.cover);
  const upP = Promise.all([...new Set(imgs)].map((u) => uploadImage(env, abs(env, u))));
  upP.catch(() => {
  });
  const [copies, prof] = pre ? [pre.copies, pre.prof] : await Promise.all([forcedCopy || makeCopy(env, p), analyzeAudience(env, p, cat)]);
  const tg2 = pre ? pre.tg : await resolveTargets(env, prof);
  const kinds = prof.diaspora && tg2.expat && total >= 2 * Number(env.META_MIN_SET || 2) ? ["NP", "DIASPORA"] : ["NP"];
  const learned = await getJ(env, "aud", {});
  const lc = /* @__PURE__ */ __name((k) => learned[k] && learned[k].conv > 0 ? learned[k].spend / learned[k].conv : null, "lc");
  const base = Number(env.SPLIT_NP || 0.8);
  let split = kinds.length === 1 ? { NP: 1 } : { NP: base, DIASPORA: 1 - base };
  if (kinds.length === 2 && lc("NP") && lc("DIASPORA") && Math.max(lc("NP"), lc("DIASPORA")) / Math.min(lc("NP"), lc("DIASPORA")) >= 1.5) {
    const w = lc("NP") < lc("DIASPORA") ? "NP" : "DIASPORA";
    split = { NP: w === "NP" ? Math.min(0.9, base + 0.1) : Math.max(0.6, base - 0.2), DIASPORA: w === "NP" ? Math.max(0.1, 1 - base - 0.1) : Math.min(0.4, 1 - base + 0.2) };
  }
  const MINB = Number(env.MIN_SET_BUDGET || 1), dl = {};
  for (const k of kinds) dl[k] = Math.round(total * split[k] * 100) / 100;
  if (kinds.length === 2) {
    const lo = kinds.find((k) => dl[k] < MINB), hi = kinds.find((k) => k !== lo);
    if (lo) {
      dl[hi] = Math.round((dl[hi] - (MINB - dl[lo])) * 100) / 100;
      dl[lo] = MINB;
    }
  }
  const hashes = await upP;
  while (hashes.length < 3) hashes.push(hashes[0]);
  const camp = await campP;
  const cnotes = [], builtTypes = [];
  const uniq = [...new Set(hashes)];
  const assets = pre && pre.assets && pre.assets.length ? pre.assets : copies.map((c, i) => c.format === "carousel" && uniq.length >= 2 ? { type: "carousel", hashes: uniq.slice(0, 5) } : { type: "image", hash: hashes[i] || hashes[0], auto: c.format === "video" ? "video" : "" });
  const crs = await Promise.all(copies.map(async (c, i) => {
    const a = assets[i] || { type: "image", hash: hashes[i] || hashes[0] };
    const mk = /* @__PURE__ */ __name((asset) => meta(env, "POST", `${acct(env)}/adcreatives`, { name: `${p.id} creative ${i + 1} ${asset.type}`, object_story_spec: adSpec(env, c, asset, hashes[0]) }), "mk");
    let cr, used = a.type;
    try {
      cr = await mk(a);
    } catch (e) {
      if (a.type === "image") throw e;
      cnotes.push(`${FMT[a.type]} Creative Meta ले मानेन (${String(e.message).slice(0, 110)}) — Image बनाइयो`);
      used = "image";
      cr = await mk({ type: "image", hash: hashes[i] || hashes[0] });
    }
    if (a.auto === "video") cnotes.push(`Ad ${i + 1}: Video Copy हो तर Video फाइल छैन — Ebook कभर Image सँग जोडियो (Video पठाउनुभयो भने Video बन्छ)`);
    builtTypes[i] = used;
    return cr.id;
  }));
  const notes = [...cnotes];
  DBGMSG = [];
  const built = await Promise.all(kinds.map(async (kind) => {
    const daily = dl[kind];
    let made = null, used = "", skipped = false, applied = null;
    outer: for (const tier of targetingTiers(env, kind, prof, tg2).slice(pre && pre.start && pre.start[kind] || 0)) {
      for (const tt of [tier.t, ...tier.alt ? [tier.alt] : []]) {
        const altTag = tt !== tier.t ? " (Advantage+ बिना)" : "";
        let cur = tt;
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            made = await meta(env, "POST", `${acct(env)}/adsets`, { name: `${p.id} | ${kind === "NP" ? "Nepal" : "Nepali abroad"} | ${tier.label}${altTag}`, campaign_id: camp.id, destination_type: "WHATSAPP", billing_event: "IMPRESSIONS", optimization_goal: "CONVERSATIONS", bid_strategy: "LOWEST_COST_WITHOUT_CAP", daily_budget: String(Math.round(daily * OFFSET(env))), promoted_object: { page_id: env.PAGE_ID, whatsapp_phone_number: env.WA_NUMBER }, targeting: cur, status: "PAUSED" });
            used = tier.label + altTag;
            applied = cur;
            break outer;
          } catch (e) {
            const m = String(e.message);
            const bad = [...m.matchAll(/Interests? with ID (\w+)/gi)].map((x) => x[1]);
            if (bad.length && attempt < 3) {
              const nx = stripInterestIds(cur, bad);
              if (nx) {
                notes.push(`अमान्य Interest हटाइयो (ID ${bad.join(",")})`);
                cur = nx;
                continue;
              }
            }
            if (kind === "DIASPORA" && /budget/i.test(m)) {
              skipped = true;
              notes.push(`DIASPORA: Meta को न्यूनतम बजेट नमिलेकोले विदेश सेट छोडियो (${m.slice(0, 120)})`);
              break outer;
            }
            if (!/target|audience|flexible|education|interest|behavior|geo|age|advantage/i.test(m)) throw e;
            notes.push(`${kind}: "${tier.label}${altTag}" Meta ले मानेन — ${m.slice(0, 140)}`);
            if (!DBGMSG.length) DBGMSG.push(m.slice(0, 900));
            break;
          }
        }
      }
    }
    if (!made && skipped) return null;
    if (!made) throw new Error(`${kind} Audience बनाउन सकिएन`);
    const ids = await Promise.all(copies.map(async (_c, i) => (await meta(env, "POST", `${acct(env)}/ads`, { name: `${p.id} ${kind} ad ${i + 1} ${builtTypes[i]} (${copies[i].angle})`, adset_id: made.id, creative: { creative_id: crs[i] }, status: "PAUSED" })).id));
    const ap = applied || {}, fs0 = (ap.flexible_spec || [])[0] || {};
    return { set: { id: made.id, kind, daily, tier: used, adv: !!(ap.targeting_automation && ap.targeting_automation.advantage_audience), ageR: ap.age_range || [ap.age_min, ap.age_max], hasEdu: !!ap.education_statuses, ints: (fs0.interests || []).map((x) => x.name), majors: (fs0.education_majors || []).map((x) => x.name) }, ids };
  }));
  const okb = built.filter(Boolean);
  if (okb.length < built.length && okb.length === 1) {
    const tot = Object.values(dl).reduce((x, y) => x + y, 0);
    okb[0].set.daily = tot;
    await meta(env, "POST", okb[0].set.id, { daily_budget: String(Math.round(tot * OFFSET(env))) });
  }
  const sets = okb.map((x) => x.set), adIds = okb.flatMap((x) => x.ids);
  const nInt = Math.max(0, ...sets.map((x) => (x.ints || []).length));
  if (!nInt) notes.push("Interest एउटा पनि भेटिएन → Audience फराकिलो (सबै नेपाल) छ। Approve नगर्नुहोस्, ❌ Reject गरी फेरि प्रयास गर्नुहोस्।" + ((tg2.dbg || []).length ? " कारण: " + tg2.dbg.join("; ") : ""));
  else if (nInt < 3) notes.push(`Interest थोरै (${nInt}) मात्र भेटियो` + ((tg2.dbg || []).length ? ": " + tg2.dbg.join("; ") : ""));
  if (DBGMSG.length) await say(env, "🔧 Meta को पूरा त्रुटि (पहिलो अस्वीकृति):\n" + DBGMSG[0]).catch(() => {
  });
  const audience = { sizes: pre && pre.sizes, reason: prof.reason, interests: sets[0].ints || [], majors: tg2.majors.map((x) => x.name), expat: tg2.expat && tg2.expat.name, edu: prof.edu, age: `${prof.ageMin}-${prof.ageMax}`, notes };
  const rec = { id: camp.id, adsetId: sets[0].id, adsets: sets, adIds, productId: p.id, title: p.short || p.title, status: "pending", created: now(), daily: sets.reduce((a, x) => a + x.daily, 0), copies: copies.map((c, i) => ({ ...c, built: builtTypes[i] })), audience };
  await putJ(env, "c:" + camp.id, rec);
  const list = await getJ(env, "list", []);
  list.push(camp.id);
  await putJ(env, "list", list.slice(-30));
  const hist = await getJ(env, "hist", {});
  hist[p.id] = (hist[p.id] || 0) + 1;
  await putJ(env, "hist", hist);
  return rec;
}
__name(buildAdInner, "buildAdInner");
async function previewCard(env, rec, p) {
  const c = rec.copies[0];
  const A = rec.audience || {};
  const caption = `🆕 नयाँ Ad तयार (अहिले PAUSED — खर्च भएको छैन)

📘 ${rec.title} [${rec.productId}]
💰 दैनिक: $${rec.daily} (≈ रु. ${Math.round(rec.daily * USD(env))}) • अधिकतम $${env.MAX_DAILY_BUDGET}
🔀 ${MODE[rec.mode || "r"]}
🧩 Ads: ${rec.copies.map((x) => FMT[x.built || x.format] || "🖼 Image").join(" • ")}
⏳ अवधि: ${endText(rec)}
🎯 Audience: ${(rec.adsets || []).map((x) => (x.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेशमा नेपाली") + " " + x.daily).join(" • ")}
${(() => {
    const s0 = (rec.adsets || [])[0] || {};
    return s0.tier ? `👥 वास्तविक (Meta मा बनेको): ${s0.adv ? "Advantage+ (Meta आफैं फराकिलो खोज्छ; तलका सुझाव मात्र)" : "कडा Audience"} • उमेर ${(s0.ageR || []).join("–")}${s0.hasEdu ? " • शिक्षा चयन" : ""}
🔎 रुचि: ${(s0.ints || A.interests || []).slice(0, 8).join(", ") || "-"}${(s0.majors || []).length ? "\n🎓 विषय: " + s0.majors.join(", ") : ""}` : `👥 ${A.age || ""} वर्ष
🔎 रुचि: ${(A.interests || []).slice(0, 5).join(", ") || "-"}`;
  })()}
💡 ${A.reason || ""}${(A.notes || []).length ? "\n⚠️ " + A.notes.join("; ") : ""}

✍️ Ad १ (${c.angle}):
${c.headline}
${c.primary}`.slice(0, 1e3);
  const body = { chat_id: env.TG_OWNER_CHAT_ID, photo: abs(env, p.cover), caption, ...kb([[{ text: "✅ Approve & Start", callback_data: "ap:" + rec.id }, { text: "❌ Reject", callback_data: "rj:" + rec.id }], [{ text: "🔄 नयाँ Copy", callback_data: "rg:" + rec.id }], ...durRows(rec)]) };
  const r = await tg(env, "sendPhoto", body);
  if (!r.ok) await say(env, caption, kb([[{ text: "✅ Approve & Start", callback_data: "ap:" + rec.id }, { text: "❌ Reject", callback_data: "rj:" + rec.id }], [{ text: "🔄 नयाँ Copy", callback_data: "rg:" + rec.id }], ...durRows(rec)]));
}
__name(previewCard, "previewCard");
var controls = /* @__PURE__ */ __name((rec) => kb([[{ text: "📊 Report", callback_data: "rp:" + rec.id }, rec.status === "active" ? { text: "⏸ Pause", callback_data: "pa:" + rec.id } : { text: "▶️ Resume", callback_data: "rs:" + rec.id }], [{ text: "💰 +20%", callback_data: "up:" + rec.id }, { text: "💰 −20%", callback_data: "dn:" + rec.id }, { text: "💵 बजेट छान्ने", callback_data: "bu:" + rec.id }], [{ text: "🇳🇵/🌍 Audience बाँडफाँड", callback_data: "au:" + rec.id }], [{ text: "⏳ अवधि", callback_data: "dp:" + rec.id }, { text: "➕ साथमा अर्को Ad", callback_data: "na:0" }, { text: "⛔ Stop", callback_data: "st:" + rec.id }]]), "controls");
async function setStatus(env, rec, status) {
  await meta(env, "POST", rec.id, { status });
  for (const a of rec.adsets || [{ id: rec.adsetId }]) {
    if (status === "ACTIVE" && a.off) continue;
    await meta(env, "POST", a.id, { status });
  }
  for (const a of rec.adIds) {
    if (status === "ACTIVE" && (rec.pausedAds || []).includes(a)) continue;
    await meta(env, "POST", a, { status });
  }
}
__name(setStatus, "setStatus");
async function newAd(env, forced, opts = {}) {
  if (env.ADFLOW) {
    await say(env, `⏳ Ad तयार गर्दैछु। गहिरो विश्लेषण, Copy जाँच र Meta मा पुनः-जाँचसहित २–३ मिनेट लाग्छ। हरेक चरणको जानकारी यहीँ आउँछ। 🙏`);
    await env.ADFLOW.create({ params: { forced: forced || "auto", opts } });
    return;
  }
  return newAdInline(env, forced, opts);
}
__name(newAd, "newAd");
async function newAdInline(env, forced, opts = {}) {
  const cat = await catalog(env);
  if (!cat.length) return say(env, "⚠️ Website बाट Ebook सूची पाइएन।");
  const p = await pickProduct(env, cat, forced === "auto" ? void 0 : forced);
  await say(env, `⏳ ${p.short || p.title} को लागि Ad तयार गर्दैछु…`);
  const rec = await buildAd(opts.budget ? { ...env, DAILY_BUDGET: String(opts.budget) } : env, p, null, cat);
  rec.mode = opts.mode || "r";
  rec.days = opts.days ?? Number(env.ROTATE_DAYS || 10);
  await putJ(env, "c:" + rec.id, rec);
  await previewCard(env, rec, p);
}
__name(newAdInline, "newAdInline");
async function insights(env, id, preset) {
  const j = await meta(env, "GET", `${id}/insights`, { fields: "spend,impressions,reach,clicks,actions", date_preset: preset });
  const d = (j.data || [])[0] || {};
  const conv = Number(((d.actions || []).find((a) => /messaging_conversation_started/.test(a.action_type)) || {}).value || 0);
  const spend = Number(d.spend || 0);
  return { spend, impressions: Number(d.impressions || 0), reach: Number(d.reach || 0), clicks: Number(d.clicks || 0), conv, cpc: conv ? Math.round(spend / conv * 100) / 100 : null };
}
__name(insights, "insights");
async function reportText(env, rec) {
  const t = await insights(env, rec.id, "today").catch(() => null), l = await insights(env, rec.id, "maximum").catch(() => null);
  const line = /* @__PURE__ */ __name((n, x) => x ? `${n}: 💸 ${x.spend} • 👁 ${x.impressions} • 🖱 ${x.clicks} • 💬 ${x.conv}${x.cpc ? ` • प्रति सन्देश ${x.cpc}` : ""}` : `${n}: डाटा आएको छैन`, "line");
  let per = "";
  const learn = await getJ(env, "aud", {});
  for (const a of rec.adsets || []) {
    const x = await insights(env, a.id, "maximum").catch(() => null);
    if (x) {
      per += `
   ${a.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश"}: 💸 ${x.spend} • 💬 ${x.conv}${x.cpc ? ` • प्रति सन्देश ${x.cpc}` : ""}`;
      learn[a.kind] = learn[a.kind] || { spend: 0, conv: 0, seen: {} };
      learn[a.kind].seen = learn[a.kind].seen || {};
      const prev = learn[a.kind].seen[a.id] || { spend: 0, conv: 0 };
      learn[a.kind].spend += x.spend - prev.spend;
      learn[a.kind].conv += x.conv - prev.conv;
      learn[a.kind].seen[a.id] = { spend: x.spend, conv: x.conv };
    }
  }
  await putJ(env, "aud", learn);
  return `📘 ${rec.title} [${rec.productId}] — ${rec.status}
${line("आज", t)}
${line("कुल", l)}${per ? "\n🎯 Audience अनुसार:" + per : ""}`;
}
__name(reportText, "reportText");
function advice(env, rec, l) {
  if (!l) return "";
  if (l.spend >= rec.daily * Number(env.WASTE_LIMIT_DAYS || 3) && l.conv === 0) return "⚠️ सुझाव: धेरै खर्च भयो, एउटा पनि सन्देश आएन → Pause गरेर नयाँ Ad बनाउनुहोस्।";
  if (l.conv >= 5 && l.cpc && l.cpc <= rec.daily / 4) return "🚀 सुझाव: राम्रो चलिरहेको छ → बजेट +20% गर्न सकिन्छ।";
  if (l.impressions > 1500 && l.clicks / Math.max(1, l.impressions) < 5e-3) return "💡 सुझाव: Click कम छ → नयाँ Copy/फोटोसहित नयाँ Ad बनाउनुहोस्।";
  return "";
}
__name(advice, "advice");
async function onCallback(env, cb) {
  const [act, id, x] = String(cb.data).split(":");
  await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  if (act === "na") return productPicker(env);
  if (act === "zx") return say(env, "👍 रद्द गरियो।");
  if (act === "ke") return say(env, "👍 ठीक छ — Ad जस्तो छ त्यस्तै चलिरहन्छ।");
  if (act === "zc") return cleanRun(env);
  if (["xt", "xr", "xd", "xk", "xu", "xs", "xc", "xg", "xo"].includes(act)) return onSel(env, cb, act, id, x);
  if (act === "cf") {
    const c = { ...env._cfg, [{ rot: "rot", days: "days", bud: "budget", cap: "cap", spl: "split" }[id]]: Number(x) };
    if (c.budget > c.cap) {
      if (id === "cap") c.budget = c.cap;
      else c.cap = c.budget;
    }
    await putJ(env, "cfg", c);
    return settingsCard({ ...env, _cfg: c });
  }
  if (act === "np") {
    const ar0 = await activeRecs(env);
    if (!ar0.length) return newAd(env, id, { mode: "r" });
    const canAdd = ar0.some((r) => id === "auto" || r.productId === id);
    return say(env, "अहिले अर्को Ad चलिरहेको छ। नयाँ Ad कसरी चलाउने?", kb([[{ text: "🔁 पुरानो रोकेर यही चलाउने", callback_data: `nm:${id}:r` }], [{ text: "🔀 साथसाथै — उही कुल बजेट बाँडेर", callback_data: `nm:${id}:s` }], [{ text: "💵 साथसाथै — यसको छुट्टै बजेट", callback_data: `nm:${id}:x` }], ...canAdd ? [[{ text: "🧩 चलिरहेको Ad Set मा थप्ने (Meta ले आफैं बाँड्छ)", callback_data: `nm:${id}:a` }]] : []]));
  }
  if (act === "nm") {
    if (x === "a") {
      const tgt = (await activeRecs(env)).find((r) => id === "auto" || r.productId === id);
      if (!tgt) return say(env, "ℹ️ यो Ebook को चलिरहेको Ad भेटिएन।");
      if (!env.ADFLOW) return say(env, "⚠️ Workflow जडान भेटिएन।");
      await say(env, `🧩 ${tgt.title} को चलिरहेको Ad Set मा नयाँ Ad थप्दैछु। बजेट उही रहन्छ — Meta ले आफैं बाँड्छ।`);
      return newAd(env, tgt.productId, { mode: "a", addTo: tgt.id });
    }
    if (x === "x") return say(env, "यो Ad को दैनिक बजेट कति राख्ने? (पहिलेकाले आफ्नो बजेट कायमै पाउँछन्)", kb([[2, 3.5, 5, 7, 10].filter((v) => v <= Number(env.MAX_DAILY_BUDGET)).map((v) => ({ text: `$${v} ≈ रु.${Math.round(v * USD(env))}`, callback_data: `nx:${id}:${v}` }))]));
    return newAd(env, id, { mode: x });
  }
  if (act === "nx") return newAd(env, id, { mode: "x", budget: Number(x) });
  const rec = await getJ(env, "c:" + id);
  if (!rec) return say(env, "❓ यो Campaign भेटिएन।");
  try {
    if (act === "ap") {
      if (rec.status !== "pending" && rec.status !== "paused") return say(env, "ℹ️ पहिले नै प्रक्रिया भइसकेको छ।");
      const mode = rec.mode || "r";
      let note = "";
      if (mode === "r") {
        const st = await exclusive(env, rec);
        if (st.length) note = "\n⏸ पहिलेको Ad रोकियो: " + st.join(", ");
      } else if (mode === "s") note = await shareBudget(env, rec);
      await setStatus(env, rec, "ACTIVE");
      rec.status = "active";
      rec.started = now();
      await putJ(env, "c:" + id, rec);
      const run = (await activeRecs(env)).reduce((a, r) => a + r.daily, 0);
      return say(env, `✅ Ad सुरु भयो — Meta को Review (सामान्यतया केही घण्टा) पछि देखिन थाल्छ।
📘 ${rec.title}
💰 यसको दैनिक ${money(env, rec.daily)}
⏳ अवधि: ${endText(rec)}${note}
📈 अहिले चलिरहेका सबै Ad को कुल दैनिक: ${money(env, Math.round(run * 100) / 100)}`, controls(rec));
    }
    if (act === "rj") {
      await meta(env, "POST", rec.id, { status: "DELETED" }).catch(() => {
      });
      rec.status = "rejected";
      await putJ(env, "c:" + id, rec);
      return say(env, "❌ Reject गरियो — कुनै खर्च भएन।", kb([[{ text: "➕ अर्को Ad", callback_data: "na:0" }]]));
    }
    if (act === "rg") {
      const cat = await catalog(env);
      const p = cat.find((x2) => x2.id === rec.productId);
      if (!p) return say(env, "❓ Ebook भेटिएन।");
      await meta(env, "POST", rec.id, { status: "DELETED" }).catch(() => {
      });
      rec.status = "rejected";
      await putJ(env, "c:" + id, rec);
      if (env.ADFLOW) return newAd(env, rec.productId, { mode: rec.mode, days: rec.days });
      const nr = await buildAd(env, p, null, cat);
      return previewCard(env, nr, p);
    }
    if (act === "pa") {
      await setStatus(env, rec, "PAUSED");
      rec.status = "paused";
      await putJ(env, "c:" + id, rec);
      return say(env, `⏸ Pause गरियो: ${rec.title}`, controls(rec));
    }
    if (act === "rs") {
      if ((rec.mode || "r") === "r") await exclusive(env, rec);
      await setStatus(env, rec, "ACTIVE");
      rec.status = "active";
      await putJ(env, "c:" + id, rec);
      return say(env, `▶️ फेरि सुरु: ${rec.title}`, controls(rec));
    }
    if (act === "st") {
      await setStatus(env, rec, "ARCHIVED").catch(async () => setStatus(env, rec, "PAUSED"));
      rec.status = "stopped";
      await putJ(env, "c:" + id, rec);
      return say(env, `⛔ पूर्ण रूपमा रोकियो: ${rec.title}`, kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]]));
    }
    if (act === "up" || act === "dn") {
      const nd = Math.min(Number(env.MAX_DAILY_BUDGET), Math.max(Number(env.MIN_SET_BUDGET || 1), Math.round(rec.daily * (act === "up" ? 1.2 : 0.8) * 100) / 100));
      if (act === "up" && nd === rec.daily) return say(env, `⚠️ अधिकतम सीमा ($${env.MAX_DAILY_BUDGET}) पुगिसक्यो। ⚙️ Settings बाट सीमा बढाउन सकिन्छ।`, controls(rec));
      await rescale(env, rec, nd);
      await putJ(env, "c:" + id, rec);
      return say(env, `💰 दैनिक बजेट अब ${money(env, rec.daily)}`, controls(rec));
    }
    if (act === "dp") return say(env, `⏳ ${rec.title} कति दिन चलाउने? (अहिले: ${endText(rec)})`, kb(durRows(rec)));
    if (act === "du") {
      rec.days = Number(x);
      await putJ(env, "c:" + id, rec);
      return say(env, `⏳ ${rec.title}: ${endText(rec)}`, rec.status === "pending" ? void 0 : controls(rec));
    }
    if (act === "bu") return say(env, `💵 ${rec.title} को दैनिक बजेट छान्नुहोस् (अहिले ${money(env, rec.daily)}):`, kb([[1.5, 2, 3, 3.5, 4, 5, 7, 10, 15].filter((v) => v <= Number(env.MAX_DAILY_BUDGET)).map((v) => ({ text: "$" + v, callback_data: `bs:${rec.id}:${v}` }))]));
    if (act === "bs") {
      const v = Number(x);
      if (v > Number(env.MAX_DAILY_BUDGET)) return say(env, `⚠️ सीमा ($${env.MAX_DAILY_BUDGET}) भन्दा बढी भयो — ⚙️ Settings बाट सीमा बढाउनुहोस्।`);
      await rescale(env, rec, v);
      await putJ(env, "c:" + id, rec);
      return say(env, `💰 दैनिक बजेट अब ${money(env, rec.daily)}`, controls(rec));
    }
    if (act === "au") return say(env, `🇳🇵/🌍 ${rec.title} को Audience बाँडफाँड छान्नुहोस्:`, kb([[{ text: "80/20", callback_data: `sl:${rec.id}:0.8` }, { text: "70/30", callback_data: `sl:${rec.id}:0.7` }, { text: "60/40", callback_data: `sl:${rec.id}:0.6` }, { text: "🇳🇵 नेपाल मात्र", callback_data: `sl:${rec.id}:1` }]]));
    if (act === "sl") {
      const sets = rec.adsets || [];
      const np = sets.find((a) => a.kind === "NP"), di = sets.find((a) => a.kind !== "NP");
      if (!np || !di) return say(env, "ℹ️ यो Campaign मा एउटै Audience मात्र छ।", controls(rec));
      const sh = Number(x), MIN = Number(env.MIN_SET_BUDGET || 1), total = sets.filter((a) => !a.off).reduce((a, b) => a + b.daily, 0) || rec.daily;
      if (sh >= 1) {
        di.off = true;
        await meta(env, "POST", di.id, { status: "PAUSED" });
        np.daily = total;
        await meta(env, "POST", np.id, { daily_budget: String(Math.round(total * OFFSET(env))) });
      } else {
        di.daily = Math.max(MIN, Math.round(total * (1 - sh) * 100) / 100);
        np.daily = Math.round((total - di.daily) * 100) / 100;
        if (di.off) {
          di.off = false;
          await meta(env, "POST", di.id, { status: rec.status === "active" ? "ACTIVE" : "PAUSED" });
        }
        await meta(env, "POST", di.id, { daily_budget: String(Math.round(di.daily * OFFSET(env))) });
        await meta(env, "POST", np.id, { daily_budget: String(Math.round(np.daily * OFFSET(env))) });
      }
      rec.daily = Math.round(sets.filter((a) => !a.off).reduce((a, b) => a + b.daily, 0) * 100) / 100;
      await putJ(env, "c:" + id, rec);
      return say(env, sh >= 1 ? `🇳🇵 अब नेपाल मात्र: $${np.daily}` : `✅ बाँडफाँड: 🇳🇵 $${np.daily} • 🌍 $${di.daily}`, controls(rec));
    }
    if (act === "ay" || act === "an") {
      const pd = rec.addPend;
      if (!pd || !(pd.ids || []).length) return say(env, "ℹ️ Approve गर्नुपर्ने नयाँ Ad भेटिएन (पहिले नै प्रक्रिया भइसकेको हुनसक्छ)।");
      if (act === "ay") {
        for (const a of pd.ids) await meta(env, "POST", a, { status: "ACTIVE" });
        rec.adIds = [...rec.adIds, ...pd.ids];
        rec.copies = [...rec.copies || [], ...pd.copies || []];
        rec.addPend = null;
        await putJ(env, "c:" + id, rec);
        return say(env, `✅ ${pd.ids.length} वटा नयाँ Ad चालु भयो (Meta Review पछि देखिन्छ)।\n📘 ${rec.title}\n💰 बजेट उही: ${money(env, rec.daily)} — Meta ले आफैं बाँड्छ। कमजोर Ad भए रोक्ने सुझाव आउनेछ।`, controls(rec));
      }
      for (const a of pd.ids) await meta(env, "POST", a, { status: "DELETED" }).catch(() => {
      });
      rec.addPend = null;
      await putJ(env, "c:" + id, rec);
      return say(env, "❌ नयाँ Ad हटाइयो — पुरानो Ad जस्ताको तस्तै चलिरहेको छ।", controls(rec));
    }
    if (act === "wp" || act === "wr") {
      if (!(rec.adIds || []).includes(x)) return say(env, "❓ यो Ad भेटिएन।");
      const ps = rec.pausedAds = rec.pausedAds || [];
      if (act === "wp") {
        await meta(env, "POST", x, { status: "PAUSED" });
        if (!ps.includes(x)) ps.push(x);
        await putJ(env, "c:" + id, rec);
        return say(env, `⏸ यो Ad रोकियो (OFF): ${rec.title}`, kb([[{ text: "▶️ फेरि चालु गर्ने (ON)", callback_data: `wr:${rec.id}:${x}` }]]));
      }
      await meta(env, "POST", x, { status: "ACTIVE" });
      rec.pausedAds = ps.filter((a) => a !== x);
      await putJ(env, "c:" + id, rec);
      return say(env, `▶️ यो Ad फेरि चालु भयो (ON): ${rec.title}`, kb([[{ text: "⏸ फेरि रोक्ने (OFF)", callback_data: `wp:${rec.id}:${x}` }]]));
    }
    if (act === "rp") {
      const l = await insights(env, rec.id, "maximum").catch(() => null);
      return say(env, await reportText(env, rec) + (advice(env, rec, l) ? "\n\n" + advice(env, rec, l) : ""), controls(rec));
    }
  } catch (e) {
    if (e && e.needOff) {
      const r0 = e.rec || rec;
      return say(env, `⚠️ ${r0.title}: बजेट $${e.nd} मा दुई Audience (🇳🇵 + 🌍) चलाउन सकिँदैन — Meta को न्यूनतम $${env.MIN_SET_BUDGET || 1} प्रत्येक चाहिन्छ। केही परिवर्तन गरिएको छैन।
सुझाव: 🌍 विदेश Audience बन्द (OFF) गर्ने वा बजेट बढाउने।`, kb([[{ text: "🌍 विदेश बन्द गर्ने (OFF) — 🇳🇵 मात्र", callback_data: `sl:${r0.id}:1` }], [{ text: "💵 बजेट छान्ने", callback_data: `bu:${r0.id}` }]]));
    }
    return say(env, `❗ Meta त्रुटि: ${String(e.message || e).slice(0, 500)}`);
  }
}
__name(onCallback, "onCallback");
async function bulk(env, to) {
  const list = await getJ(env, "list", []);
  let n = 0;
  for (const id of list) {
    const rec = await getJ(env, "c:" + id);
    if (!rec) continue;
    try {
      if (to === "PAUSED" && rec.status === "active") {
        await setStatus(env, rec, "PAUSED");
        rec.status = "paused";
        n++;
      } else if (to === "ACTIVE" && rec.status === "paused") {
        await setStatus(env, rec, "ACTIVE");
        rec.status = "active";
        n++;
      } else if (to === "ARCHIVED" && ["active", "paused", "pending"].includes(rec.status)) {
        await setStatus(env, rec, "PAUSED");
        rec.status = "stopped";
        n++;
      }
      await putJ(env, "c:" + id, rec);
    } catch (e) {
      await say(env, `❗ ${rec.title}: ${String(e.message).slice(0, 200)}`);
    }
  }
  return say(env, `${to === "PAUSED" ? "⏸ Pause" : to === "ACTIVE" ? "▶️ Resume" : "⛔ Stop"} — ${n} वटा Campaign`);
}
__name(bulk, "bulk");
async function listCampaigns(env) {
  const list = await getJ(env, "list", []);
  const recs = [];
  for (const id of list.slice(-8)) {
    const r = await getJ(env, "c:" + id);
    if (r && r.status !== "rejected" && r.status !== "stopped") recs.push(r);
  }
  if (!recs.length) return say(env, "📋 अहिले कुनै Campaign छैन।", kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]]));
  for (const r of recs) await say(env, `📘 ${r.title} [${r.productId}]
स्थिति: ${r.status} • दैनिक ${r.daily}`, controls(r));
}
__name(listCampaigns, "listCampaigns");
async function optimize(env, rec, sugg) {
  if ((now() - (rec.started || rec.created)) / 864e5 < Number(env.OPT_MIN_DAYS || 3)) return [];
  if (rec.lastOpt && now() - rec.lastOpt < 20 * 36e5) return [];
  const j = await meta(env, "GET", `${rec.id}/insights`, { fields: "ad_id,ad_name,adset_id,spend,actions", level: "ad", date_preset: "maximum", limit: 50 });
  const rows = (j.data || []).map((d) => ({ ad: d.ad_id, name: d.ad_name || d.ad_id, set: d.adset_id, spend: Number(d.spend || 0), conv: Number(((d.actions || []).find((a) => /messaging_conversation_started/.test(a.action_type)) || {}).value || 0) }));
  if (rows.reduce((a, r) => a + r.conv, 0) < Number(env.OPT_MIN_CONV || 5)) return [];
  const cost = /* @__PURE__ */ __name((r) => r.conv ? r.spend / r.conv : Infinity, "cost"), f2 = /* @__PURE__ */ __name((x) => (Math.round(x * 100) / 100).toFixed(2), "f2"), msgs = [], paused = rec.pausedAds = rec.pausedAds || [];
  for (const s of rec.adsets || []) {
    const live = rows.filter((r) => r.set === s.id && !paused.includes(r.ad));
    if (live.length < 2) continue;
    const best = Math.min(...live.map(cost));
    if (best === Infinity) continue;
    const weak = live.filter((r) => r.spend >= Number(env.OPT_AD_MIN_SPEND || 1) && (r.conv === 0 || cost(r) >= 2.5 * best)).reduce((m, r) => !m || cost(r) > cost(m) ? r : m, null);
    if (!weak) continue;
    const sg = rec.sugAds = rec.sugAds || {};
    if (sg[weak.ad] && now() - sg[weak.ad] < 2 * 864e5) continue;
    sg[weak.ad] = now();
    msgs.push(`💡 सुझाव — कमजोर Ad (${s.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश"}): ${weak.name}
   $${f2(weak.spend)} खर्च → ${weak.conv} conversation (सबैभन्दा राम्रोको प्रति conversation $${f2(best)})`);
    if (sugg) sugg.push({ text: `💡 सुझाव: यो Ad रोक्ने? (आफैं रोकिएको छैन)
📘 ${rec.title}
${weak.name}
$${f2(weak.spend)} खर्च → ${weak.conv} conversation`, kb: kb([[{ text: "⏸ यो Ad रोक्ने (OFF)", callback_data: `wp:${rec.id}:${weak.ad}` }, { text: "✖️ चलिरहन दिने", callback_data: "ke:0" }]]) });
  }
  if ((rec.adsets || []).length === 2 && !(rec.adsets || []).some((x) => x.off)) {
    const agg = /* @__PURE__ */ __name((s) => {
      const r = rows.filter((x) => x.set === s.id);
      const sp = r.reduce((a2, x) => a2 + x.spend, 0), cv = r.reduce((a2, x) => a2 + x.conv, 0);
      return { sp, cv, c: cv ? sp / cv : Infinity };
    }, "agg");
    const [A, B] = rec.adsets, a = agg(A), b = agg(B), MIN = Number(env.MIN_SET_BUDGET || 1), minC = Number(env.OPT_SET_MIN_CONV || 3);
    if (a.cv >= minC && b.cv >= minC && Math.max(a.c, b.c) / Math.min(a.c, b.c) >= 1.5) {
      const [win, lose] = a.c < b.c ? [A, B] : [B, A], total = A.daily + B.daily, step = Math.round(total * 0.1 * 100) / 100;
      const nl = Math.max(MIN, Math.round((lose.daily - step) * 100) / 100), nw = Math.round((total - nl) * 100) / 100, np = (win.kind === "NP" ? nw : nl) / total;
      if (nl < lose.daily && np >= 0.6 && np <= 0.9) {
        await meta(env, "POST", win.id, { daily_budget: String(Math.round(nw * OFFSET(env))) });
        await meta(env, "POST", lose.id, { daily_budget: String(Math.round(nl * OFFSET(env))) });
        const nm = /* @__PURE__ */ __name((x) => x.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश", "nm");
        msgs.push(`💰 बजेट सारियो: ${nm(lose)} $${f2(lose.daily)} → $${f2(nl)} • ${nm(win)} $${f2(win.daily)} → $${f2(nw)}
   (${nm(win)} को conversation $${f2(Math.min(a.c, b.c))}, ${nm(lose)} को $${f2(Math.max(a.c, b.c))})`);
        win.daily = nw;
        lose.daily = nl;
      }
    }
  }
  rec.lastOpt = now();
  return msgs;
}
__name(optimize, "optimize");
var DUR = [3, 5, 7, 10, 14, 30, 0];
var durRows = /* @__PURE__ */ __name((rec) => [DUR.slice(0, 4), DUR.slice(4)].map((r) => r.map((d) => ({ text: (rec.days === d ? "✅ " : "") + (d ? d + " दिन" : "♾ सधैं"), callback_data: `du:${rec.id}:${d}` }))), "durRows");
var endText = /* @__PURE__ */ __name((rec) => {
  const d = rec.days;
  if (!d) return "सीमा नहुने (तपाईंले रोकेसम्म)";
  if (!rec.started) return `${d} दिन (Approve गरेको दिनदेखि)`;
  const e = new Date(rec.started + d * 864e5 + 207e5).toISOString().slice(0, 10);
  return `${d} दिन (अन्त्य ${e})`;
}, "endText");
async function sizeOf(env, t) {
  try {
    const j = await meta(env, "GET", `${acct(env)}/delivery_estimate`, { targeting_spec: t, optimization_goal: "CONVERSATIONS" });
    const d = (j.data || [])[0] || {};
    return Number(d.estimate_mau_lower_bound || d.estimate_mau || d.estimate_mau_upper_bound || 0) || null;
  } catch {
    return null;
  }
}
__name(sizeOf, "sizeOf");
async function chooseTiers(env, prof, tg2, kinds) {
  const start = {}, sizes = {};
  await Promise.all(kinds.map(async (kind) => {
    const tiers = targetingTiers(env, kind, prof, tg2), min = Number(kind === "NP" ? env.MIN_AUD_NP || 2e5 : env.MIN_AUD_DIA || 5e4);
    let pick = -1, best = null;
    if (kind === "NP" && tiers[0].alt && tg2.interests.length) {
      start[kind] = 0;
      const sz = await sizeOf(env, tiers[1].alt) || await sizeOf(env, tiers[0].alt);
      if (sz) sizes[kind] = sz;
      return;
    }
    for (let i = 0; i < tiers.length; i++) {
      const sz = await sizeOf(env, tiers[i].alt || tiers[i].t);
      if (sz === null) continue;
      if (sz >= min) {
        pick = i;
        sizes[kind] = sz;
        break;
      }
      if (!best || sz > best.sz) best = { i, sz };
    }
    if (pick < 0 && best) {
      pick = best.i;
      sizes[kind] = best.sz;
    }
    start[kind] = Math.max(0, pick);
  }));
  return { start, sizes };
}
__name(chooseTiers, "chooseTiers");
async function verifyBuild(env, rec) {
  const ok = [], bad = [];
  try {
    const sets = (await meta(env, "GET", `${rec.id}/adsets`, { fields: "id,daily_budget,destination_type,optimization_goal,promoted_object,issues_info", limit: 20 })).data || [];
    const ads = (await meta(env, "GET", `${rec.id}/ads`, { fields: "id,effective_status,issues_info,creative{id}", limit: 50 })).data || [];
    sets.length === rec.adsets.length ? ok.push(`${sets.length} Audience Ad Set`) : bad.push(`Ad Set ${sets.length}/${rec.adsets.length} मात्र भेटियो`);
    ads.length === rec.adIds.length ? ok.push(`${ads.length} Ad`) : bad.push(`Ad ${ads.length}/${rec.adIds.length} मात्र भेटियो`);
    const wa = sets.every((x) => x.destination_type === "WHATSAPP" && x.optimization_goal === "CONVERSATIONS");
    wa ? ok.push("WhatsApp Conversations लक्ष्य") : bad.push("WhatsApp/Conversations लक्ष्य मिलेन");
    const phone = sets.every((x) => String((x.promoted_object || {}).whatsapp_phone_number || "").replace(/\D/g, "").endsWith(String(env.WA_NUMBER).replace(/\D/g, "").slice(-9)));
    phone ? ok.push("WhatsApp नम्बर जोडिएको") : bad.push("WhatsApp नम्बर पुष्टि भएन");
    const tot = sets.reduce((a, x) => a + Number(x.daily_budget || 0), 0) / OFFSET(env);
    Math.abs(tot - rec.daily) < 0.05 ? ok.push(`कुल बजेट $${rec.daily}`) : bad.push(`बजेट $${tot} (अपेक्षित $${rec.daily})`);
    ads.every((a) => a.creative && a.creative.id) ? ok.push("सबै Ad मा Creative जोडिएको") : bad.push("केही Ad मा Creative छैन");
    const iss = [...sets, ...ads].filter((x) => (x.issues_info || []).length);
    iss.length ? bad.push(`Meta ले ${iss.length} ठाउँमा समस्या देखायो: ${String((iss[0].issues_info[0] || {}).error_summary || "").slice(0, 120)}`) : ok.push("Meta ले कुनै समस्या देखाएन");
    try {
      const pv = await meta(env, "GET", `${rec.adIds[0]}/previews`, { ad_format: "MOBILE_FEED_STANDARD" });
      (pv.data || [])[0] ? ok.push("Ad Preview बन्छ") : bad.push("Ad Preview पाइएन");
    } catch (e) {
      bad.push("Preview त्रुटि: " + String(e.message).slice(0, 100));
    }
  } catch (e) {
    bad.push("जाँच गर्न सकिएन: " + String(e.message).slice(0, 120));
  }
  return { ok, bad };
}
__name(verifyBuild, "verifyBuild");
var fmtN = /* @__PURE__ */ __name((n) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n), "fmtN");
function adSpec(env, c, a, coverHash) {
  const link = "https://api.whatsapp.com/send";
  const cta = { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } };
  const wm = { type: "VISUAL_EDITOR", version: 2, landing_screen_type: "welcome_message", media_type: "text", text_format: { customer_action_type: "autofill_message", message: { text: "नमस्ते! StudyNotes मा स्वागत छ 🙏 तलको सन्देश पठाउनुहोस्, हामी शीघ्र जानकारी दिनेछौं।", autofill_message: { content: c.autofill } } } };
  if (a.type === "carousel") {
    return { page_id: env.PAGE_ID, link_data: { message: c.primary, link, child_attachments: a.hashes.slice(0, 10).map((h) => ({ link, image_hash: h, name: c.headline, description: c.desc, call_to_action: cta })), multi_share_end_card: false, multi_share_optimized: false, page_welcome_message: wm } };
  }
  if (a.type === "video") {
    return { page_id: env.PAGE_ID, video_data: { video_id: a.videoId, image_hash: a.thumbHash || coverHash, message: c.primary, title: c.headline, link_description: c.desc, call_to_action: cta, page_welcome_message: wm } };
  }
  return { page_id: env.PAGE_ID, link_data: { name: c.headline, message: c.primary, description: c.desc, image_hash: a.hash, link, call_to_action: cta, page_welcome_message: wm } };
}
__name(adSpec, "adSpec");
function selText(pre) {
  const all = pre.rv.all, best = pre.rv.best, sel = pre.sel || [];
  const nm = /* @__PURE__ */ __name((l) => l.length ? l.map((i) => NUM[i] + FMT[all[i].format].split(" ")[0]).join(" ") : "—", "nm");
  return `🎛 Ad Copy छनोट

⭐ सिफारिस (Editor): ${nm(best)}
✅ अहिले छानिएको: ${nm(sel)}

• नम्बर थिचेर छान्न/हटाउन सकिन्छ (१–३ वटा)
• 🖼/🎠/🎬 Only = त्यही प्रकारका Ad मात्र बन्छ • 🎯 All Ads = Image + Carousel + Video एक-एक (सिफारिस भएको)
• ⭐ Recommended = Editor को ३ वटा • 🎲 Random = Image/Carousel/Video बाट एक-एक अनियमित
• ✅ OK थिचेपछि Audience खोज्ने र Meta मा Ad बन्ने काम सुरु हुन्छ
• आफ्नै Image/Carousel/Video प्रयोग गर्न 📤 थिच्नुहोस्

ℹ️ यहाँ Carousel Copy छानेमा Ebook को कभर र Preview पाना राखेर Carousel बन्छ; Video Copy छानेमा Video फाइल नभएसम्म Ebook कभर Image सँग जोडिन्छ।`;
}
__name(selText, "selText");
function selKb(token, pre) {
  const all = pre.rv.all, sel = pre.sel || [];
  const btn = /* @__PURE__ */ __name((i) => ({ text: `${sel.includes(i) ? "✅ " : ""}${NUM[i]} ${FMT[all[i].format].split(" ")[0]}`, callback_data: `xt:${token}:${i}` }), "btn");
  const idx = all.map((_, i) => i);
  return kb([
    idx.slice(0, 3).map(btn),
    idx.slice(3, 6).map(btn),
    [{ text: "🖼 Image Ad Only", callback_data: `xo:${token}:i` }, { text: "🎠 Carousel Ad Only", callback_data: `xo:${token}:c` }],
    [{ text: "🎬 Video Ad Only", callback_data: `xo:${token}:v` }, { text: "🎯 All Ads", callback_data: `xo:${token}:a` }],
    [{ text: "⭐ Recommended", callback_data: `xr:${token}` }, { text: "🎲 Random", callback_data: `xd:${token}` }],
    [{ text: "✅ OK — यी छानेर अगाडि बढ्ने", callback_data: `xk:${token}` }],
    [{ text: "📤 आफ्नै Image/Carousel/Video पठाउने", callback_data: `xu:${token}` }]
  ]);
}
__name(selKb, "selKb");
async function showSelection(env, token, pre) {
  const all = pre.rv.all, best = pre.rv.best;
  const one = /* @__PURE__ */ __name((i) => `${NUM[i]} ${FMT[all[i].format]}${best.includes(i) ? " ⭐ सिफारिस" : ""} • ${all[i].angle}
📝 ${all[i].headline}
${all[i].primary}`, "one");
  const sep = "\n\n────────\n\n";
  const chunks = [];
  let cur = "";
  for (let i = 0; i < all.length; i++) {
    const t = one(i);
    if (cur && (cur + sep + t).length > 3700) {
      chunks.push(cur);
      cur = t;
    } else cur = cur ? cur + sep + t : t;
  }
  if (cur) chunks.push(cur);
  await say(env, `🧐 ३/६ Editor ले ${all.length} वटै Copy जाँचेर सुधार्‍यो।${pre.rv.notes ? "\n📝 " + pre.rv.notes : ""}

${chunks[0]}`);
  for (const c of chunks.slice(1)) await say(env, c);
  await say(env, selText(pre), selKb(token, pre));
}
__name(showSelection, "showSelection");
async function onSel(env, cb, act, token, x) {
  const pre = await getJ(env, "pre:" + token);
  if (!pre || !pre.rv || !pre.rv.all) return say(env, "❓ यो छनोट सत्र सकियो — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  if (pre.started && !(act === "xg" && pre.up && !pre.assets)) return say(env, "ℹ️ यो Ad को प्रक्रिया पहिले नै सुरु भइसकेको छ।");
  const all = pre.rv.all, mid = cb.message && cb.message.message_id;
  const rank = /* @__PURE__ */ __name((l) => [...l].sort((a, b) => FMT_ORDER.indexOf(all[a].format) - FMT_ORDER.indexOf(all[b].format) || a - b), "rank");
  const refresh = /* @__PURE__ */ __name(async () => {
    await putJ(env, "pre:" + token, pre);
    if (mid) await tg(env, "editMessageText", { chat_id: env.TG_OWNER_CHAT_ID, message_id: mid, text: selText(pre), disable_web_page_preview: true, ...selKb(token, pre) });
  }, "refresh");
  if (act === "xt") {
    const i = Number(x);
    const s2 = pre.sel || [];
    pre.sel = s2.includes(i) ? s2.filter((k) => k !== i) : [...s2, i].slice(-3);
    return refresh();
  }
  if (act === "xo") {
    const f = { i: "image", c: "carousel", v: "video" }[x];
    if (f) pre.sel = all.map((a, i) => i).filter((i) => all[i].format === f).slice(0, 3);
    else {
      const r = [];
      for (const g of FMT_ORDER) {
        const c = all.map((a, i) => i).filter((i) => all[i].format === g);
        if (!c.length) continue;
        const b = c.find((i) => pre.rv.best.includes(i));
        r.push(b !== void 0 ? b : c[0]);
      }
      pre.sel = r;
    }
    return refresh();
  }
  if (act === "xr") {
    pre.sel = pre.rv.best.slice();
    return refresh();
  }
  if (act === "xd") {
    const pickR = /* @__PURE__ */ __name((l) => l[Math.floor(Math.random() * l.length)], "pickR");
    let r = [];
    for (const f of FMT_ORDER) {
      const c = all.map((a, i) => i).filter((i) => all[i].format === f);
      if (c.length) r.push(pickR(c));
    }
    const rest = all.map((a, i) => i).filter((i) => !r.includes(i));
    while (r.length < 3 && rest.length) r.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    pre.sel = r.slice(0, 3);
    return refresh();
  }
  if (act === "xk") {
    if (!(pre.sel || []).length) return say(env, "⚠️ कम्तीमा १ वटा Copy छान्नुहोस्।");
    const sel = rank(pre.sel);
    pre.rv = { ...pre.rv, copies: sel.map((i) => all[i]) };
    pre.started = true;
    await putJ(env, "pre:" + token, pre);
    if (mid) await tg(env, "editMessageText", { chat_id: env.TG_OWNER_CHAT_ID, message_id: mid, text: `✅ छनोट भयो: ${sel.map((i) => NUM[i] + " " + FMT[all[i].format]).join(" • ")}
${pre.opts && pre.opts.addTo ? "⏳ अब चलिरहेको Ad Set मा Ad थप्दैछु…" : "⏳ अब Audience खोजेर Meta मा Ad बनाउँदैछु…"}` });
    if (!env.ADFLOW) return say(env, "⚠️ Workflow जडान भेटिएन।");
    await env.ADFLOW.create({ params: { phase: "B", token } });
    return;
  }
  if (act === "xu") {
    pre.up = { stage: "image" };
    await putJ(env, "pre:" + token, pre);
    await putJ(env, "upsess", { token });
    return upPrompt(env, token, pre.up);
  }
  const up = pre.up;
  if (!up) return say(env, "❓ पहिले 📤 आफ्नै Creative पठाउने थिच्नुहोस्।");
  const order = ["image", "carousel", "video", "ready"];
  if (act === "xs") {
    up.stage = order[Math.min(3, order.indexOf(up.stage) + 1)];
    await putJ(env, "pre:" + token, pre);
    return upPrompt(env, token, up);
  }
  if (act === "xc") {
    const ks = (await env.ADS.list({ prefix: `upc:${token}:` })).keys.map((k) => k.name).sort();
    const ids = [];
    for (const k of ks) {
      const v = await env.ADS.get(k);
      if (v) ids.push(v);
    }
    if (ids.length < 2) return say(env, `⚠️ Carousel मा कम्तीमा २ फोटो चाहिन्छ (अहिले ${ids.length})। थप फोटो पठाउनुहोस् वा ⏭ Skip थिच्नुहोस्।`, kb([[{ text: "⏭ Skip", callback_data: `xs:${token}` }]]));
    up.cards = ids.slice(0, 10);
    up.stage = "video";
    await putJ(env, "pre:" + token, pre);
    return upPrompt(env, token, up);
  }
  if (act === "xg") {
    if (!up.image && !(up.cards && up.cards.length) && !up.video) return say(env, "⚠️ कुनै Creative पठाइएको छैन। कम्तीमा एउटा पठाउनुहोस्।");
    if (!env.ADFLOW) return say(env, "⚠️ Workflow जडान भेटिएन।");
    pre.started = true;
    await putJ(env, "pre:" + token, pre);
    await env.ADS.delete("upsess");
    await say(env, "⏳ तपाईंका Creative Meta मा अपलोड गर्दैछु र तिनै अनुसार Copy लेख्दैछु… (Video भए केही मिनेट लाग्न सक्छ)");
    await env.ADFLOW.create({ params: { phase: "U", token } });
  }
}
__name(onSel, "onSel");
function upPrompt(env, token, up) {
  const skip = { text: "⏭ Skip", callback_data: `xs:${token}` };
  if (up.stage === "image") return say(env, "📤 १/३ 🖼 Image Ad\nएउटा फोटो यहीँ पठाउनुहोस्। (नचाहिए ⏭ Skip)", kb([[skip]]));
  if (up.stage === "carousel") return say(env, "📤 २/३ 🎠 Carousel Ad\n२ देखि १० वटा फोटो (एल्बम वा एकएक गरी) पठाउनुहोस्। सबै पठाइसकेपछि ✅ भयो थिच्नुहोस्। (नचाहिए ⏭ Skip)", kb([[{ text: "✅ भयो", callback_data: `xc:${token}` }], [skip]]));
  if (up.stage === "video") return say(env, "📤 ३/३ 🎬 Video Ad\nएउटा Video पठाउनुहोस् (Telegram को सीमा: २० MB भित्र)। Caption मा Video के बारेमा हो छोटो लेख्नुभयो भने Copy अझ मिल्छ। (नचाहिए ⏭ Skip)", kb([[skip]]));
  const l = [up.image ? "🖼 Image ✅" : "🖼 Image —", up.cards && up.cards.length ? `🎠 Carousel ✅ (${up.cards.length} फोटो)` : "🎠 Carousel —", up.video ? "🎬 Video ✅" : "🎬 Video —"];
  return say(env, `📦 प्राप्त भयो:\n${l.join("\n")}\n\nयी Creative अनुसार Copy लेखेर Ad बनाउने?`, kb([[{ text: "✅ यी Creative ले Ad बनाउने", callback_data: `xg:${token}` }]]));
}
__name(upPrompt, "upPrompt");
async function onMedia(env, msg) {
  const ss = await getJ(env, "upsess");
  if (!ss || !ss.token) return say(env, "ℹ️ फाइल अहिले चाहिएको छैन। आफ्नै Creative पठाउन: ➕ नयाँ Ad → Copy छनोटमा 📤 थिच्नुहोस्।");
  const pre = await getJ(env, "pre:" + ss.token);
  if (!pre || !pre.up || pre.started) return say(env, "ℹ️ फाइल अहिले चाहिएको छैन।");
  const up = pre.up;
  const doc = msg.document || null;
  const photoId = msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1].file_id : doc && /^image\//.test(doc.mime_type || "") ? doc.file_id : null;
  const vid = msg.video || (doc && /^video\//.test(doc.mime_type || "") ? doc : null);
  if (up.stage === "image") {
    if (!photoId) return say(env, "⚠️ यहाँ फोटो (Image) चाहिन्छ।");
    up.image = photoId;
    up.stage = "carousel";
    await putJ(env, "pre:" + ss.token, pre);
    return upPrompt(env, ss.token, up);
  }
  if (up.stage === "carousel") {
    if (!photoId) return say(env, "⚠️ यहाँ फोटो चाहिन्छ। सकिएपछि ✅ भयो थिच्नुहोस्।");
    await env.ADS.put(`upc:${ss.token}:${String(msg.message_id).padStart(12, "0")}`, photoId, { expirationTtl: 86400 });
    return say(env, "🎠 फोटो प्राप्त ✅ (सबै पठाइसकेपछि ✅ भयो थिच्नुहोस्)", kb([[{ text: "✅ भयो", callback_data: `xc:${ss.token}` }]]));
  }
  if (up.stage === "video") {
    if (!vid) return say(env, "⚠️ यहाँ Video चाहिन्छ।");
    if (vid.file_size && vid.file_size > 20 * 1024 * 1024) return say(env, "⚠️ Video २० MB भन्दा ठूलो छ — Telegram ले बोटलाई दिँदैन। सानो (compress) गरेर फेरि पठाउनुहोस्।");
    up.video = { id: vid.file_id, thumb: vid.thumbnail && vid.thumbnail.file_id || vid.thumb && vid.thumb.file_id || null, cap: esc(msg.caption).slice(0, 300) };
    up.stage = "ready";
    await putJ(env, "pre:" + ss.token, pre);
    return upPrompt(env, ss.token, up);
  }
  return say(env, "ℹ️ सबै Creative प्राप्त भइसक्यो। ✅ यी Creative ले Ad बनाउने थिच्नुहोस्।");
}
__name(onMedia, "onMedia");
async function tgFile(env, id) {
  const j = await tg(env, "getFile", { file_id: id });
  const path = j && j.result && j.result.file_path;
  if (!path) throw new Error("Telegram बाट फाइल पाइएन (२० MB भन्दा ठूलो हुन सक्छ)");
  const r = await fetch(`https://api.telegram.org/file/bot${env.TG_BOT_TOKEN}/${path}`);
  if (!r.ok) throw new Error("Telegram फाइल डाउनलोड भएन");
  const buf = await r.arrayBuffer();
  const low = path.toLowerCase();
  return new Blob([buf], { type: low.endsWith(".png") ? "image/png" : low.endsWith(".webp") ? "image/webp" : /\.(mp4|mov|m4v)$/.test(low) ? "video/mp4" : "image/jpeg" });
}
__name(tgFile, "tgFile");
async function uploadBlob(env, blob) {
  const fd = new FormData();
  fd.append("access_token", env.META_TOKEN);
  fd.append("filename", blob, "creative.jpg");
  const r = await fetch(`${GRAPH(env)}/${acct(env)}/adimages`, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  const first = j.images && Object.values(j.images)[0];
  if (!first || !first.hash) throw new Error("Image upload: " + JSON.stringify(j).slice(0, 200));
  return first.hash;
}
__name(uploadBlob, "uploadBlob");
async function uploadVideo(env, blob, thumbBlob) {
  const fd = new FormData();
  fd.append("access_token", env.META_TOKEN);
  fd.append("title", "StudyNotes Ad Video");
  fd.append("source", blob, "ad.mp4");
  const r = await fetch(`${GRAPH(env)}/${acct(env)}/advideos`, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!j.id) throw new Error("Video upload: " + JSON.stringify(j).slice(0, 200));
  for (let k = 0; k < 22; k++) {
    await new Promise((res) => setTimeout(res, 5e3));
    const s2 = await meta(env, "GET", j.id, { fields: "status" }).catch(() => null);
    const vs = s2 && s2.status && s2.status.video_status;
    if (vs === "ready") break;
    if (vs === "error") throw new Error("Meta ले Video process गर्न सकेन");
  }
  let thumbHash = "";
  try {
    if (thumbBlob) thumbHash = await uploadBlob(env, thumbBlob);
    else {
      const t = await meta(env, "GET", `${j.id}/thumbnails`, {});
      const d = t.data || [];
      const pk = d.find((x) => x.is_preferred) || d[0];
      if (pk && pk.uri) thumbHash = await uploadBlob(env, await (await fetch(pk.uri)).blob());
    }
  } catch {
  }
  return { videoId: j.id, thumbHash };
}
__name(uploadVideo, "uploadVideo");
var b64 = /* @__PURE__ */ __name((buf) => {
  const a = new Uint8Array(buf);
  let s2 = "";
  for (let i = 0; i < a.length; i += 32768) s2 += String.fromCharCode.apply(null, a.subarray(i, i + 32768));
  return btoa(s2);
}, "b64");
var VERR = "";
async function gemVision(env, sys, text, blobs) {
  VERR = "";
  if (!env.GEMINI_API_KEY) {
    VERR = "GEMINI_API_KEY छैन";
    return null;
  }
  const parts = [{ text }];
  let skipped = 0;
  for (const b of blobs) {
    if (b.size > 3.5 * 1024 * 1024) {
      skipped++;
      continue;
    }
    parts.push({ inline_data: { mime_type: b.type && /^image\//.test(b.type) ? b.type : "image/jpeg", data: b64(await b.arrayBuffer()) } });
  }
  if (skipped) VERR = `${skipped} फोटो धेरै ठूलो भएकोले हेरिएन; `;
  const models = ["gemini-flash-latest", ...(await gemModels(env, false)).filter((m) => m !== "gemini-flash-latest")].slice(0, 6);
  for (const model of models) {
    for (const json of [true, false]) {
      try {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 45e3);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts }], generationConfig: json ? { temperature: 0.7, responseMimeType: "application/json" } : { temperature: 0.7 } }) });
        clearTimeout(tm);
        if (!r.ok) {
          const et = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
          VERR += `${model} ${r.status}: ${et} | `;
          if (r.status === 429) GQ = true;
          if (r.status === 400 && json) continue;
          break;
        }
        const j = await r.json();
        const raw = ((((j.candidates || [])[0] || {}).content || {}).parts || []).filter((x) => !x.thought).map((x) => x.text || "").join("").trim();
        const m = raw.replace(/^```json\s*|```\s*$/g, "").match(/\{[\s\S]*\}/);
        try {
          const o = JSON.parse(m ? m[0] : raw);
          VERR = "";
          return o;
        } catch {
          VERR += `${model}: JSON पढ्न सकिएन | `;
          break;
        }
      } catch (e) {
        VERR += `${model}: ${String(e && e.message || e).slice(0, 80)} | `;
        break;
      }
    }
  }
  return null;
}
__name(gemVision, "gemVision");
async function runPhaseU(env0, token, step, part, Ap) {
  const pre = await getJ(env0, "pre:" + token);
  if (!pre || !pre.up) throw new Error("Creative को डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = /* @__PURE__ */ __name((t) => say(env, t).catch(() => {
  }), "tell");
  const S = /* @__PURE__ */ __name((name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  const up = pre.up, p = pre.p, A = Ap || pre.A || {};
  if (!part || part === "1") {
    await tell("📤 १/३ Image र Carousel फोटो Meta मा अपलोड गर्दैछु…");
    const r = await S("up-img", async () => {
      const o = {};
      if (up.image) o.image = { hash: await uploadBlob(env, await tgFile(env, up.image)) };
      if (up.cards && up.cards.length) o.cards = { hashes: await Promise.all(up.cards.slice(0, 10).map(async (id) => uploadBlob(env, await tgFile(env, id)))) };
      return o;
    });
    await S("up-img-save", async () => {
      await putJ(env, "pre:" + token, { ...pre, A: { ...A, ...r } });
      await env.ADFLOW.create({ params: { phase: "U", token, part: up.video ? "2" : "3", A: { ...A, ...r } } });
      return 1;
    });
    return;
  }
  if (part === "2") {
    await tell("🎬 २/३ Video Meta मा अपलोड गर्दैछु (केही मिनेट लाग्न सक्छ)…");
    const v = await S("up-video", async () => {
      const vb = await tgFile(env, up.video.id);
      const tb = up.video.thumb ? await tgFile(env, up.video.thumb).catch(() => null) : null;
      return await uploadVideo(env, vb, tb);
    }, { retries: { limit: 0, delay: "3 seconds" }, timeout: "9 minutes" });
    await S("up-video-save", async () => {
      await putJ(env, "pre:" + token, { ...pre, A: { ...A, video: v } });
      await env.ADFLOW.create({ params: { phase: "U", token, part: "3", A: { ...A, video: v } } });
      return 1;
    });
    return;
  }
  await tell("✍️ ३/३ तपाईंका Creative हेरेर मिल्दो Ad Copy लेख्दैछु…");
  const kinds = [], assets = [];
  if (A.image) {
    kinds.push("image");
    assets.push({ type: "image", hash: A.image.hash });
  }
  if (A.cards) {
    kinds.push("carousel");
    assets.push({ type: "carousel", hashes: A.cards.hashes });
  }
  if (A.video) {
    kinds.push("video");
    assets.push({ type: "video", videoId: A.video.videoId, thumbHash: A.video.thumbHash });
  }
  if (!kinds.length) throw new Error("अपलोड गरिएको Creative भेटिएन।");
  if ((up.video && !A.video) || (up.image && !A.image) || (up.cards && up.cards.length && !A.cards)) throw new Error("केही Creative को अपलोड डाटा भेटिएन — फेरि प्रयास गर्नुहोस्।");
  const copies = await S("up-copy", async () => {
    const blobs = [], desc = [];
    if (up.image) {
      blobs.push(await tgFile(env, up.image));
      desc.push(`IMAGE ad — the single image is attached as image #${blobs.length}`);
    }
    if (up.cards && up.cards.length) {
      const first = blobs.length + 1;
      for (const id of up.cards.slice(0, 3)) blobs.push(await tgFile(env, id));
      desc.push(`CAROUSEL ad with ${up.cards.length} cards — first cards attached as images #${first}-#${blobs.length}`);
    }
    if (up.video) {
      let t = "";
      if (up.video.thumb) {
        const tb = await tgFile(env, up.video.thumb).catch(() => null);
        if (tb) {
          blobs.push(tb);
          t = ` — a frame is attached as image #${blobs.length}`;
        }
      }
      desc.push(`VIDEO ad${t}. Creator's note about the video: ${up.video.cap || "(none)"}`);
    }
    const sys = `You write Facebook/Instagram ads (Click-to-WhatsApp) for StudyNotes, a Nepali digital-ebook store. The owner has made his own creatives. Output ONLY JSON: {"variants":[${FMT_SCHEMA}]} — EXACTLY ${desc.length} variants, ONE per creative, in the same order as listed, with "format" set to image / carousel / video accordingly. Read the attached images (text and benefit visible in them) and make each copy match what its creative shows. Use ONLY facts from the product data; never invent numbers, offers or claims that are not in the product data. image: punchy 3-5 lines. carousel: teases the cards and invites a swipe. video: spoken-style hook first. Language: formal, polite, professional Nepali in Devanagari (English terms allowed), end with a polite call to message us on WhatsApp.
${COPY_POLICY}`;
    GQ = false;
    const o = await gemVision(env, sys, `${factsOf(p)}\n\nCREATIVES\n${desc.map((d, i) => `${i + 1}. ${d}`).join("\n")}`, blobs);
    let v = normV(o && o.variants, p);
    const fb = fallbackCopy(p, env);
    const out = [];
    for (let i = 0; i < kinds.length; i++) out.push({ ...v[i] || fb[i % fb.length], format: kinds[i], fb: !v[i] });
    return { out, err: v.length < kinds.length ? VERR || "Gemini ले पर्याप्त Copy दिएन" : "", q: GQ, stop: v.length < kinds.length };
  });
  if (copies.stop) {
    await tell(copies.q ? "⛔ आज Gemini सीमा सकियो, पछि फेरि प्रयास गर्नुस्।\n(नेपाल समय करिब दिउँसो १:४५ मा रिसेट हुन्छ।) कुनै Ad बनेन।" : ("⛔ Gemini ले तपाईंका Creative पढेर Copy लेख्न सकेन, त्यसैले साधारण Copy बाट Ad बनाइएन। केही बेरपछि फेरि प्रयास गर्नुस्।\n\n🔧 कारण (जाँचको लागि): " + String(copies.err || "—")).slice(0, 1200));
    return;
  }
  if (copies.err) await tell(`⚠️ Gemini ले तपाईंका Creative पढेर Copy लेख्न सकेन, त्यसैले साधारण Copy राखियो। कारण: ${copies.err}`.slice(0, 900));
  await S("up-save", async () => {
    await putJ(env, "pre:" + token, { ...pre, rv: { ...pre.rv, copies: copies.out, notes: "तपाईंकै Creative अनुसार Copy" }, assets, started: true });
    await say(env, `✍️ तपाईंका Creative अनुसार Copy:\n\n` + copies.out.map((c) => `${FMT[c.format]}\n📝 ${c.headline}\n${c.primary}`).join("\n\n────────\n\n"));
    await env.ADFLOW.create({ params: { phase: "B", token } });
    return 1;
  });
}
__name(runPhaseU, "runPhaseU");

async function cleanAsk(env) {
  const list = await getJ(env, "list", []);
  return say(env, `🧹 सबै परीक्षण सफा गर्ने?

• Bot ले बनाएका ${list.length} वटा Campaign (Ad Set र Ad सहित) Meta बाट मेटिन्छन् — फिर्ता आउँदैनन्।
• Bot को सबै अस्थायी डाटा (छनोट, अपलोड, इतिहास) खाली हुन्छ।
• ⚙️ Settings (बजेट आदि) जस्ताको तस्तै रहन्छ।
• Bot बाहिर (Ads Manager मा) आफैँले बनाएका Campaign छुइँदैन।`, kb([[{ text: "🧹 हो, सबै मेट्ने", callback_data: "zc:go" }], [{ text: "✖️ रद्द", callback_data: "zx:0" }]]));
}
__name(cleanAsk, "cleanAsk");
async function cleanRun(env) {
  let list = await getJ(env, "list", []);
  const batch = list.slice(0, 6);
  let n = 0, bad = 0;
  const failed = [];
  for (const id of batch) {
    try {
      await meta(env, "POST", String(id), { status: "DELETED" });
      n++;
    } catch (e) {
      if (!/does not exist|cannot be loaded|Unsupported/i.test(String(e.message))) {
        bad++;
        failed.push(String(id));
      }
    }
    await env.ADS.delete("c:" + id).catch(() => {
    });
  }
  list = list.slice(6);
  await putJ(env, "list", list);
  if (list.length) return say(env, `🧹 ${n} वटा मेटियो${bad ? ` (${bad} मा समस्या: ${failed.join(", ")})` : ""}। अझै ${list.length} बाँकी छ।`, kb([[{ text: "🧹 जारी राख्ने", callback_data: "zc:go" }]]));
  let gone = 0, err = "";
  for (const pf of ["pre:", "upc:"]) {
    try {
      const ks = (await env.ADS.list({ prefix: pf, limit: 12 })).keys;
      for (const k of ks) {
        try {
          await env.ADS.delete(k.name);
          gone++;
        } catch (e) {
          if (!err) err = String(e && e.message || e).slice(0, 120);
        }
      }
    } catch (e) {
      if (!err) err = String(e && e.message || e).slice(0, 120);
    }
  }
  for (const k of ["upsess", "hist", "aud", "list"]) await env.ADS.delete(k).catch(() => {
  });
  return say(env, `✅ सफा भयो${n ? ` — ${n} वटा Campaign Meta बाट मेटियो` : ""}${bad ? ` (${bad} मेटिएन: ${failed.join(", ")} — Ads Manager मा हेर्नुस्)` : ""}।
🗂 अस्थायी फाइल ${gone} वटा हटाइयो; बाँकी रहेका हानिरहित छन् र २४ घण्टामा आफैँ सकिन्छन्।${err ? "\n(टिप्पणी: " + err + ")" : ""}

अब ➕ नयाँ Ad थिचेर सुरु गर्न सकिन्छ।`, MENU);
}
__name(cleanRun, "cleanRun");
async function runPipeline(env0, forced, opts, step) {
  const env = opts && opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = /* @__PURE__ */ __name((t) => say(env, t).catch(() => {
  }), "tell");
  const S = /* @__PURE__ */ __name((name2, fn, cfg) => step.do(name2, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  const pk = await S("pick", async () => {
    const cat = await catalog(env);
    if (!cat.length) throw new Error("Website बाट Ebook सूची पाइएन।");
    const p2 = await pickProduct(env, cat, forced && forced !== "auto" ? forced : void 0);
    return { p: p2, cat: cat.map((x) => ({ id: x.id, short: x.short, title: x.title, category: x.category, soldCopies: x.soldCopies })) };
  });
  const p = pk.p, name = p.short || p.title;
  await tell(`🔎 १/६ ${name}: Ebook, पाठक र बजारको गहिरो विश्लेषण गर्दैछु…`);
  const stopMsg = /* @__PURE__ */ __name((q) => q ? "⛔ आज Gemini सीमा सकियो, पछि फेरि प्रयास गर्नुस्।\n(Gemini को निःशुल्क दैनिक सीमा नेपाल समय करिब दिउँसो १:४५ मा रिसेट हुन्छ।) कुनै Ad बनेन।" : "⛔ Gemini ले राम्रो Copy बनाउन सकेन, त्यसैले साधारण Copy बाट Ad बनाइएन। केही बेरपछि फेरि प्रयास गर्नुस्।", "stopMsg");
  const rs = await S("research", async () => {
    GQ = false;
    const b0 = await researchBrief(env, p, pk.cat);
    return { b0, q: GQ };
  });
  const brief = rs.b0;
  if (rs.q) {
    await tell(stopMsg(true));
    return null;
  }
  await tell(`✍️ २/६ लेखन: ६ वटा Ad Copy (२ Image, २ Carousel, २ Video) लेख्दैछु र साथसाथै सबैभन्दा उपयुक्त Audience छान्दैछु…`);
  const wr = await S("write", async () => {
    GQ = false;
    GE = "";
    const [prof2, drafts2] = await Promise.all([analyzeAudience(env, p, pk.cat, brief), draftCopies(env, p, brief)]);
    return { prof: prof2, drafts: drafts2, q: GQ, ge: GE };
  });
  const prof = wr.prof, drafts = wr.drafts;
  if (wr.drafts.length < 3 || wr.drafts.some((x) => x.fb)) {
    await tell((stopMsg(wr.q) + "\n\n🔧 कारण (जाँचको लागि): " + (wr.ge || "—") + `copies=${wr.drafts.length}`).slice(0, 1200));
    return null;
  }
  await tell(`🧐 ३/६ Editor ले ${drafts.length} Copy जाँच्दैछ (हुक, स्पष्टता, Meta नीति, शुद्ध नेपाली) र उत्कृष्ट ३ सिफारिस छान्दैछ…`);
  const rv = await S("review", () => reviewCopies(env, p, drafts));
  const token = await S("handoff", async () => {
    const t = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const pre0 = { p, rv, prof, opts: opts || {}, sel: rv.best.slice() };
    await putJ(env, "pre:" + t, pre0);
    await showSelection(env, t, pre0);
    return t;
  });
  return token;
}
__name(runPipeline, "runPipeline");
async function runPhaseB(env0, token, step) {
  const pre = await getJ(env0, "pre:" + token);
  if (!pre) throw new Error("पहिलो चरणको डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = /* @__PURE__ */ __name((t) => say(env, t).catch(() => {
  }), "tell");
  const S = /* @__PURE__ */ __name((name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  if (opts.addTo) {
    await S("handoffE", async () => {
      await env.ADFLOW.create({ params: { phase: "E", token } });
      return 1;
    });
    return;
  }
  await tell(`🎯 ४/६ Audience खोज्दैछु र Meta मा आकार जाँच्दैछु…`);
  await S("targets", async () => {
    const tg2 = await resolveTargets(env, pre.prof);
    const kinds = pre.prof.diaspora && tg2.expat ? ["NP", "DIASPORA"] : ["NP"];
    const ch = await chooseTiers(env, pre.prof, tg2, kinds);
    await putJ(env, "pre:" + token, { ...pre, aud: { tg: tg2, ...ch } });
    return 1;
  });
  await S("handoff2", async () => {
    await env.ADFLOW.create({ params: { phase: "C", token } });
    return 1;
  });
}
__name(runPhaseB, "runPhaseB");
async function runPhaseC(env0, token, step) {
  const pre = await getJ(env0, "pre:" + token);
  if (!pre) throw new Error("पहिलो चरणको डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = /* @__PURE__ */ __name((t) => say(env, t).catch(() => {
  }), "tell");
  const S = /* @__PURE__ */ __name((name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  const { p, rv, prof, aud } = pre;
  await tell(`🏗 ५/६ Meta मा Campaign, Creative, Audience र Ad बनाउँदैछु…`);
  const rec = await S("create", async () => {
    const r = await buildAd(env, p, null, null, { copies: rv.copies, assets: pre.assets, prof, tg: aud.tg, start: aud.start, sizes: aud.sizes });
    r.mode = opts && opts.mode || "r";
    r.days = (opts && opts.days) ?? Number(env.ROTATE_DAYS || 10);
    r.editorNote = rv.notes;
    await putJ(env, "c:" + r.id, r);
    return r;
  }, { retries: { limit: 1, delay: "5 seconds" }, timeout: "4 minutes" });
  await S("handoff3", async () => {
    await putJ(env, "pre:" + token, { ...pre, recId: rec.id });
    await env.ADFLOW.create({ params: { phase: "D", token } });
    return 1;
  });
}
__name(runPhaseC, "runPhaseC");
async function runPhaseD(env0, token, step) {
  const pre = await getJ(env0, "pre:" + token);
  if (!pre) throw new Error("डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = /* @__PURE__ */ __name((t) => say(env, t).catch(() => {
  }), "tell");
  const S = /* @__PURE__ */ __name((name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  const { p, rv } = pre, rec = await getJ(env, "c:" + pre.recId);
  if (!rec) throw new Error("बनेको Ad को रेकर्ड भेटिएन।");
  await tell(`🔍 ६/६ बनेको सबै कुरा Meta बाट फेरि पढेर जाँच्दैछु…`);
  const vf = await S("verify", async () => {
    let r;
    for (let k = 0; k < 3; k++) {
      await new Promise((res) => setTimeout(res, k === 0 ? 20e3 : 45e3));
      r = await verifyBuild(env, rec);
      if (!r.bad.some((x) => /too many calls|code 17|rate/i.test(x))) break;
    }
    return r;
  }, { retries: { limit: 0, delay: "3 seconds" }, timeout: "4 minutes" });
  await S("preview", async () => {
    await previewCard(env, rec, p);
    const sz = rec.audience && rec.audience.sizes ? Object.entries(rec.audience.sizes).map(([k, v]) => `${k === "NP" ? "🇳🇵" : "🌍"} ~${fmtN(v)}`).join(" • ") : "";
    await say(env, `🔍 जाँचको नतिजा
${vf.ok.map((x) => "✅ " + x).join("\n")}${vf.bad.length ? "\n" + vf.bad.map((x) => "⚠️ " + x).join("\n") : ""}${sz ? `
👥 अनुमानित पहुँच (मासिक): ${sz}` : ""}${rv.notes ? `
📝 Editor: ${rv.notes}` : ""}

${vf.bad.length ? "⚠️ माथिको चेतावनी हेरेर मात्र Approve गर्नुहोस्।" : "सबै ठीक देखियो। Approve गर्न सकिन्छ।"} (Card थपिएको हुनुपर्छ)`);
    return true;
  }, { retries: { limit: 1, delay: "3 seconds" }, timeout: "2 minutes" });
  try {
    await env0.ADS.delete("pre:" + token);
  } catch {
  }
}
__name(runPhaseD, "runPhaseD");
async function runPhaseE(env0, token, step) {
  const pre = await getJ(env0, "pre:" + token);
  if (!pre) throw new Error("डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = env0;
  const S = /* @__PURE__ */ __name((name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn), "S");
  const r0 = await getJ(env, "c:" + opts.addTo);
  if (!r0 || !["active", "paused"].includes(r0.status)) throw new Error("चलिरहेको Campaign भेटिएन।");
  if (r0.addPend && (r0.addPend.ids || []).length) throw new Error("अघिल्लो थपिएको Ad अझै Approve/Reject बाँकी छ — पहिले त्यो टुंग्याउनुहोस्।");
  const { p, rv } = pre;
  const res = await S("add-ads", async () => {
    const rec = await getJ(env, "c:" + opts.addTo);
    const sets = (rec.adsets || [{ id: rec.adsetId, kind: "NP" }]).filter((a) => !a.off);
    if (!sets.length) throw new Error("चलिरहेको Ad Set भेटिएन।");
    const copies = rv.copies;
    const imgs = [p.cover, ...(p.preview || {}).pages || []].filter(Boolean).slice(0, 3);
    while (imgs.length < 3) imgs.push(p.cover);
    const hashes = await Promise.all([...new Set(imgs)].map((u) => uploadImage(env, abs(env, u))));
    while (hashes.length < 3) hashes.push(hashes[0]);
    const uniq = [...new Set(hashes)], notes = [], builtTypes = [];
    const assets = pre.assets && pre.assets.length ? pre.assets : copies.map((c, i) => c.format === "carousel" && uniq.length >= 2 ? { type: "carousel", hashes: uniq.slice(0, 5) } : { type: "image", hash: hashes[i] || hashes[0], auto: c.format === "video" ? "video" : "" });
    const crs = await Promise.all(copies.map(async (c, i) => {
      const a = assets[i] || { type: "image", hash: hashes[i] || hashes[0] };
      const mk = /* @__PURE__ */ __name((asset) => meta(env, "POST", `${acct(env)}/adcreatives`, { name: `${p.id} add creative ${i + 1} ${asset.type}`, object_story_spec: adSpec(env, c, asset, hashes[0]) }), "mk");
      let cr, used = a.type;
      try {
        cr = await mk(a);
      } catch (e) {
        if (a.type === "image") throw e;
        notes.push(`${FMT[a.type]} Creative Meta ले मानेन (${String(e.message).slice(0, 110)}) — Image बनाइयो`);
        used = "image";
        cr = await mk({ type: "image", hash: hashes[i] || hashes[0] });
      }
      if (a.auto === "video") notes.push(`Ad ${i + 1}: Video Copy हो तर Video फाइल छैन — Ebook कभर Image सँग जोडियो`);
      builtTypes[i] = used;
      return cr.id;
    }));
    const ids = [];
    try {
      for (const st of sets) for (let i = 0; i < copies.length; i++) {
        const ad = await meta(env, "POST", `${acct(env)}/ads`, { name: `${p.id} ${st.kind || "NP"} add ${i + 1} ${builtTypes[i]} (${copies[i].angle})`, adset_id: st.id, creative: { creative_id: crs[i] }, status: "PAUSED" });
        ids.push(ad.id);
      }
    } catch (e) {
      for (const a of ids) await meta(env, "POST", a, { status: "DELETED" }).catch(() => {
      });
      throw e;
    }
    const liveNow = (rec.adIds || []).filter((a) => !(rec.pausedAds || []).includes(a)).length;
    const perSet = Math.round(liveNow / sets.length) + copies.length;
    if (perSet > 6) notes.push(`एउटा Ad Set मा ${perSet} वटा Ad हुन्छन् — सानो बजेटमा ५–६ भन्दा बढी राम्रो हुँदैन; कमजोर Ad रोक्ने सुझाव आउनेछ`);
    rec.addPend = { ids, copies: copies.map((c, i) => ({ ...c, built: builtTypes[i] })), created: now() };
    await putJ(env, "c:" + rec.id, rec);
    return { n: copies.length, sets: sets.length, notes, built: builtTypes, title: rec.title, daily: rec.daily, id: rec.id, copies: copies.map((c) => ({ format: c.format, angle: c.angle, headline: c.headline, primary: c.primary })) };
  }, { retries: { limit: 0, delay: "3 seconds" }, timeout: "4 minutes" });
  await S("add-preview", async () => {
    await say(env, `🧩 नयाँ Ad तयार (अहिले PAUSED — खर्च भएको छैन)
📘 ${res.title}
➕ ${res.n} वटा Ad, ${res.sets} वटा चलिरहेको Ad Set मा थपियो
💰 बजेट उही: ${money(env, res.daily)} — Meta ले राम्रो चल्नेलाई बढी बाँड्छ
🧾 ${res.built.map((t) => FMT[t] || "🖼 Image").join(" • ")}${res.notes.length ? "\n⚠️ " + res.notes.join("; ") : ""}

` + res.copies.map((c) => `✍️ ${c.angle}\n${c.headline}\n${c.primary}`).join("\n\n────────\n\n").slice(0, 2600), kb([[{ text: "✅ Approve — Ad Set मा चलाउने", callback_data: "ay:" + res.id }, { text: "❌ Reject", callback_data: "an:" + res.id }]]));
    return true;
  }, { retries: { limit: 1, delay: "3 seconds" }, timeout: "2 minutes" });
  try {
    await env0.ADS.delete("pre:" + token);
  } catch {
  }
}
__name(runPhaseE, "runPhaseE");
var AdWorkflow = class extends WorkflowEntrypoint {
  static {
    __name(this, "AdWorkflow");
  }
  async run(event, step) {
    const env = await withCfg(this.env);
    const pr = event && event.payload || {};
    try {
      if (pr.phase === "U") await runPhaseU(env, pr.token, step, pr.part, pr.A);
      else if (pr.phase === "E") await runPhaseE(env, pr.token, step);
      else if (pr.phase === "D") await runPhaseD(env, pr.token, step);
      else if (pr.phase === "C") await runPhaseC(env, pr.token, step);
      else if (pr.phase === "B") await runPhaseB(env, pr.token, step);
      else await runPipeline(env, pr.forced, pr.opts || {}, step);
    } catch (e) {
      let m = String(e && e.message || e);
      const pay = /payment method|1359188|billing/i.test(m);
      const txt = pr.phase === "E" ? "❗ Ad थप्दा समस्या: " + m.slice(0, 500) + "\n(पुरानो Ad जस्ताको तस्तै चलिरहेको छ।)" : pay ? "💳 Meta ले Payment method माग्यो — Ad बनाउनै पनि (PAUSED अवस्थामा समेत) Ad account मा वैध Payment method चाहिन्छ।\nPayment method थपेपछि फेरि ➕ नयाँ Ad थिच्नुहोस्। (Approve नगरेसम्म कुनै खर्च हुँदैन।)\n\nMeta को सन्देश: " + m.slice(0, 250) : "❗ Ad बनाउँदा समस्या: " + m.slice(0, 500) + "\n(अधुरो बनेको Campaign आफैं मेटिएको छ। फेरि प्रयास गर्नुहोस्।)";
      try {
        await step.do("report-fail", { retries: { limit: 2, delay: "3 seconds" }, timeout: "1 minute" }, async () => {
          await say(env, txt);
          return 1;
        });
      } catch (_) {
        await say(env, txt).catch(() => {
        });
      }
    }
  }
};
var withDeadline = /* @__PURE__ */ __name((pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("समय सकियो (Cloudflare को ३० सेकेन्ड सीमा) — फेरि प्रयास गर्नुहोस्।")), ms))]), "withDeadline");
var USD = /* @__PURE__ */ __name((env) => Number(env.USD_NPR || 135), "USD");
var money = /* @__PURE__ */ __name((env, v) => `$${v} (≈ रु. ${Math.round(v * USD(env))})`, "money");
async function withCfg(env) {
  const c = { rot: env.AUTO_ROTATE === "0" ? 0 : 1, days: Number(env.ROTATE_DAYS || 10), budget: Number(env.DAILY_BUDGET || 3.5), cap: Number(env.MAX_DAILY_BUDGET || 4), split: Number(env.SPLIT_NP || 0.8), ...await getJ(env, "cfg", {}) };
  return { ...env, DAILY_BUDGET: String(c.budget), MAX_DAILY_BUDGET: String(c.cap), SPLIT_NP: String(c.split), ROTATE_DAYS: String(c.days), AUTO_ROTATE: c.rot ? "1" : "0", _cfg: c };
}
__name(withCfg, "withCfg");
var MODE = { r: "पहिलेका Ad रोकेर यही चलाउने", s: "साथसाथै — चलिरहेको कुल बजेट बाँडेर", x: "साथसाथै — छुट्टै बजेटमा" };
async function settingsCard(env) {
  const c = env._cfg, mk = /* @__PURE__ */ __name((arr, cur, key, f) => arr.map((v) => ({ text: (Number(cur) === Number(v) ? "✅ " : "") + f(v), callback_data: `cf:${key}:${v}` })), "mk");
  return say(env, `⚙️ Settings

⏳ हरेक नयाँ Ad को डिफल्ट अवधि: ${c.days} दिन
🔄 अवधि सकिएपछि आफैं अर्को Ebook को Ad प्रस्ताव: ${c.rot ? "चालु" : "बन्द"}
💰 नयाँ Ad को दैनिक बजेट: ${money(env, c.budget)}
🔒 एक Campaign को अधिकतम सीमा: ${money(env, c.cap)}
🇳🇵/🌍 बाँडफाँड: ${c.split >= 1 ? "नेपाल मात्र" : Math.round(c.split * 100) + "/" + Math.round((1 - c.split) * 100)}`, kb([
    [{ text: c.rot ? "🔄 Auto-rotate बन्द गर्ने" : "🔄 Auto-rotate चालु गर्ने", callback_data: "cf:rot:" + (c.rot ? 0 : 1) }],
    mk([3, 5, 7, 10, 14, 30], c.days, "days", (v) => v + " दिन"),
    mk([2, 3.5, 5, 7], c.budget, "bud", (v) => "$" + v),
    mk([4, 6, 10, 15], c.cap, "cap", (v) => "सीमा $" + v),
    mk([0.8, 0.7, 0.6, 1], c.split, "spl", (v) => v >= 1 ? "नेपाल मात्र" : Math.round(v * 100) + "/" + Math.round((1 - v) * 100))
  ]));
}
__name(settingsCard, "settingsCard");
async function activeRecs(env, except) {
  const out = [];
  for (const id of await getJ(env, "list", [])) {
    const r = await getJ(env, "c:" + id);
    if (r && r.status === "active" && (!except || r.id !== except.id)) out.push(r);
  }
  return out;
}
__name(activeRecs, "activeRecs");
async function rescale(env, rec, nd) {
  const MIN = Number(env.MIN_SET_BUDGET || 1);
  let sets = (rec.adsets || [{ id: rec.adsetId, daily: rec.daily }]).filter((a) => !a.off), off = false;
  if (sets.length === 2 && nd < 2 * MIN && sets.find((a) => a.kind !== "NP")) {
    const er = new Error("needOff");
    er.needOff = true;
    er.rec = rec;
    er.nd = nd;
    throw er;
  }
  if (sets.length === 1) sets[0].daily = nd;
  else {
    const old = sets.reduce((a2, x) => a2 + x.daily, 0) || nd, [a, b] = sets;
    a.daily = Math.max(MIN, Math.round(nd * a.daily / old * 100) / 100);
    b.daily = Math.round((nd - a.daily) * 100) / 100;
    if (b.daily < MIN) {
      b.daily = MIN;
      a.daily = Math.round((nd - MIN) * 100) / 100;
    }
  }
  for (const a of sets) await meta(env, "POST", a.id, { daily_budget: String(Math.round(a.daily * OFFSET(env))) });
  rec.daily = Math.round(sets.reduce((a, x) => a + x.daily, 0) * 100) / 100;
  return off;
}
__name(rescale, "rescale");
async function shareBudget(env, rec) {
  const others = await activeRecs(env, rec);
  if (!others.length) return "";
  const total = others.reduce((a, r) => a + r.daily, 0), each = Math.round(total / (others.length + 1) * 100) / 100;
  for (const r0 of [...others, rec]) {
    const s0 = (r0.adsets || []).filter((a) => !a.off);
    if (s0.length === 2 && each < 2 * Number(env.MIN_SET_BUDGET || 1) && s0.find((a) => a.kind !== "NP")) {
      const er = new Error("needOff");
      er.needOff = true;
      er.rec = r0;
      er.nd = each;
      throw er;
    }
  }
  let off = false;
  for (const r of others) {
    if (await rescale(env, r, each)) off = true;
    await putJ(env, "c:" + r.id, r);
  }
  if (await rescale(env, rec, each)) off = true;
  return `
🔀 पहिलेको कुल ${money(env, total)} लाई ${others.length + 1} Campaign बीच बाँडियो (प्रत्येक $${each})${off ? "\nℹ️ बजेट थोरै भएकाले केही Campaign मा 🌍 विदेश Audience रोकिएको छ (Meta को न्यूनतम $1)। 🇳🇵/🌍 बटनबाट फेरि चालु गर्न सकिन्छ।" : ""}`;
}
__name(shareBudget, "shareBudget");
async function productPicker(env) {
  const cat = await catalog(env);
  if (!cat.length) return say(env, "⚠️ Website बाट Ebook सूची पाइएन।");
  return say(env, "➕ कुन Ebook को Ad बनाउने?", kb([[{ text: "🤖 Bot ले छान्ने (Auto)", callback_data: "np:auto" }], ...cat.slice(0, 12).map((p) => [{ text: `📘 ${String(p.short || p.title).slice(0, 38)} [${p.id}]`, callback_data: "np:" + p.id }])]));
}
__name(productPicker, "productPicker");
async function exclusive(env, keep) {
  if (env.ONE_AT_A_TIME === "0") return [];
  const out = [];
  for (const id of await getJ(env, "list", [])) {
    const r = await getJ(env, "c:" + id);
    if (!r || r.id === keep.id || r.status !== "active") continue;
    try {
      await setStatus(env, r, "PAUSED");
      r.status = "paused";
      await putJ(env, "c:" + id, r);
      out.push(r.title);
    } catch {
    }
  }
  return out;
}
__name(exclusive, "exclusive");
async function expire(env) {
  const out = [];
  for (const id of await getJ(env, "list", [])) {
    const r = await getJ(env, "c:" + id);
    if (!r || r.status !== "active" || !(r.days > 0) || (now() - (r.started || r.created)) / 864e5 < r.days - 0.5) continue;
    if (r.expN === r.days) continue;
    try {
      r.expN = r.days;
      await putJ(env, "c:" + id, r);
      out.push(r.productId);
      await say(env, `⏳ ${r.title}: ${r.days} दिन पूरा भयो। सुझाव: Ad रोक्ने (आफैं रोकिएको छैन — अहिले पनि चलिरहेको छ)।`, kb([[{ text: "⏸ Pause गर्ने (OFF)", callback_data: "pa:" + r.id }, { text: "⏳ अवधि बढाउने", callback_data: "dp:" + r.id }], [{ text: "✖️ चलिरहन दिने", callback_data: "ke:0" }]]));
    } catch {
    }
  }
  return out;
}
__name(expire, "expire");
async function rotate(env, endedPids = []) {
  if (env.AUTO_ROTATE === "0") return;
  const recs = [];
  for (const id of await getJ(env, "list", [])) {
    const r = await getJ(env, "c:" + id);
    if (r) recs.push(r);
  }
  const act = recs.filter((r) => r.status === "active");
  if (act.some((r) => r.days > 0 && r.expN === r.days && !endedPids.includes(r.productId))) return;
  if (!(act.length === 1 || act.length === 0 && endedPids.length) || recs.some((r) => r.status === "pending")) return;
  const cat = await catalog(env);
  const hist = await getJ(env, "hist", {});
  const fresh = cat.some((p) => !hist[p.id]);
  const age = act.length ? Math.min(...act.map((r) => (now() - (r.started || r.created)) / 864e5)) : Infinity;
  if (age < (fresh ? 1 : Number(env.ROTATE_DAYS || 10))) return;
  const used = /* @__PURE__ */ new Set([...act.map((r) => r.productId), ...endedPids]);
  const next = cat.filter((p) => !used.has(p.id)).sort((a, b) => (hist[a.id] || 0) - (hist[b.id] || 0))[0];
  if (!next) return;
  await say(env, fresh ? "🆕 नयाँ Ebook भेटियो — यसको Ad तयार गर्दैछु…" : "🔄 अर्को Ebook को पालो आयो — Ad तयार गर्दैछु…");
  await newAd(env, next.id);
}
__name(rotate, "rotate");
async function fullReport(env, daily) {
  const list = await getJ(env, "list", []);
  let out = [];
  let adv = [];
  const sugg = [];
  for (const id of list) {
    const rec = await getJ(env, "c:" + id);
    if (!rec || !["active", "paused"].includes(rec.status)) continue;
    out.push(await reportText(env, rec));
    const l = await insights(env, rec.id, "maximum").catch(() => null);
    const a = advice(env, rec, l);
    if (a) adv.push(`${rec.title}: ${a}`);
    if (daily && rec.status === "active" && l && l.spend >= rec.daily * Number(env.WASTE_LIMIT_DAYS || 3) && l.conv === 0) {
      adv.push(`🛑 ${rec.title}: खर्च व्यर्थ भयो — Pause गर्ने सुझाव (तलको बटन)।`);
      sugg.push({ text: `🛑 सुझाव: ${rec.title} रोक्ने? (आफैं रोकिएको छैन)
खर्च धेरै भयो तर एउटा पनि सन्देश आएन।`, kb: kb([[{ text: "⏸ Pause गर्ने (OFF)", callback_data: "pa:" + rec.id }, { text: "✖️ चलिरहन दिने", callback_data: "ke:0" }]]) });
    }
    if (daily && rec.status === "active") {
      try {
        const m = await optimize(env, rec, sugg);
        await putJ(env, "c:" + id, rec);
        for (const x of m) adv.push(`🤖 ${rec.title}: ${x}`);
      } catch {
      }
    }
    if (daily && rec.status === "active") {
      try {
        const ads = await meta(env, "GET", `${rec.id}/ads`, { fields: "effective_status,name" });
        const bad = (ads.data || []).filter((a2) => /DISAPPROVED|WITH_ISSUES/.test(a2.effective_status));
        if (bad.length) adv.push(`⛔ ${rec.title}: ${bad.length} वटा Ad Meta ले अस्वीकार गर्‍यो (Ads Manager → Account Quality हेर्नुहोस्)`);
      } catch {
      }
    }
  }
  if (!out.length) return daily ? null : say(env, "📊 सक्रिय Campaign छैन।", kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]]));
  const rr = await say(env, `📊 ${daily ? "दैनिक Report" : "Report"}

${out.join("\n\n")}${adv.length ? "\n\n" + adv.join("\n") : ""}`, kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }, { text: "📋 Campaigns", callback_data: "ls:0" }]]));
  for (const g of sugg) await say(env, g.text, g.kb);
  return rr;
}
__name(fullReport, "fullReport");
async function onMessage(env, msg) {
  const t = esc(msg.text).trim();
  const low = t.toLowerCase();
  if (low === "/start" || low === "/menu") return say(env, "👋 StudyNotes Ads Bot तयार छ।\n\n➕ नयाँ Ad बनाउँछ (तपाईंले Approve नगरेसम्म खर्च हुँदैन)\n📊 Report, ⏸ Pause, ▶️ Resume, ⛔ Stop र 💰 बजेट यहीँबाट।", MENU);
  if (t.startsWith("➕") || low.startsWith("/newad")) {
    const m = t.match(/\b(SN[A-Z0-9]{3,8})\b/i);
    if (!m && t.startsWith("➕")) return productPicker(env);
    return newAd(env, m && m[1]);
  }
  if (low === "/cleanup") return cleanAsk(env);
  if (t.startsWith("⚙️") || low === "/settings") return settingsCard(env);
  if (t.startsWith("📊") || low === "/report") return fullReport(env, false);
  if (t.startsWith("📋") || low === "/campaigns") return listCampaigns(env);
  if (t.startsWith("⏸")) return bulk(env, "PAUSED");
  if (t.startsWith("▶️")) return bulk(env, "ACTIVE");
  if (t.startsWith("⛔")) return bulk(env, "ARCHIVED");
  if (low === "/check") {
    try {
      const a = await meta(env, "GET", acct(env), { fields: "name,account_status,currency,amount_spent" });
      return say(env, `✅ Meta जडान ठीक
🏷 ${a.name}
💱 ${a.currency}
📌 status ${a.account_status}
💸 कुल खर्च ${major(env, a.amount_spent)}`);
    } catch (e) {
      return say(env, "❗ " + String(e.message).slice(0, 400));
    }
  }
  return say(env, "तलको बटन प्रयोग गर्नुहोस् 👇", MENU);
}
__name(onMessage, "onMessage");
var index_default = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/setup" && url.searchParams.get("key") === env.TG_SECRET) {
      const hook = `${url.origin}/tg`;
      const r = await tg(env, "setWebhook", { url: hook, secret_token: env.TG_SECRET, allowed_updates: ["message", "callback_query"] });
      await say(env, "✅ Ads Bot जडान भयो। /start लेख्नुहोस्।", MENU).catch(() => {
      });
      return new Response(JSON.stringify({ webhook: hook, telegram: r, meta_token: !!env.META_TOKEN, account: !!env.AD_ACCOUNT_ID, page: !!env.PAGE_ID, kv: !!env.ADS, gemini: !!env.GEMINI_API_KEY }, null, 2), { headers: { "content-type": "application/json" } });
    }
    if (url.pathname === "/tg" && req.method === "POST") {
      if (req.headers.get("x-telegram-bot-api-secret-token") !== env.TG_SECRET) return new Response("no", { status: 403 });
      const u = await req.json().catch(() => null);
      if (!u) return new Response("ok");
      const from = String(((u.message || {}).chat || {}).id || ((u.callback_query || {}).message || {}).chat?.id || "");
      if (from !== String(env.TG_OWNER_CHAT_ID)) return new Response("ok");
      ctx.waitUntil((async () => {
        try {
          env = await withCfg(env);
          await withDeadline((async () => {
            if (u.callback_query) {
              const d = String(u.callback_query.data);
              if (d.startsWith("ls:")) {
                await tg(env, "answerCallbackQuery", { callback_query_id: u.callback_query.id });
                await listCampaigns(env);
              } else await onCallback(env, u.callback_query);
            } else if (u.message && u.message.text) await onMessage(env, u.message);
            else if (u.message && (u.message.photo || u.message.video || u.message.document)) await onMedia(env, u.message);
          })(), 27e3);
        } catch (e) {
          await say(env, "❗ " + String(e.message || e).slice(0, 500)).catch(() => {
          });
        }
      })());
      return new Response("ok");
    }
    return new Response("StudyNotes Ads Bot");
  },
  async scheduled(_e, env0, ctx) {
    ctx.waitUntil((async () => {
      const env = await withCfg(env0);
      await fullReport(env, true);
      const ended = await expire(env);
      await rotate(env, ended);
    })().catch((e) => say(env0, "❗ " + String(e).slice(0, 300)).catch(() => {
    })));
  }
};
export {
  AdWorkflow,
  index_default as default
};
