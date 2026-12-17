import { WorkflowEntrypoint } from "cloudflare:workers";
/* StudyNotes Ads Bot — Meta (Facebook/Instagram) Click-to-WhatsApp Ads को स्वचालित सहायक
 * Telegram बाट: ✅ Approve / ❌ Reject / ⏸ Pause / ▶️ Resume / ⛔ Stop / 💰 Budget / 📊 Report
 * सुरक्षा: Ad सधैं PAUSED बन्छ → तपाईंले Approve नथिचेसम्म एक रुपैयाँ पनि खर्च हुँदैन।
 */
const now = () => Date.now();
const esc = t => String(t == null ? "" : t);
const GRAPH = env => `https://graph.facebook.com/${env.GRAPH_VERSION || "v24.0"}`;
const OFFSET = env => Number(env.CURRENCY_OFFSET || 100);
const major = (env, minor) => Math.round(Number(minor || 0) / OFFSET(env) * 100) / 100;
const acct = env => String(env.AD_ACCOUNT_ID).startsWith("act_") ? String(env.AD_ACCOUNT_ID) : "act_" + env.AD_ACCOUNT_ID;
const getJ = async (env, k, d = null) => { try { const v = await env.ADS.get(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const putJ = (env, k, v) => env.ADS.put(k, JSON.stringify(v));

/* ---------- Telegram ---------- */
async function tg(env, method, body, isForm) {
  const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, { method: "POST", headers: isForm ? undefined : { "content-type": "application/json" }, body: isForm ? body : JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
const say = (env, text, extra = {}) => tg(env, "sendMessage", { chat_id: env.TG_OWNER_CHAT_ID, text: text.slice(0, 4000), disable_web_page_preview: true, ...extra });
const MENU = { reply_markup: { keyboard: [[{ text: "➕ नयाँ Ad" }, { text: "📊 Report" }], [{ text: "📋 Campaigns" }, { text: "⏸ सबै Pause" }], [{ text: "▶️ सबै Resume" }, { text: "⛔ सबै Stop" }], [{ text: "⚙️ Settings" }]], resize_keyboard: true } };
const kb = rows => ({ reply_markup: { inline_keyboard: rows } });

/* ---------- Meta Marketing API ---------- */
async function meta(env, method, path, params = {}) {
  const url = `${GRAPH(env)}/${path}`;
  const init = method === "GET" ? undefined : { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...params, access_token: env.META_TOKEN }) };
  const qs = method === "GET" ? "?" + new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)])), access_token: env.META_TOKEN }) : "";
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000); let r; try { r = await fetch(url + qs, { ...(init || {}), signal: ctl.signal }); } catch (e) { throw new Error(e && e.name === "AbortError" ? "Meta ले ढिलो जवाफ दियो (timeout)" : String(e.message || e)); } finally { clearTimeout(tm); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = j.error || {}; throw new Error(`Meta ${r.status}: ${e.error_user_msg || e.message || JSON.stringify(j).slice(0, 200)}${e.code ? " (code " + e.code + (e.error_subcode ? "/" + e.error_subcode : "") + ")" : ""}`); }
  return j;
}
async function uploadImage(env, imgUrl) {
  const ck = "imh:" + imgUrl; try { const h = await env.ADS.get(ck); if (h) return h; } catch {}
  const hash = await uploadImage0(env, imgUrl); try { await env.ADS.put(ck, hash, { expirationTtl: 2592000 }); } catch {} return hash;
}
async function uploadImage0(env, imgUrl) {
  const b = await (await fetch(imgUrl)).blob(); const fd = new FormData(); fd.append("access_token", env.META_TOKEN); fd.append("filename", b, "cover.jpg");
  const r = await fetch(`${GRAPH(env)}/${acct(env)}/adimages`, { method: "POST", body: fd }); const j = await r.json().catch(() => ({}));
  const first = j.images && Object.values(j.images)[0]; if (!first || !first.hash) throw new Error("Image upload: " + JSON.stringify(j).slice(0, 200)); return first.hash;
}

/* ---------- Catalog ---------- */
async function catalog(env) {
  const r = await fetch(`${env.SITE_ORIGIN}/data/products.json?cb=${Math.floor(now() / 600000)}`); const j = await r.json();
  return (j.products || []).filter(p => p.status === "published" && p.availability !== "soldout");
}
const priceOf = p => (p.offerActive && Number(p.offerPrice) > 0) ? Number(p.offerPrice) : Number(p.regularPrice);
const abs = (env, u) => /^https?:/.test(u) ? u : `${env.SITE_ORIGIN}/${String(u).replace(/^\//, "")}`;
async function pickProduct(env, cat, forced) {
  if (forced) { const p = cat.find(x => String(x.id).toUpperCase() === String(forced).toUpperCase()); if (p) return p; }
  const hist = await getJ(env, "hist", {});                                   // कमभन्दा कम विज्ञापन गरिएको Ebook पहिले
  return [...cat].sort((a, b) => (hist[a.id] || 0) - (hist[b.id] || 0) || (b.featured ? 1 : 0) - (a.featured ? 1 : 0))[0];
}

/* ---------- Gemini (विज्ञापन लेख्ने) ---------- */
async function gemModels(env, deep = false) {
  const key = deep ? "gem_models_deep" : "gem_models"; const c = await env.ADS.get(key).catch(() => null); if (c) { try { return JSON.parse(c); } catch {} }
  let list = [];
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": env.GEMINI_API_KEY } });
    if (r.ok) { const j = await r.json(); list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace(/^models\//, "")).filter(n => (deep ? /^gemini-[\d.]+-(flash|pro)/ : /^gemini-[\d.]+-flash/).test(n) && !/(tts|image|live|embed|audio|robot|computer|exp|thinking|vision)/.test(n)).sort((a, b) => parseFloat(b.split("-")[1]) - parseFloat(a.split("-")[1]) || (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0) || (deep ? (/pro/.test(b) ? 1 : 0) - (/pro/.test(a) ? 1 : 0) : 0)).slice(0, deep ? 4 : 3); }
  } catch {}
  if (!list.includes("gemini-flash-lite-latest")) list.push("gemini-flash-lite-latest");
  await env.ADS.put(key, JSON.stringify(list), { expirationTtl: 86400 }).catch(() => {}); return list;
}
async function gemJson(env, sys, user, deep = false) {
  if (!env.GEMINI_API_KEY) return null; const T0 = Date.now();
  for (const model of await gemModels(env, deep)) {
    if (deep && Date.now() - T0 > 150000) return null;
    for (const think of deep ? (/^gemini-3/.test(model) ? [{ thinkingLevel: "high" }, null] : /^gemini-2\.5/.test(model) ? [{ thinkingBudget: 4096 }, null] : [null]) : /^gemini-3/.test(model) ? [{ thinkingLevel: "minimal" }, null] : /^gemini-2\.5/.test(model) ? [{ thinkingBudget: 0 }, null] : [null]) {
      try {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), deep ? 70000 : 12000);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.8, maxOutputTokens: deep ? 8000 : 1500, responseMimeType: "application/json", ...(think ? { thinkingConfig: think } : {}) } }) });
        clearTimeout(tm);
        if (r.ok) { const j = await r.json(); const raw = ((((j.candidates || [])[0] || {}).content || {}).parts || []).filter(x => !x.thought).map(x => x.text || "").join("").trim(); try { return JSON.parse(raw.replace(/^```json\s*|```$/g, "")); } catch { break; } }
        if (r.status !== 400) break;
      } catch { break; }
    }
  }
  return null;
}
/* Meta Advertising Policy अनुसार: ग्यारेन्टी, झुटो प्रमाण, व्यक्तिगत विशेषता (बेरोजगार, कर्जा आदि) सोधिने वाक्य रोक्ने */
const BAN = /(ग्यारेन्टी|guarantee|100\s?%|पक्का\s*(जागिर|job)|जागिर\s*पक्का|visa\s*(पक्का|guarantee)|लाखौं|लाख\s*कमा|रातारात|धनी|बेरोजगार|तपाईं(को)?\s*(ऋण|कर्जा|तौल|उमेर)|मोटो|दिमाग|ठग|fake|scam|नि:?शुल्क\s*पैसा|earn\s*(lakh|money fast))/i;
const clean = (t, max) => esc(t).replace(/\s+/g, " ").trim().slice(0, max);
function fallbackCopy(p, env) {
  const price = priceOf(p);
  return [
    { angle: "career", headline: clean(`${p.short || p.title} — नेपालीमा`, 40), primary: clean(`📘 ${p.short || p.title}\n✅ सरल नेपाली भाषामा चरणबद्ध सिकाइ\n📱 मोबाइलमै पढ्न मिल्ने Ebook\n💰 रु. ${price} मात्र\n👇 WhatsApp मा सन्देश पठाउनुहोस्`, 500), desc: "Digital Ebook", autofill: `${p.id} Ebook बारे जानकारी चाहियो` },
    { angle: "practical", headline: clean("पढ्नुहोस्, अभ्यास गर्नुहोस्", 40), primary: clean(`🎯 व्यावहारिक सीप सिक्न सुरु गर्नुहोस्।\n📘 ${p.short || p.title}\n🎁 Bonus Resources सहित\n💬 थप जानकारीका लागि WhatsApp मा सोध्नुहोस्।`, 500), desc: "Bonus सहित", autofill: `${p.id} को बारेमा जानकारी चाहियो` },
    { angle: "offer", headline: clean(`रु. ${price} मा Ebook`, 40), primary: clean(`💡 सही तयारीको पहिलो कदम।\n📘 ${p.short || p.title}\n💰 रु. ${price}\n📲 Order गर्न WhatsApp मा सन्देश पठाउनुहोस्।`, 500), desc: "Order WhatsApp मा", autofill: `${p.id} Order गर्न चाहन्छु` },
  ];
}
const COPY_POLICY = `STRICT POLICY: use only the facts given; never promise a job, visa, income or any result; no fake ratings, sold counts, countdowns or scarcity; do not address personal attributes (do not ask "are you unemployed / in debt / how old are you"); no exaggeration, no clickbait, no misleading claims; no casual buddy-style words (never use words like सोध्नुस्, आइपुग्छ, लेख्नुस्, जानुहोस्-style casual phrasing; always formal, polite and professional).`;
const COPY_SCHEMA = `{"angle":"short label","headline":"<=36 chars","primary":"<=380 chars, 4-6 short lines with emojis 📘✅💡🎯📱","desc":"<=28 chars","autofill":"WhatsApp first message, mentions the ebook ID"}`;
const factsOf = p => `ID: ${p.id}\nTitle: ${p.title}\nShort: ${p.short || ""}\nSummary: ${esc(p.summary).slice(0, 400)}\nWho for: ${[].concat(p.forWho || []).slice(0, 4).join(" | ")}\nOutcomes: ${[].concat(p.learningOutcomes || []).slice(0, 5).join(" | ")}\nPages: ${p.pages}, Chapters: ${p.chapters}\nPrice: Rs ${priceOf(p)}${p.offerActive ? ` (regular Rs ${p.regularPrice})` : ""}\nBonus: ${(p.bonus && p.bonus.enabled) ? "Yes (workbook, forms, CV/interview kit...)" : "No"}`;
const normV = (arr, p) => (Array.isArray(arr) ? arr : []).map(x => ({ angle: clean(x.angle, 12), headline: clean(x.headline, 40), primary: esc(x.primary).trim().slice(0, 600), desc: clean(x.desc, 30), autofill: clean(x.autofill || `${p.id} बारे जानकारी चाहियो`, 120) })).filter(x => x.headline && x.primary && !BAN.test(x.headline + " " + x.primary + " " + x.desc));
async function makeCopy(env, p) {
  const sys = `You write Facebook/Instagram ads (Click-to-WhatsApp) for StudyNotes, a Nepali digital-ebook store. Output ONLY JSON: {"variants":[${COPY_SCHEMA}]} — exactly 3 variants with different angles (career/future benefit, practical learning, price+bonus offer). Language: formal, polite, professional Nepali in Devanagari (English terms allowed). Strong, motivating and clear value; end with a call to message us on WhatsApp.\n${COPY_POLICY}`;
  const o = await gemJson(env, sys, factsOf(p));
  let v = normV(o && o.variants, p);
  if (v.length < 3) v = fallbackCopy(p, env);
  return v.slice(0, 3);
}
/* ---- गहिरो प्रक्रिया: Research → ६ Draft → Editor ले जाँचेर उत्कृष्ट ३ ---- */
async function researchBrief(env, p, cat) {
  const sys = `You are a senior direct-response strategist for Click-to-WhatsApp ads that sell Nepali digital job-skill ebooks (StudyNotes). Study the product and output ONLY JSON: {"persona":"who exactly buys this and why (1 sentence)","pains":["3-5 honest, non-sensitive learner worries, e.g. not knowing where to start"],"desires":["3 positive outcomes the learner wants"],"objections":["3 likely doubts, each with an honest answer taken ONLY from the facts"],"hooks":[{"angle":"label","line":"Nepali hook <=60 chars"}] (5 hooks, strongest first),"proof":["facts only from the product data: pages, chapters, bonus resources, formats"],"offer":"how to present the price/bonus honestly"}. Never invent numbers, ratings, testimonials or promises. Never use sensitive attributes.`;
  const demand = (cat || []).map(x => `${x.id}: ${x.short || x.title} | ${x.category}`).join("\n");
  return (await gemJson(env, sys, `${factsOf(p)}\nCategory: ${p.category}\nTags: ${[].concat(p.tags || []).join(", ")}\nCareer relevance: ${[].concat(p.careerRelevance || []).slice(0, 5).join(" | ")}\n\nSTORE CATALOG\n${demand}`, true)) || {};
}
async function draftCopies(env, p, brief) {
  const sys = `You write Facebook/Instagram ads (Click-to-WhatsApp) for StudyNotes, a Nepali digital-ebook store. Using the strategy brief, output ONLY JSON: {"variants":[${COPY_SCHEMA}]} — exactly 6 variants with clearly different angles (career/future benefit, practical learning, price+bonus offer, problem→solution, curiosity question, step-by-step first step). Language: formal, polite, professional Nepali in Devanagari (English terms allowed). Open with a strong hook line, show concrete value from the facts, end with a polite call to message us on WhatsApp.\n${COPY_POLICY}`;
  const o = await gemJson(env, sys, `${factsOf(p)}\n\nSTRATEGY BRIEF\n${JSON.stringify(brief).slice(0, 3000)}`, true);
  return normV(o && o.variants, p).slice(0, 6);
}
async function reviewCopies(env, p, drafts) {
  const sys = `You are a strict senior Meta Ads copy editor and policy reviewer for Nepali. You receive draft ad variants. Score each 1-10 on: hook strength, clarity of the benefit, specificity (facts only), WhatsApp call-to-action, Meta policy safety (no guarantees, no personal-attribute targeting language, no clickbait), and correct formal, polite, professional Nepali. Improve weak lines while keeping every fact true. Output ONLY JSON: {"final":[${COPY_SCHEMA}] (the 3 best, with mutually different angles, edited),"notes":"one short Nepali sentence on what you improved"}.\n${COPY_POLICY}`;
  const o = await gemJson(env, sys, `${factsOf(p)}\n\nDRAFTS\n${JSON.stringify(drafts).slice(0, 6000)}`, true);
  let v = normV(o && o.final, p); const seen = new Set(v.map(x => x.angle));
  for (const d of drafts) { if (v.length >= 3) break; if (!seen.has(d.angle)) { v.push(d); seen.add(d.angle); } }
  if (v.length < 3) v = [...v, ...fallbackCopy(p, env)];
  return { copies: v.slice(0, 3), notes: clean(o && o.notes, 200) };
}


/* ---------- Audience Intelligence: Website/Product डाटा विश्लेषण → Meta Targeting ---------- */
const EDU = { "high_school": [1, 4, 13], "undergrad": [2, 5, 6], "alumni": [3], "grad": [7, 8, 9, 10, 11] };
async function analyzeAudience(env, p, cat, brief) {
  const learned = await getJ(env, "aud", {});                                  // पहिलेका Ad बाट सिकेको नतिजा
  const demand = cat.map(x => `${x.id}: ${x.short || x.title} | ${x.category} | sold:${x.soldCopies || "?"}`).join("\n");
  const sys = `You are a Meta Ads audience strategist for StudyNotes (Nepali digital ebooks teaching job skills). Analyse the product and the store data and output ONLY JSON:
{"interests":["<=8 short Meta interest search keywords in English that real buyers follow. Mix: 3-4 CORE intent interests (the exact skill/job this ebook teaches, job seeking, skill courses) + 3-4 ADJACENT interests (related tools, careers, exams, certifications). Each must be a real, specific Meta interest (e.g. 'Microsoft Office','Data entry','Job hunting','Supermarket','Accounting'); never generic ones like 'Facebook','Education','Internet','Shopping'>"],
 "majors":["<=3 Meta fields of study e.g. 'Computer Science','Business Administration','Management'>"],
 "education":["high_school"|"undergrad"|"alumni"|"grad" ... choose the levels whose people would understand the value and can afford it],
 "age_min":18-24,"age_max":30-55,
 "diaspora":true|false (are Nepali people working/living abroad likely buyers of this ebook?),
 "reason":"1-2 short Nepali sentences explaining why this audience will buy"}
Base choices on the product's category, who it is for, outcomes and career relevance, and on what has performed. Never use sensitive attributes (health, religion, politics, finances/debt, race, sexuality). Keep it broad enough for a small daily budget.`;
  const user = `PRODUCT\nID: ${p.id}\nTitle: ${p.title}\nCategory: ${p.category}\nTags: ${[].concat(p.tags || []).join(", ")}\nWho for: ${[].concat(p.forWho || []).slice(0, 5).join(" | ")}\nCareer relevance: ${[].concat(p.careerRelevance || []).slice(0, 5).join(" | ")}\nOutcomes: ${[].concat(p.learningOutcomes || []).slice(0, 5).join(" | ")}\nPrice: ${priceOf(p)}\n\nSTORE CATALOG (demand signals)\n${demand}\n\nLEARNED RESULTS (audience -> spend, conversations)\n${JSON.stringify(learned).slice(0, 600)}${brief ? `\n\nSTRATEGY BRIEF\n${JSON.stringify(brief).slice(0, 1800)}` : ""}`;
  const o = await gemJson(env, sys, user, !!brief) || {};
  const arr = (x, n) => (Array.isArray(x) ? x : []).map(v => clean(v, 40)).filter(Boolean).slice(0, n);
  const edu = [...new Set(arr(o.education, 4).flatMap(k => EDU[k] || []))];
  return { fallbackKeys: [...[].concat(p.tags || []).slice(0, 4), p.category].map(v => clean(v, 40)).filter(Boolean), interests: arr(o.interests, 8).length ? arr(o.interests, 8) : [p.category, ...[].concat(p.tags || []).slice(0, 4)].map(v => clean(v, 40)).filter(Boolean), majors: arr(o.majors, 3), edu: edu.length ? edu : [2, 3, 5, 6, 4], ageMin: Math.max(18, Math.min(24, Number(o.age_min) || Number(env.AGE_MIN || 18))), ageMax: Math.max(30, Math.min(55, Number(o.age_max) || Number(env.AGE_MAX || 45))), diaspora: o.diaspora !== false, reason: clean(o.reason, 220) || "Ebook को विषय र पाठकको शिक्षा/रुचि अनुसार छानिएको।" };
}
let SDBG = [], DBGMSG = [];
async function searchIds(env, type, q, extra = {}) {
  try { const j = await meta(env, "GET", "search", { type, q, limit: type === "adinterest" ? 8 : 5, ...extra }); const d = j.data || [];
    if (type !== "adinterest") { const ql = String(q || "").toLowerCase(); const best = d.find(x => String(x.name).toLowerCase() === ql) || d.find(x => String(x.name).toLowerCase().includes(ql)) || d[0]; return best ? [{ id: best.id, name: best.name }] : []; }   // विषय: नाम मिल्ने पहिले (जस्तै "Management" → "Sport Management" होइन)
    const pk = pickInterest(d, q); if (!pk) SDBG.push(`"${q}": Meta मा भेटिएन (${d.length} नतिजा)`);
    return [pk].filter(Boolean).map(x => ({ id: x.id, name: x.name }));   // नाम मिल्ने + उचित आकारको Interest छान्ने
  } catch (e) { SDBG.push(`"${q}": ${String(e.message).slice(0, 90)}`); return []; }
}
const isz = x => Number(x.audience_size_upper_bound || x.audience_size_lower_bound || x.audience_size || 0);
function pickInterest(list, q) {
  const ql = String(q || "").toLowerCase().trim(), MIN = 150000, MAX = 300000000;
  const ok = list.filter(x => x && x.id && x.name && !x.disable_reason);
  const good = ok.filter(x => { const z = isz(x); return !z || (z >= MIN && z <= MAX); });          // आकार थाहा नभए पनि राख्ने; धेरै सानो/ठूलो छोड्ने
  const pool = good.length ? good : ok; if (!pool.length) return null;
  const score = x => { const n = x.name.toLowerCase(); return (n === ql ? 100 : n.includes(ql) || ql.includes(n) ? 50 : 0) + (isz(x) ? Math.min(20, Math.log10(isz(x))) : 0); };
  return pool.slice().sort((a, b) => score(b) - score(a))[0];
}
async function relatedInterests(env, seeds, have) {            // Meta को सुझाव: मिल्दाजुल्दा Interest थप्ने (सानो बजेटमा पनि पर्याप्त पहुँच)
  if (!seeds.length) return [];
  try { const j = await meta(env, "GET", "search", { type: "adinterestsuggestion", interest_list: JSON.stringify(seeds.slice(0, 3).map(x => x.name)), limit: 12 });
    return (j.data || []).filter(x => x && x.id && x.name && !x.disable_reason && !have.find(h => h.id === x.id) && (!isz(x) || (isz(x) >= 150000 && isz(x) <= 300000000))).slice(0, 3).map(x => ({ id: x.id, name: x.name })); } catch { return []; }
}
async function resolveTargets(env, prof) {
  SDBG = []; const one = async (type, q) => (await searchIds(env, type, q))[0];
  const seq = async (arr, type) => { const out = []; for (let i = 0; i < arr.length; i += 4) out.push(...await Promise.all(arr.slice(i, i + 4).map(q => one(type, q)))); return out; };   // ४-४ वटा गरेर (Meta rate-limit बचाउन)
  const [ir, mr, expat] = await Promise.all([
    seq(prof.interests, "adinterest"), seq(prof.majors, "adeducationmajor"),
    (async () => { let e = await env.ADS.get("expat_nepal").catch(() => null); e = e ? JSON.parse(e) : null;
      if (!e) { try { const j = await meta(env, "GET", "search", { type: "adTargetingCategory", class: "behaviors", limit: 1000 }); const f = (j.data || []).find(x => /expat/i.test(x.name) && /nepal/i.test(x.name)); if (f) { e = { id: f.id, name: f.name }; await env.ADS.put("expat_nepal", JSON.stringify(e), { expirationTtl: 604800 }); } } catch {} }
      return e; })()]);
  const interests = []; for (const r of ir) if (r && !interests.find(i => i.id === r.id)) interests.push(r);
  if (interests.length < 2) {   // Gemini का शब्द Meta मा नभेटे: Ebook को Tag/Category बाट फेरि खोज्ने
    const fb = [...new Set([...(prof.fallbackKeys || []), "Job hunting"])].filter(k => !prof.interests.includes(k)).slice(0, 6);
    for (const r of await seq(fb, "adinterest")) if (r && !interests.find(i => i.id === r.id)) interests.push(r);
  }
  for (const r of await relatedInterests(env, interests, interests)) if (interests.length < 10) interests.push(r);
  const good = await validateInterests(env, interests.slice(0, 8));   // subrequest बचाउन अधिकतम ८
  return { interests: good, majors: mr.filter(Boolean), expat, dbg: SDBG.slice(0, 4) };
}
/* हरेक Interest Meta ले साँच्चै स्वीकार्छ कि छैन जाँच्ने (अमान्य भए flexible_spec नै अस्वीकृत हुन्छ) */
async function validateInterests(env, list) {
  const ok = [];
  for (let i = 0; i < list.length; i += 5) {
    const res = await Promise.all(list.slice(i, i + 5).map(async it => {
      try { await meta(env, "GET", `${acct(env)}/delivery_estimate`, { targeting_spec: { age_min: 18, age_max: 65, geo_locations: { countries: [env.COUNTRY || "NP"] }, flexible_spec: [{ interests: [{ id: it.id, name: it.name }] }] }, optimization_goal: "CONVERSATIONS" }); return it; }
      catch (e) { SDBG.push(`✗ "${it.name}": ${String(e.message).slice(0, 110)}`); return null; }
    }));
    ok.push(...res.filter(Boolean));
  }
  return ok;
}
/* Meta ले अमान्य भनेको Interest ID हटाउने (बाँकी राख्ने); केही नबाँकी भए flexible_spec बाट interests नै हटाउने */
function stripInterestIds(t, ids) {
  const sp = JSON.parse(JSON.stringify(t)); let changed = false;
  sp.flexible_spec = (sp.flexible_spec || []).map(f => { if (!f.interests) return f; const k = f.interests.filter(x => !ids.includes(String(x.id))); if (k.length !== f.interests.length) changed = true; const o = { ...f }; if (k.length) o.interests = k; else delete o.interests; return o; }).filter(f => Object.keys(f).length);
  if (!sp.flexible_spec.length) delete sp.flexible_spec;
  return changed ? sp : null;
}
const DIASPORA = env => String(env.DIASPORA_COUNTRIES || "AE,QA,SA,KW,BH,OM,MY,KR,JP,AU,GB,US,CA,IL").split(",").map(x => x.trim()).filter(Boolean);
/* एकदमै संकुचित भएर Meta ले अस्वीकार गरे: क्रमशः शिक्षा → रुचि हटाउँदै फेरि प्रयास */
function targetingTiers(env, kind, prof, tg) {
  const base = { age_min: prof.ageMin, age_max: prof.ageMax };
  const flex = (withEdu, withInt) => { const g = {}; if (withInt && tg.interests.length) g.interests = tg.interests; if (withEdu && tg.majors.length) g.education_majors = tg.majors; return Object.keys(g).length ? [g] : undefined; };
  const build = (withEdu, withInt, off) => {
    const advOn = !off && kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1";
    const t = { ...(advOn ? { age_min: Math.min(25, prof.ageMin), age_max: 65, age_range: [prof.ageMin, prof.ageMax] } : base), geo_locations: { countries: kind === "NP" ? [env.COUNTRY || "NP"] : DIASPORA(env) }, targeting_automation: { advantage_audience: !off && kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1" ? 1 : 0 } };
    if (withEdu && !advOn) t.education_statuses = prof.edu;       // Advantage+ मा शिक्षा Meta आफैं बुझ्छ; कडा सीमा राख्दा अस्वीकार हुन्छ
    const f = flex(withEdu, withInt); const bh = kind === "DIASPORA" && tg.expat ? [{ id: tg.expat.id, name: tg.expat.name }] : null;
    if (f || bh) { t.flexible_spec = []; if (f) t.flexible_spec.push(f[0]); if (bh) t.flexible_spec.push({ behaviors: bh }); }
    return t;
  };
  const adv = kind === "NP" && (env.ADVANTAGE_AUDIENCE || "1") === "1", mk = (e, i2, label) => ({ t: build(e, i2), alt: adv ? build(e, i2, true) : undefined, label });
  return [mk(true, true, "शिक्षा + रुचि"), mk(false, true, "रुचि मात्र"), mk(true, false, "शिक्षा मात्र"), mk(false, false, "सामान्य")];   // हरेकमा पहिले Advantage+ (सुझावसहित), नमिले मात्र कडा Audience
}

/* ---------- Ad बनाउने (सधैं PAUSED) ---------- */
async function buildAd(env, p, forcedCopy, cat, pre) {
  const campP = meta(env, "POST", `${acct(env)}/campaigns`, { name: `SN | ${p.id} | ${new Date().toISOString().slice(0, 10)}`, objective: "OUTCOME_ENGAGEMENT", status: "PAUSED", special_ad_categories: [], buying_type: "AUCTION", is_adset_budget_sharing_enabled: false }); campP.catch(() => {});
  try { return await buildAdInner(env, p, forcedCopy, cat, campP, pre); }
  catch (e) { try { const c = await campP; await meta(env, "POST", c.id, { status: "DELETED" }); } catch {} throw e; }   // अधुरो बनेको Campaign सफा गर्ने
}
async function buildAdInner(env, p, forcedCopy, cat, campP, pre) {
  const total = Math.min(Number(env.DAILY_BUDGET || 5), Number(env.MAX_DAILY_BUDGET || 8));
  cat = cat || await catalog(env);
  const imgs = [p.cover, ...(((p.preview || {}).pages) || [])].filter(Boolean).slice(0, 3); while (imgs.length < 3) imgs.push(p.cover);
  const upP = Promise.all([...new Set(imgs)].map(u => uploadImage(env, abs(env, u)))); upP.catch(() => {});      // फोटो अपलोड, कपी र Audience एकैसाथ
  const [copies, prof] = pre ? [pre.copies, pre.prof] : await Promise.all([forcedCopy || makeCopy(env, p), analyzeAudience(env, p, cat)]); const tg = pre ? pre.tg : await resolveTargets(env, prof);
  const kinds = prof.diaspora && tg.expat && total >= 2 * Number(env.META_MIN_SET || 2) ? ["NP", "DIASPORA"] : ["NP"];   // Meta ले प्रति Ad Set ~$2 माग्छ: कुल बजेट $4 भन्दा कम भए विदेश सेट बनाउँदैन
  const learned = await getJ(env, "aud", {}); const lc = k => (learned[k] && learned[k].conv > 0) ? learned[k].spend / learned[k].conv : null;
  const base = Number(env.SPLIT_NP || 0.8); let split = kinds.length === 1 ? { NP: 1 } : { NP: base, DIASPORA: 1 - base };
  if (kinds.length === 2 && lc("NP") && lc("DIASPORA") && Math.max(lc("NP"), lc("DIASPORA")) / Math.min(lc("NP"), lc("DIASPORA")) >= 1.5) { const w = lc("NP") < lc("DIASPORA") ? "NP" : "DIASPORA"; split = { NP: w === "NP" ? Math.min(0.9, base + 0.1) : Math.max(0.6, base - 0.2), DIASPORA: w === "NP" ? Math.max(0.1, 1 - base - 0.1) : Math.min(0.4, 1 - base + 0.2) }; }   // सिकेको नतिजा: सस्तो Audience लाई बढी बजेट
  const MINB = Number(env.MIN_SET_BUDGET || 1), dl = {};       // Meta को न्यूनतम बजेट (~$1) भन्दा कम नहुने
  for (const k of kinds) dl[k] = Math.round(total * split[k] * 100) / 100;
  if (kinds.length === 2) { const lo = kinds.find(k => dl[k] < MINB), hi = kinds.find(k => k !== lo); if (lo) { dl[hi] = Math.round((dl[hi] - (MINB - dl[lo])) * 100) / 100; dl[lo] = MINB; } }
  const hashes = await upP; while (hashes.length < 3) hashes.push(hashes[0]);
  const camp = await campP;
  const crs = await Promise.all([0, 1, 2].map(async i => { const c = copies[i];
    const cr = await meta(env, "POST", `${acct(env)}/adcreatives`, { name: `${p.id} creative ${i + 1}`, object_story_spec: { page_id: env.PAGE_ID, link_data: { name: c.headline, message: c.primary, description: c.desc, image_hash: hashes[i], link: "https://api.whatsapp.com/send", call_to_action: { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP" } }, page_welcome_message: { type: "VISUAL_EDITOR", version: 2, landing_screen_type: "welcome_message", media_type: "text", text_format: { customer_action_type: "autofill_message", message: { text: "नमस्ते! StudyNotes मा स्वागत छ 🙏 तलको सन्देश पठाउनुहोस्, हामी शीघ्र जानकारी दिनेछौं।", autofill_message: { content: c.autofill } } } } } } });
    return cr.id; }));
  const notes = []; DBGMSG = [];
  const built = await Promise.all(kinds.map(async kind => {
    const daily = dl[kind]; let made = null, used = "", skipped = false, applied = null;
    outer: for (const tier of targetingTiers(env, kind, prof, tg).slice((pre && pre.start && pre.start[kind]) || 0)) {
      for (const tt of [tier.t, ...(tier.alt ? [tier.alt] : [])]) {
        const altTag = tt !== tier.t ? " (Advantage+ बिना)" : "";
        let cur = tt;
        for (let attempt = 0; attempt < 4; attempt++) {
        try { made = await meta(env, "POST", `${acct(env)}/adsets`, { name: `${p.id} | ${kind === "NP" ? "Nepal" : "Nepali abroad"} | ${tier.label}${altTag}`, campaign_id: camp.id, destination_type: "WHATSAPP", billing_event: "IMPRESSIONS", optimization_goal: "CONVERSATIONS", bid_strategy: "LOWEST_COST_WITHOUT_CAP", daily_budget: String(Math.round(daily * OFFSET(env))), promoted_object: { page_id: env.PAGE_ID, whatsapp_phone_number: env.WA_NUMBER }, targeting: cur, status: "PAUSED" }); used = tier.label + altTag; applied = cur; break outer; }
        catch (e) {
          const m = String(e.message);
          const bad = [...m.matchAll(/Interests? with ID (\w+)/gi)].map(x => x[1]);
          if (bad.length && attempt < 3) { const nx = stripInterestIds(cur, bad); if (nx) { notes.push(`अमान्य Interest हटाइयो (ID ${bad.join(",")})`); cur = nx; continue; } }
          if (kind === "DIASPORA" && /budget/i.test(m)) { skipped = true; notes.push(`DIASPORA: Meta को न्यूनतम बजेट नमिलेकोले विदेश सेट छोडियो (${m.slice(0, 120)})`); break outer; }
          if (!/target|audience|flexible|education|interest|behavior|geo|age|advantage/i.test(m)) throw e;
          notes.push(`${kind}: "${tier.label}${altTag}" Meta ले मानेन — ${m.slice(0, 140)}`); if (!DBGMSG.length) DBGMSG.push(m.slice(0, 900));
          break;
        }
        }
      }
    }
    if (!made && skipped) return null;
    if (!made) throw new Error(`${kind} Audience बनाउन सकिएन`);
    const ids = await Promise.all([0, 1, 2].map(async i => (await meta(env, "POST", `${acct(env)}/ads`, { name: `${p.id} ${kind} ad ${i + 1} (${copies[i].angle})`, adset_id: made.id, creative: { creative_id: crs[i] }, status: "PAUSED" })).id));
    const ap = applied || {}, fs0 = ((ap.flexible_spec || [])[0]) || {};
    return { set: { id: made.id, kind, daily, tier: used, adv: !!(ap.targeting_automation && ap.targeting_automation.advantage_audience), ageR: ap.age_range || [ap.age_min, ap.age_max], hasEdu: !!ap.education_statuses, ints: (fs0.interests || []).map(x => x.name), majors: (fs0.education_majors || []).map(x => x.name) }, ids };
  }));
  const okb = built.filter(Boolean);
  if (okb.length < built.length && okb.length === 1) { const tot = Object.values(dl).reduce((x, y) => x + y, 0); okb[0].set.daily = tot; await meta(env, "POST", okb[0].set.id, { daily_budget: String(Math.round(tot * OFFSET(env))) }); }
  const sets = okb.map(x => x.set), adIds = okb.flatMap(x => x.ids);
  const nInt = Math.max(0, ...sets.map(x => (x.ints || []).length));
  if (!nInt) notes.push("Interest एउटा पनि भेटिएन → Audience फराकिलो (सबै नेपाल) छ। Approve नगर्नुहोस्, ❌ Reject गरी फेरि प्रयास गर्नुहोस्।" + ((tg.dbg || []).length ? " कारण: " + tg.dbg.join("; ") : ""));
  else if (nInt < 3) notes.push(`Interest थोरै (${nInt}) मात्र भेटियो` + ((tg.dbg || []).length ? ": " + tg.dbg.join("; ") : ""));
  if (DBGMSG.length) await say(env, "🔧 Meta को पूरा त्रुटि (पहिलो अस्वीकृति):\n" + DBGMSG[0]).catch(() => {});
  const audience = { sizes: pre && pre.sizes, reason: prof.reason, interests: (sets[0].ints || []), majors: tg.majors.map(x => x.name), expat: tg.expat && tg.expat.name, edu: prof.edu, age: `${prof.ageMin}-${prof.ageMax}`, notes };
  const rec = { id: camp.id, adsetId: sets[0].id, adsets: sets, adIds, productId: p.id, title: p.short || p.title, status: "pending", created: now(), daily: sets.reduce((a, x) => a + x.daily, 0), copies, audience };
  await putJ(env, "c:" + camp.id, rec); const list = await getJ(env, "list", []); list.push(camp.id); await putJ(env, "list", list.slice(-30));
  const hist = await getJ(env, "hist", {}); hist[p.id] = (hist[p.id] || 0) + 1; await putJ(env, "hist", hist);
  return rec;
}
async function previewCard(env, rec, p) {
  const c = rec.copies[0]; const A = rec.audience || {}; const caption = `🆕 नयाँ Ad तयार (अहिले PAUSED — खर्च भएको छैन)\n\n📘 ${rec.title} [${rec.productId}]\n💰 दैनिक: $${rec.daily} (≈ रु. ${Math.round(rec.daily * USD(env))}) • अधिकतम $${env.MAX_DAILY_BUDGET}\n🔀 ${MODE[rec.mode || "r"]}\n⏳ अवधि: ${endText(rec)}\n🎯 Audience: ${(rec.adsets || []).map(x => (x.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेशमा नेपाली") + " " + x.daily).join(" • ")}\n${(() => { const s0 = (rec.adsets || [])[0] || {}; return s0.tier ? `👥 वास्तविक (Meta मा बनेको): ${s0.adv ? "Advantage+ (Meta आफैं फराकिलो खोज्छ; तलका सुझाव मात्र)" : "कडा Audience"} • उमेर ${(s0.ageR || []).join("–")}${s0.hasEdu ? " • शिक्षा चयन" : ""}\n🔎 रुचि: ${(s0.ints || A.interests || []).slice(0, 8).join(", ") || "-"}${(s0.majors || []).length ? "\n🎓 विषय: " + s0.majors.join(", ") : ""}` : `👥 ${A.age || ""} वर्ष\n🔎 रुचि: ${(A.interests || []).slice(0, 5).join(", ") || "-"}`; })()}\n💡 ${A.reason || ""}${(A.notes || []).length ? "\n⚠️ " + A.notes.join("; ") : ""}\n\n✍️ Ad १ (${c.angle}):\n${c.headline}\n${c.primary}`.slice(0, 1000);
  const body = { chat_id: env.TG_OWNER_CHAT_ID, photo: abs(env, p.cover), caption, ...kb([[{ text: "✅ Approve & Start", callback_data: "ap:" + rec.id }, { text: "❌ Reject", callback_data: "rj:" + rec.id }], [{ text: "🔄 नयाँ Copy", callback_data: "rg:" + rec.id }], ...durRows(rec)]) };
  const r = await tg(env, "sendPhoto", body); if (!r.ok) await say(env, caption, kb([[{ text: "✅ Approve & Start", callback_data: "ap:" + rec.id }, { text: "❌ Reject", callback_data: "rj:" + rec.id }], [{ text: "🔄 नयाँ Copy", callback_data: "rg:" + rec.id }], ...durRows(rec)]));
}
const controls = (rec) => kb([[{ text: "📊 Report", callback_data: "rp:" + rec.id }, rec.status === "active" ? { text: "⏸ Pause", callback_data: "pa:" + rec.id } : { text: "▶️ Resume", callback_data: "rs:" + rec.id }], [{ text: "💰 +20%", callback_data: "up:" + rec.id }, { text: "💰 −20%", callback_data: "dn:" + rec.id }, { text: "💵 बजेट छान्ने", callback_data: "bu:" + rec.id }], [{ text: "🇳🇵/🌍 Audience बाँडफाँड", callback_data: "au:" + rec.id }], [{ text: "⏳ अवधि", callback_data: "dp:" + rec.id }, { text: "➕ साथमा अर्को Ad", callback_data: "na:0" }, { text: "⛔ Stop", callback_data: "st:" + rec.id }]]);

async function setStatus(env, rec, status) {   // campaign + adset + ads सबैको status
  await meta(env, "POST", rec.id, { status }); for (const a of (rec.adsets || [{ id: rec.adsetId }])) { if (status === "ACTIVE" && a.off) continue; await meta(env, "POST", a.id, { status }); }
  for (const a of rec.adIds) { if (status === "ACTIVE" && (rec.pausedAds || []).includes(a)) continue; await meta(env, "POST", a, { status }); }
}
async function newAd(env, forced, opts = {}) {
  if (env.ADFLOW) { await say(env, `⏳ Ad तयार गर्दैछु। गहिरो विश्लेषण, Copy जाँच र Meta मा पुनः-जाँचसहित २–३ मिनेट लाग्छ। हरेक चरणको जानकारी यहीँ आउँछ। 🙏`); await env.ADFLOW.create({ params: { forced: forced || "auto", opts } }); return; }
  return newAdInline(env, forced, opts);
}
async function newAdInline(env, forced, opts = {}) {
  const cat = await catalog(env); if (!cat.length) return say(env, "⚠️ Website बाट Ebook सूची पाइएन।");
  const p = await pickProduct(env, cat, forced === "auto" ? undefined : forced); await say(env, `⏳ ${p.short || p.title} को लागि Ad तयार गर्दैछु…`);
  const rec = await buildAd(opts.budget ? { ...env, DAILY_BUDGET: String(opts.budget) } : env, p, null, cat); rec.mode = opts.mode || "r"; rec.days = opts.days ?? Number(env.ROTATE_DAYS || 10); await putJ(env, "c:" + rec.id, rec); await previewCard(env, rec, p);
}

/* ---------- Report ---------- */
async function insights(env, id, preset) {
  const j = await meta(env, "GET", `${id}/insights`, { fields: "spend,impressions,reach,clicks,actions", date_preset: preset });
  const d = (j.data || [])[0] || {}; const conv = Number(((d.actions || []).find(a => /messaging_conversation_started/.test(a.action_type)) || {}).value || 0);
  const spend = Number(d.spend || 0); return { spend, impressions: Number(d.impressions || 0), reach: Number(d.reach || 0), clicks: Number(d.clicks || 0), conv, cpc: conv ? Math.round(spend / conv * 100) / 100 : null };
}
async function reportText(env, rec) {
  const t = await insights(env, rec.id, "today").catch(() => null), l = await insights(env, rec.id, "maximum").catch(() => null);
  const line = (n, x) => x ? `${n}: 💸 ${x.spend} • 👁 ${x.impressions} • 🖱 ${x.clicks} • 💬 ${x.conv}${x.cpc ? ` • प्रति सन्देश ${x.cpc}` : ""}` : `${n}: डाटा आएको छैन`;
  let per = ""; const learn = (await getJ(env, "aud", {}));
  for (const a of (rec.adsets || [])) { const x = await insights(env, a.id, "maximum").catch(() => null); if (x) { per += `\n   ${a.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश"}: 💸 ${x.spend} • 💬 ${x.conv}${x.cpc ? ` • प्रति सन्देश ${x.cpc}` : ""}`; learn[a.kind] = learn[a.kind] || { spend: 0, conv: 0, seen: {} }; learn[a.kind].seen = learn[a.kind].seen || {}; const prev = learn[a.kind].seen[a.id] || { spend: 0, conv: 0 }; learn[a.kind].spend += x.spend - prev.spend; learn[a.kind].conv += x.conv - prev.conv; learn[a.kind].seen[a.id] = { spend: x.spend, conv: x.conv }; } }
  await putJ(env, "aud", learn);
  return `📘 ${rec.title} [${rec.productId}] — ${rec.status}\n${line("आज", t)}\n${line("कुल", l)}${per ? "\n🎯 Audience अनुसार:" + per : ""}`;
}
function advice(env, rec, l) {
  if (!l) return "";
  if (l.spend >= rec.daily * Number(env.WASTE_LIMIT_DAYS || 3) && l.conv === 0) return "⚠️ सुझाव: धेरै खर्च भयो, एउटा पनि सन्देश आएन → Pause गरेर नयाँ Ad बनाउनुहोस्।";
  if (l.conv >= 5 && l.cpc && l.cpc <= rec.daily / 4) return "🚀 सुझाव: राम्रो चलिरहेको छ → बजेट +20% गर्न सकिन्छ।";
  if (l.impressions > 1500 && l.clicks / Math.max(1, l.impressions) < 0.005) return "💡 सुझाव: Click कम छ → नयाँ Copy/फोटोसहित नयाँ Ad बनाउनुहोस्।";
  return "";
}

/* ---------- Telegram बाट आएको आदेश ---------- */
async function onCallback(env, cb) {
  const [act, id, x] = String(cb.data).split(":"); await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  if (act === "na") return productPicker(env);
  if (act === "cf") { const c = { ...env._cfg, [{ rot: "rot", days: "days", bud: "budget", cap: "cap", spl: "split" }[id]]: Number(x) }; if (c.budget > c.cap) { if (id === "cap") c.budget = c.cap; else c.cap = c.budget; } await putJ(env, "cfg", c); return settingsCard({ ...env, _cfg: c }); }
  if (act === "np") { if (!(await activeRecs(env)).length) return newAd(env, id, { mode: "r" }); return say(env, "अहिले अर्को Ad चलिरहेको छ। नयाँ Ad कसरी चलाउने?", kb([[{ text: "🔁 पुरानो रोकेर यही चलाउने", callback_data: `nm:${id}:r` }], [{ text: "🔀 साथसाथै — उही कुल बजेट बाँडेर", callback_data: `nm:${id}:s` }], [{ text: "💵 साथसाथै — यसको छुट्टै बजेट", callback_data: `nm:${id}:x` }]])); }
  if (act === "nm") { if (x === "x") return say(env, "यो Ad को दैनिक बजेट कति राख्ने? (पहिलेकाले आफ्नो बजेट कायमै पाउँछन्)", kb([[2, 3.5, 5, 7, 10].filter(v => v <= Number(env.MAX_DAILY_BUDGET)).map(v => ({ text: `$${v} ≈ रु.${Math.round(v * USD(env))}`, callback_data: `nx:${id}:${v}` }))])); return newAd(env, id, { mode: x }); }
  if (act === "nx") return newAd(env, id, { mode: "x", budget: Number(x) });
  const rec = await getJ(env, "c:" + id); if (!rec) return say(env, "❓ यो Campaign भेटिएन।");
  try {
    if (act === "ap") { if (rec.status !== "pending" && rec.status !== "paused") return say(env, "ℹ️ पहिले नै प्रक्रिया भइसकेको छ।"); const mode = rec.mode || "r"; let note = ""; if (mode === "r") { const st = await exclusive(env, rec); if (st.length) note = "\n⏸ पहिलेको Ad रोकियो: " + st.join(", "); } else if (mode === "s") note = await shareBudget(env, rec);
      await setStatus(env, rec, "ACTIVE"); rec.status = "active"; rec.started = now(); await putJ(env, "c:" + id, rec); const run = (await activeRecs(env)).reduce((a, r) => a + r.daily, 0);
      return say(env, `✅ Ad सुरु भयो — Meta को Review (सामान्यतया केही घण्टा) पछि देखिन थाल्छ।\n📘 ${rec.title}\n💰 यसको दैनिक ${money(env, rec.daily)}\n⏳ अवधि: ${endText(rec)}${note}\n📈 अहिले चलिरहेका सबै Ad को कुल दैनिक: ${money(env, Math.round(run * 100) / 100)}`, controls(rec)); }
    if (act === "rj") { await meta(env, "POST", rec.id, { status: "DELETED" }).catch(() => {}); rec.status = "rejected"; await putJ(env, "c:" + id, rec); return say(env, "❌ Reject गरियो — कुनै खर्च भएन।", kb([[{ text: "➕ अर्को Ad", callback_data: "na:0" }]])); }
    if (act === "rg") { const cat = await catalog(env); const p = cat.find(x => x.id === rec.productId); if (!p) return say(env, "❓ Ebook भेटिएन।"); await meta(env, "POST", rec.id, { status: "DELETED" }).catch(() => {}); rec.status = "rejected"; await putJ(env, "c:" + id, rec); if (env.ADFLOW) return newAd(env, rec.productId, { mode: rec.mode, days: rec.days }); const nr = await buildAd(env, p, null, cat); return previewCard(env, nr, p); }
    if (act === "pa") { await setStatus(env, rec, "PAUSED"); rec.status = "paused"; await putJ(env, "c:" + id, rec); return say(env, `⏸ Pause गरियो: ${rec.title}`, controls(rec)); }
    if (act === "rs") { if ((rec.mode || "r") === "r") await exclusive(env, rec); await setStatus(env, rec, "ACTIVE"); rec.status = "active"; await putJ(env, "c:" + id, rec); return say(env, `▶️ फेरि सुरु: ${rec.title}`, controls(rec)); }
    if (act === "st") { await setStatus(env, rec, "ARCHIVED").catch(async () => setStatus(env, rec, "PAUSED")); rec.status = "stopped"; await putJ(env, "c:" + id, rec); return say(env, `⛔ पूर्ण रूपमा रोकियो: ${rec.title}`, kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]])); }
    if (act === "up" || act === "dn") {
      const nd = Math.min(Number(env.MAX_DAILY_BUDGET), Math.max(Number(env.MIN_SET_BUDGET || 1), Math.round(rec.daily * (act === "up" ? 1.2 : 0.8) * 100) / 100));
      if (act === "up" && nd === rec.daily) return say(env, `⚠️ अधिकतम सीमा ($${env.MAX_DAILY_BUDGET}) पुगिसक्यो। ⚙️ Settings बाट सीमा बढाउन सकिन्छ।`, controls(rec));
      await rescale(env, rec, nd); await putJ(env, "c:" + id, rec); return say(env, `💰 दैनिक बजेट अब ${money(env, rec.daily)}`, controls(rec));
    }
    if (act === "dp") return say(env, `⏳ ${rec.title} कति दिन चलाउने? (अहिले: ${endText(rec)})`, kb(durRows(rec)));
    if (act === "du") { rec.days = Number(x); await putJ(env, "c:" + id, rec); return say(env, `⏳ ${rec.title}: ${endText(rec)}`, rec.status === "pending" ? undefined : controls(rec)); }
    if (act === "bu") return say(env, `💵 ${rec.title} को दैनिक बजेट छान्नुहोस् (अहिले ${money(env, rec.daily)}):`, kb([[1.5, 2, 3, 3.5, 4, 5, 7, 10, 15].filter(v => v <= Number(env.MAX_DAILY_BUDGET)).map(v => ({ text: "$" + v, callback_data: `bs:${rec.id}:${v}` }))]));
    if (act === "bs") { const v = Number(x); if (v > Number(env.MAX_DAILY_BUDGET)) return say(env, `⚠️ सीमा ($${env.MAX_DAILY_BUDGET}) भन्दा बढी भयो — ⚙️ Settings बाट सीमा बढाउनुहोस्।`); await rescale(env, rec, v); await putJ(env, "c:" + id, rec); return say(env, `💰 दैनिक बजेट अब ${money(env, rec.daily)}`, controls(rec)); }
    if (act === "au") return say(env, `🇳🇵/🌍 ${rec.title} को Audience बाँडफाँड छान्नुहोस्:`, kb([[{ text: "80/20", callback_data: `sl:${rec.id}:0.8` }, { text: "70/30", callback_data: `sl:${rec.id}:0.7` }, { text: "60/40", callback_data: `sl:${rec.id}:0.6` }, { text: "🇳🇵 नेपाल मात्र", callback_data: `sl:${rec.id}:1` }]]));
    if (act === "sl") {
      const sets = rec.adsets || []; const np = sets.find(a => a.kind === "NP"), di = sets.find(a => a.kind !== "NP"); if (!np || !di) return say(env, "ℹ️ यो Campaign मा एउटै Audience मात्र छ।", controls(rec));
      const sh = Number(x), MIN = Number(env.MIN_SET_BUDGET || 1), total = sets.filter(a => !a.off).reduce((a, b) => a + b.daily, 0) || rec.daily;
      if (sh >= 1) { di.off = true; await meta(env, "POST", di.id, { status: "PAUSED" }); np.daily = total; await meta(env, "POST", np.id, { daily_budget: String(Math.round(total * OFFSET(env))) }); }
      else { di.daily = Math.max(MIN, Math.round(total * (1 - sh) * 100) / 100); np.daily = Math.round((total - di.daily) * 100) / 100; if (di.off) { di.off = false; await meta(env, "POST", di.id, { status: rec.status === "active" ? "ACTIVE" : "PAUSED" }); } await meta(env, "POST", di.id, { daily_budget: String(Math.round(di.daily * OFFSET(env))) }); await meta(env, "POST", np.id, { daily_budget: String(Math.round(np.daily * OFFSET(env))) }); }
      rec.daily = Math.round(sets.filter(a => !a.off).reduce((a, b) => a + b.daily, 0) * 100) / 100; await putJ(env, "c:" + id, rec);
      return say(env, sh >= 1 ? `🇳🇵 अब नेपाल मात्र: $${np.daily}` : `✅ बाँडफाँड: 🇳🇵 $${np.daily} • 🌍 $${di.daily}`, controls(rec));
    }
    if (act === "rp") { const l = await insights(env, rec.id, "maximum").catch(() => null); return say(env, (await reportText(env, rec)) + (advice(env, rec, l) ? "\n\n" + advice(env, rec, l) : ""), controls(rec)); }
  } catch (e) { return say(env, `❗ Meta त्रुटि: ${String(e.message || e).slice(0, 500)}`); }
}
async function bulk(env, to) {
  const list = await getJ(env, "list", []); let n = 0;
  for (const id of list) { const rec = await getJ(env, "c:" + id); if (!rec) continue;
    try { if (to === "PAUSED" && rec.status === "active") { await setStatus(env, rec, "PAUSED"); rec.status = "paused"; n++; } else if (to === "ACTIVE" && rec.status === "paused") { await setStatus(env, rec, "ACTIVE"); rec.status = "active"; n++; } else if (to === "ARCHIVED" && ["active", "paused", "pending"].includes(rec.status)) { await setStatus(env, rec, "PAUSED"); rec.status = "stopped"; n++; } await putJ(env, "c:" + id, rec); } catch (e) { await say(env, `❗ ${rec.title}: ${String(e.message).slice(0, 200)}`); } }
  return say(env, `${to === "PAUSED" ? "⏸ Pause" : to === "ACTIVE" ? "▶️ Resume" : "⛔ Stop"} — ${n} वटा Campaign`);
}
async function listCampaigns(env) {
  const list = await getJ(env, "list", []); const recs = []; for (const id of list.slice(-8)) { const r = await getJ(env, "c:" + id); if (r && r.status !== "rejected") recs.push(r); }
  if (!recs.length) return say(env, "📋 अहिले कुनै Campaign छैन।", kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]]));
  for (const r of recs) await say(env, `📘 ${r.title} [${r.productId}]\nस्थिति: ${r.status} • दैनिक ${r.daily}`, controls(r));
}
/* ---------- आफैं सुधार: राम्रो चलेकोमा बढी, कमजोरमा कम (कुल बजेट कहिल्यै बढ्दैन) ---------- */
async function optimize(env, rec) {
  if ((now() - (rec.started || rec.created)) / 864e5 < Number(env.OPT_MIN_DAYS || 3)) return [];
  if (rec.lastOpt && now() - rec.lastOpt < 20 * 36e5) return [];
  const j = await meta(env, "GET", `${rec.id}/insights`, { fields: "ad_id,ad_name,adset_id,spend,actions", level: "ad", date_preset: "maximum", limit: 50 });
  const rows = (j.data || []).map(d => ({ ad: d.ad_id, name: d.ad_name || d.ad_id, set: d.adset_id, spend: Number(d.spend || 0), conv: Number(((d.actions || []).find(a => /messaging_conversation_started/.test(a.action_type)) || {}).value || 0) }));
  if (rows.reduce((a, r) => a + r.conv, 0) < Number(env.OPT_MIN_CONV || 5)) return [];     // तथ्याङ्क थोरै भए केही नगर्ने
  const cost = r => r.conv ? r.spend / r.conv : Infinity, f2 = x => (Math.round(x * 100) / 100).toFixed(2), msgs = [], paused = rec.pausedAds = rec.pausedAds || [];
  for (const s of (rec.adsets || [])) {                       // १) कमजोर Ad: प्रत्येक Ad Set बाट दिनमा १ वटा मात्र रोक्ने, कम्तीमा १ चलिरहने
    const live = rows.filter(r => r.set === s.id && !paused.includes(r.ad)); if (live.length < 2) continue;
    const best = Math.min(...live.map(cost)); if (best === Infinity) continue;
    const weak = live.filter(r => r.spend >= Number(env.OPT_AD_MIN_SPEND || 1) && (r.conv === 0 || cost(r) >= 2.5 * best)).reduce((m, r) => (!m || cost(r) > cost(m) ? r : m), null);
    if (!weak) continue;
    await meta(env, "POST", weak.ad, { status: "PAUSED" }); paused.push(weak.ad);
    msgs.push(`⏸ कमजोर Ad रोकियो (${s.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश"}): ${weak.name}\n   $${f2(weak.spend)} खर्च → ${weak.conv} conversation (सबैभन्दा राम्रोको प्रति conversation $${f2(best)})`);
  }
  if ((rec.adsets || []).length === 2 && !(rec.adsets || []).some(x => x.off)) {                      // २) बजेट सार्ने: सस्तो Audience तर्फ (कुल उही)
    const agg = s => { const r = rows.filter(x => x.set === s.id); const sp = r.reduce((a, x) => a + x.spend, 0), cv = r.reduce((a, x) => a + x.conv, 0); return { sp, cv, c: cv ? sp / cv : Infinity }; };
    const [A, B] = rec.adsets, a = agg(A), b = agg(B), MIN = Number(env.MIN_SET_BUDGET || 1), minC = Number(env.OPT_SET_MIN_CONV || 3);
    if (a.cv >= minC && b.cv >= minC && Math.max(a.c, b.c) / Math.min(a.c, b.c) >= 1.5) {
      const [win, lose] = a.c < b.c ? [A, B] : [B, A], total = A.daily + B.daily, step = Math.round(total * 0.1 * 100) / 100;
      const nl = Math.max(MIN, Math.round((lose.daily - step) * 100) / 100), nw = Math.round((total - nl) * 100) / 100, np = (win.kind === "NP" ? nw : nl) / total;
      if (nl < lose.daily && np >= 0.6 && np <= 0.9) {
        await meta(env, "POST", win.id, { daily_budget: String(Math.round(nw * OFFSET(env))) }); await meta(env, "POST", lose.id, { daily_budget: String(Math.round(nl * OFFSET(env))) });
        const nm = x => x.kind === "NP" ? "🇳🇵 नेपाल" : "🌍 विदेश"; msgs.push(`💰 बजेट सारियो: ${nm(lose)} $${f2(lose.daily)} → $${f2(nl)} • ${nm(win)} $${f2(win.daily)} → $${f2(nw)}\n   (${nm(win)} को conversation $${f2(Math.min(a.c, b.c))}, ${nm(lose)} को $${f2(Math.max(a.c, b.c))})`);
        win.daily = nw; lose.daily = nl;
      }
    }
  }
  rec.lastOpt = now(); return msgs;
}
const DUR = [3, 5, 7, 10, 14, 30, 0];
const durRows = rec => [DUR.slice(0, 4), DUR.slice(4)].map(r => r.map(d => ({ text: (rec.days === d ? "✅ " : "") + (d ? d + " दिन" : "♾ सधैं"), callback_data: `du:${rec.id}:${d}` })));
const endText = rec => { const d = rec.days; if (!d) return "सीमा नहुने (तपाईंले रोकेसम्म)"; if (!rec.started) return `${d} दिन (Approve गरेको दिनदेखि)`; const e = new Date(rec.started + d * 864e5 + 20700000).toISOString().slice(0, 10); return `${d} दिन (अन्त्य ${e})`; };
/* ---------- Audience को आकार जाँच (Meta delivery_estimate) ---------- */
async function sizeOf(env, t) {
  try { const j = await meta(env, "GET", `${acct(env)}/delivery_estimate`, { targeting_spec: t, optimization_goal: "CONVERSATIONS" }); const d = (j.data || [])[0] || {};
    return Number(d.estimate_mau_lower_bound || d.estimate_mau || d.estimate_mau_upper_bound || 0) || null; } catch { return null; }
}
async function chooseTiers(env, prof, tg, kinds) {
  const start = {}, sizes = {};
  await Promise.all(kinds.map(async kind => {
    const tiers = targetingTiers(env, kind, prof, tg), min = Number(kind === "NP" ? env.MIN_AUD_NP || 200000 : env.MIN_AUD_DIA || 50000); let pick = -1, best = null;
    if (kind === "NP" && tiers[0].alt && tg.interests.length) {   // Advantage+: Interest/विषय "सुझाव" मात्र हुन् → आकारले छान्दैन; सधैं Interest सहितको Tier पहिले (बाँकी कडा Tier नमिले मात्र)
      start[kind] = 0; const sz = await sizeOf(env, tiers[1].alt) || await sizeOf(env, tiers[0].alt); if (sz) sizes[kind] = sz; return;
    }
    for (let i = 0; i < tiers.length; i++) { const sz = await sizeOf(env, tiers[i].alt || tiers[i].t); if (sz === null) continue; if (sz >= min) { pick = i; sizes[kind] = sz; break; } if (!best || sz > best.sz) best = { i, sz }; }
    if (pick < 0 && best) { pick = best.i; sizes[kind] = best.sz; }
    start[kind] = Math.max(0, pick);
  }));
  return { start, sizes };
}
/* ---------- बनेपछि Meta बाट फेरि पढेर जाँच ---------- */
async function verifyBuild(env, rec) {
  const ok = [], bad = [];
  try {
    const sets = ((await meta(env, "GET", `${rec.id}/adsets`, { fields: "id,daily_budget,destination_type,optimization_goal,promoted_object,issues_info", limit: 20 })).data) || [];
    const ads = ((await meta(env, "GET", `${rec.id}/ads`, { fields: "id,effective_status,issues_info,creative{id}", limit: 50 })).data) || [];
    sets.length === rec.adsets.length ? ok.push(`${sets.length} Audience Ad Set`) : bad.push(`Ad Set ${sets.length}/${rec.adsets.length} मात्र भेटियो`);
    ads.length === rec.adIds.length ? ok.push(`${ads.length} Ad`) : bad.push(`Ad ${ads.length}/${rec.adIds.length} मात्र भेटियो`);
    const wa = sets.every(x => x.destination_type === "WHATSAPP" && x.optimization_goal === "CONVERSATIONS"); wa ? ok.push("WhatsApp Conversations लक्ष्य") : bad.push("WhatsApp/Conversations लक्ष्य मिलेन");
    const phone = sets.every(x => String(((x.promoted_object || {}).whatsapp_phone_number) || "").replace(/\D/g, "").endsWith(String(env.WA_NUMBER).replace(/\D/g, "").slice(-9))); phone ? ok.push("WhatsApp नम्बर जोडिएको") : bad.push("WhatsApp नम्बर पुष्टि भएन");
    const tot = sets.reduce((a, x) => a + Number(x.daily_budget || 0), 0) / OFFSET(env); Math.abs(tot - rec.daily) < 0.05 ? ok.push(`कुल बजेट $${rec.daily}`) : bad.push(`बजेट $${tot} (अपेक्षित $${rec.daily})`);
    ads.every(a => a.creative && a.creative.id) ? ok.push("सबै Ad मा Creative जोडिएको") : bad.push("केही Ad मा Creative छैन");
    const iss = [...sets, ...ads].filter(x => (x.issues_info || []).length); iss.length ? bad.push(`Meta ले ${iss.length} ठाउँमा समस्या देखायो: ${String((iss[0].issues_info[0] || {}).error_summary || "").slice(0, 120)}`) : ok.push("Meta ले कुनै समस्या देखाएन");
    try { const pv = await meta(env, "GET", `${rec.adIds[0]}/previews`, { ad_format: "MOBILE_FEED_STANDARD" }); (pv.data || [])[0] ? ok.push("Ad Preview बन्छ") : bad.push("Ad Preview पाइएन"); } catch (e) { bad.push("Preview त्रुटि: " + String(e.message).slice(0, 100)); }
  } catch (e) { bad.push("जाँच गर्न सकिएन: " + String(e.message).slice(0, 120)); }
  return { ok, bad };
}
const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
/* ---------- २–३ मिनेटको सावधान प्रक्रिया (Cloudflare Workflow) ---------- */
async function runPipeline(env0, forced, opts, step) {
  const env = opts && opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = t => say(env, t).catch(() => {});
  const S = (name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn);
  const pk = await S("pick", async () => { const cat = await catalog(env); if (!cat.length) throw new Error("Website बाट Ebook सूची पाइएन।"); const p = await pickProduct(env, cat, forced && forced !== "auto" ? forced : undefined); return { p, cat: cat.map(x => ({ id: x.id, short: x.short, title: x.title, category: x.category, soldCopies: x.soldCopies })) }; });
  const p = pk.p, name = p.short || p.title;
  await tell(`🔎 १/६ ${name}: Ebook, पाठक र बजारको गहिरो विश्लेषण गर्दैछु…`);
  const brief = await S("research", () => researchBrief(env, p, pk.cat));
  await tell(`✍️ २/६ लेखन: ६ वटा फरक कोणका Ad Copy लेख्दैछु र साथसाथै सबैभन्दा उपयुक्त Audience छान्दैछु…`);
  const wr = await S("write", async () => { const [prof, drafts] = await Promise.all([analyzeAudience(env, p, pk.cat, brief), draftCopies(env, p, brief)]); return { prof, drafts }; });
  const prof = wr.prof, drafts = wr.drafts;
  await tell(`🧐 ३/६ Editor ले ${drafts.length} Copy जाँच्दैछ (हुक, स्पष्टता, Meta नीति, शुद्ध नेपाली) र उत्कृष्ट ३ छान्दैछ…`);
  const rv = await S("review", () => reviewCopies(env, p, drafts));
  const token = await S("handoff", async () => { const t = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); await putJ(env, "pre:" + t, { p, rv, prof, opts: opts || {} }); await env.ADFLOW.create({ params: { phase: "B", token: t } }); return t; });   // दोस्रो Workflow instance → नयाँ subrequest सीमा
  return token;
}
async function runPhaseB(env0, token, step) {   // चरण २: Audience खोज्ने (आफ्नै subrequest सीमा)
  const pre = await getJ(env0, "pre:" + token); if (!pre) throw new Error("पहिलो चरणको डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = t => say(env, t).catch(() => {});
  const S = (name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn);
  await tell(`🎯 ४/६ Audience खोज्दैछु र Meta मा आकार जाँच्दैछु…`);
  await S("targets", async () => { const tg = await resolveTargets(env, pre.prof); const kinds = pre.prof.diaspora && tg.expat ? ["NP", "DIASPORA"] : ["NP"]; const ch = await chooseTiers(env, pre.prof, tg, kinds); await putJ(env, "pre:" + token, { ...pre, aud: { tg, ...ch } }); return 1; });
  await S("handoff2", async () => { await env.ADFLOW.create({ params: { phase: "C", token } }); return 1; });
}
async function runPhaseC(env0, token, step) {
  const pre = await getJ(env0, "pre:" + token); if (!pre) throw new Error("पहिलो चरणको डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = t => say(env, t).catch(() => {});
  const S = (name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn);
  const { p, rv, prof, aud } = pre;
  await tell(`🏗 ५/६ Meta मा Campaign, Creative, Audience र Ad बनाउँदैछु…`);
  const rec = await S("create", async () => { const r = await buildAd(env, p, null, null, { copies: rv.copies, prof, tg: aud.tg, start: aud.start, sizes: aud.sizes }); r.mode = (opts && opts.mode) || "r"; r.days = (opts && opts.days) ?? Number(env.ROTATE_DAYS || 10); r.editorNote = rv.notes; await putJ(env, "c:" + r.id, r); return r; }, { retries: { limit: 1, delay: "5 seconds" }, timeout: "4 minutes" });
  await S("handoff3", async () => { await putJ(env, "pre:" + token, { ...pre, recId: rec.id }); await env.ADFLOW.create({ params: { phase: "D", token } }); return 1; });
}
async function runPhaseD(env0, token, step) {   // चरण ४: Meta बाट फेरि पढेर जाँच + Preview card
  const pre = await getJ(env0, "pre:" + token); if (!pre) throw new Error("डाटा भेटिएन — फेरि ➕ नयाँ Ad थिच्नुहोस्।");
  const opts = pre.opts || {}, env = opts.budget ? { ...env0, DAILY_BUDGET: String(opts.budget) } : env0, tell = t => say(env, t).catch(() => {});
  const S = (name, fn, cfg) => step.do(name, cfg || { retries: { limit: 1, delay: "4 seconds" }, timeout: "4 minutes" }, fn);
  const { p, rv } = pre, rec = await getJ(env, "c:" + pre.recId); if (!rec) throw new Error("बनेको Ad को रेकर्ड भेटिएन।");
  await tell(`🔍 ६/६ बनेको सबै कुरा Meta बाट फेरि पढेर जाँच्दैछु…`);
  const vf = await S("verify", () => verifyBuild(env, rec));
  await S("preview", async () => {
    await previewCard(env, rec, p);
    const sz = rec.audience && rec.audience.sizes ? Object.entries(rec.audience.sizes).map(([k, v]) => `${k === "NP" ? "🇳🇵" : "🌍"} ~${fmtN(v)}`).join(" • ") : "";
    await say(env, `🔍 जाँचको नतिजा\n${vf.ok.map(x => "✅ " + x).join("\n")}${vf.bad.length ? "\n" + vf.bad.map(x => "⚠️ " + x).join("\n") : ""}${sz ? `\n👥 अनुमानित पहुँच (मासिक): ${sz}` : ""}${rv.notes ? `\n📝 Editor: ${rv.notes}` : ""}\n\n${vf.bad.length ? "⚠️ माथिको चेतावनी हेरेर मात्र Approve गर्नुहोस्।" : "सबै ठीक देखियो। Approve गर्न सकिन्छ।"} (Card थपिएको हुनुपर्छ)`);
    return true;
  }, { retries: { limit: 1, delay: "3 seconds" }, timeout: "2 minutes" });
  try { await env0.ADS.delete("pre:" + token); } catch {}
}
export class AdWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const env = await withCfg(this.env); const pr = (event && event.payload) || {};
    try { if (pr.phase === "D") await runPhaseD(env, pr.token, step); else if (pr.phase === "C") await runPhaseC(env, pr.token, step); else if (pr.phase === "B") await runPhaseB(env, pr.token, step); else await runPipeline(env, pr.forced, pr.opts || {}, step); }
    catch (e) {
      let m = String((e && e.message) || e);
      const pay = /payment method|1359188|billing/i.test(m);
      const txt = pay ? "💳 Meta ले Payment method माग्यो — Ad बनाउनै पनि (PAUSED अवस्थामा समेत) Ad account मा वैध Payment method चाहिन्छ।\nPayment method थपेपछि फेरि ➕ नयाँ Ad थिच्नुहोस्। (Approve नगरेसम्म कुनै खर्च हुँदैन।)\n\nMeta को सन्देश: " + m.slice(0, 250) : "❗ Ad बनाउँदा समस्या: " + m.slice(0, 500) + "\n(अधुरो बनेको Campaign आफैं मेटिएको छ। फेरि प्रयास गर्नुहोस्।)";
      // नयाँ step मा पठाउने — पुरानो invocation को subrequest सीमा सकिएको हुन सक्छ
      try { await step.do("report-fail", { retries: { limit: 2, delay: "3 seconds" }, timeout: "1 minute" }, async () => { await say(env, txt); return 1; }); } catch (_) { await say(env, txt).catch(() => {}); }
    }
  }
}
const withDeadline = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error("समय सकियो (Cloudflare को ३० सेकेन्ड सीमा) — फेरि प्रयास गर्नुहोस्।")), ms))]);
/* ---------- Settings (Telegram बाटै बदल्न मिल्ने) ---------- */
const USD = env => Number(env.USD_NPR || 135), money = (env, v) => `$${v} (≈ रु. ${Math.round(v * USD(env))})`;
async function withCfg(env) {
  const c = { rot: env.AUTO_ROTATE === "0" ? 0 : 1, days: Number(env.ROTATE_DAYS || 10), budget: Number(env.DAILY_BUDGET || 3.5), cap: Number(env.MAX_DAILY_BUDGET || 4), split: Number(env.SPLIT_NP || 0.8), ...(await getJ(env, "cfg", {})) };
  return { ...env, DAILY_BUDGET: String(c.budget), MAX_DAILY_BUDGET: String(c.cap), SPLIT_NP: String(c.split), ROTATE_DAYS: String(c.days), AUTO_ROTATE: c.rot ? "1" : "0", _cfg: c };
}
const MODE = { r: "पहिलेका Ad रोकेर यही चलाउने", s: "साथसाथै — चलिरहेको कुल बजेट बाँडेर", x: "साथसाथै — छुट्टै बजेटमा" };
async function settingsCard(env) {
  const c = env._cfg, mk = (arr, cur, key, f) => arr.map(v => ({ text: (Number(cur) === Number(v) ? "✅ " : "") + f(v), callback_data: `cf:${key}:${v}` }));
  return say(env, `⚙️ Settings\n\n⏳ हरेक नयाँ Ad को डिफल्ट अवधि: ${c.days} दिन\n🔄 अवधि सकिएपछि आफैं अर्को Ebook को Ad प्रस्ताव: ${c.rot ? "चालु" : "बन्द"}\n💰 नयाँ Ad को दैनिक बजेट: ${money(env, c.budget)}\n🔒 एक Campaign को अधिकतम सीमा: ${money(env, c.cap)}\n🇳🇵/🌍 बाँडफाँड: ${c.split >= 1 ? "नेपाल मात्र" : Math.round(c.split * 100) + "/" + Math.round((1 - c.split) * 100)}`, kb([
    [{ text: c.rot ? "🔄 Auto-rotate बन्द गर्ने" : "🔄 Auto-rotate चालु गर्ने", callback_data: "cf:rot:" + (c.rot ? 0 : 1) }],
    mk([3, 5, 7, 10, 14, 30], c.days, "days", v => v + " दिन"), mk([2, 3.5, 5, 7], c.budget, "bud", v => "$" + v), mk([4, 6, 10, 15], c.cap, "cap", v => "सीमा $" + v),
    mk([0.8, 0.7, 0.6, 1], c.split, "spl", v => v >= 1 ? "नेपाल मात्र" : Math.round(v * 100) + "/" + Math.round((1 - v) * 100))]));
}
async function activeRecs(env, except) { const out = []; for (const id of await getJ(env, "list", [])) { const r = await getJ(env, "c:" + id); if (r && r.status === "active" && (!except || r.id !== except.id)) out.push(r); } return out; }
async function rescale(env, rec, nd) {   // Campaign को कुल दैनिक बजेट ठ्याक्कै nd बनाउने (Audience अनुपात कायम, प्रत्येकको न्यूनतम $1)
  const MIN = Number(env.MIN_SET_BUDGET || 1); let sets = (rec.adsets || [{ id: rec.adsetId, daily: rec.daily }]).filter(a => !a.off), off = false;
  if (sets.length === 2 && nd < 2 * MIN) { const di = sets.find(a => a.kind !== "NP"); if (di) { di.off = true; off = true; await meta(env, "POST", di.id, { status: "PAUSED" }); sets = sets.filter(a => a !== di); } }
  if (sets.length === 1) sets[0].daily = nd;
  else { const old = sets.reduce((a, x) => a + x.daily, 0) || nd, [a, b] = sets; a.daily = Math.max(MIN, Math.round(nd * a.daily / old * 100) / 100); b.daily = Math.round((nd - a.daily) * 100) / 100; if (b.daily < MIN) { b.daily = MIN; a.daily = Math.round((nd - MIN) * 100) / 100; } }
  for (const a of sets) await meta(env, "POST", a.id, { daily_budget: String(Math.round(a.daily * OFFSET(env))) });
  rec.daily = Math.round(sets.reduce((a, x) => a + x.daily, 0) * 100) / 100; return off;
}
async function shareBudget(env, rec) {
  const others = await activeRecs(env, rec); if (!others.length) return ""; const total = others.reduce((a, r) => a + r.daily, 0), each = Math.round(total / (others.length + 1) * 100) / 100; let off = false;
  for (const r of others) { if (await rescale(env, r, each)) off = true; await putJ(env, "c:" + r.id, r); } if (await rescale(env, rec, each)) off = true;
  return `\n🔀 पहिलेको कुल ${money(env, total)} लाई ${others.length + 1} Campaign बीच बाँडियो (प्रत्येक $${each})${off ? "\nℹ️ बजेट थोरै भएकाले केही Campaign मा 🌍 विदेश Audience रोकिएको छ (Meta को न्यूनतम $1)। 🇳🇵/🌍 बटनबाट फेरि चालु गर्न सकिन्छ।" : ""}`;
}
async function productPicker(env) {
  const cat = await catalog(env); if (!cat.length) return say(env, "⚠️ Website बाट Ebook सूची पाइएन।");
  return say(env, "➕ कुन Ebook को Ad बनाउने?", kb([[{ text: "🤖 Bot ले छान्ने (Auto)", callback_data: "np:auto" }], ...cat.slice(0, 12).map(p => [{ text: `📘 ${String(p.short || p.title).slice(0, 38)} [${p.id}]`, callback_data: "np:" + p.id }])]));
}
/* ---------- एकपछि अर्को Ebook को Ad (कुल बजेट एउटै) + नयाँ Ebook आफैं समावेश ---------- */
async function exclusive(env, keep) {            // नयाँ Ad सुरु हुँदा अरू चलिरहेका Ad रोक्ने → कुल बजेट $3.5 भन्दा बढ्दैन
  if (env.ONE_AT_A_TIME === "0") return [];
  const out = []; for (const id of await getJ(env, "list", [])) { const r = await getJ(env, "c:" + id); if (!r || r.id === keep.id || r.status !== "active") continue; try { await setStatus(env, r, "PAUSED"); r.status = "paused"; await putJ(env, "c:" + id, r); out.push(r.title); } catch {} }
  return out;
}
async function expire(env) {   // तोकिएको दिन पूरा भएको Ad आफैं रोक्ने
  const out = []; for (const id of await getJ(env, "list", [])) { const r = await getJ(env, "c:" + id); if (!r || r.status !== "active" || !(r.days > 0) || (now() - (r.started || r.created)) / 864e5 < r.days - 0.5) continue;
    try { await setStatus(env, r, "PAUSED"); r.status = "paused"; r.ended = true; await putJ(env, "c:" + id, r); out.push(r.productId); await say(env, `⏳ ${r.title}: ${r.days} दिन पूरा भयो — Ad रोकियो।`, kb([[{ text: "▶️ फेरि चलाउने", callback_data: "rs:" + r.id }, { text: "⏳ अवधि बढाउने", callback_data: "dp:" + r.id }]])); } catch {} }
  return out;
}
async function rotate(env, endedPids = []) {
  if (env.AUTO_ROTATE === "0") return;
  const recs = []; for (const id of await getJ(env, "list", [])) { const r = await getJ(env, "c:" + id); if (r) recs.push(r); }
  const act = recs.filter(r => r.status === "active"); if (!(act.length === 1 || (act.length === 0 && endedPids.length)) || recs.some(r => r.status === "pending")) return;   // हातले रोकेको वा Approve कुर्दै भए केही नगर्ने
  const cat = await catalog(env); const hist = await getJ(env, "hist", {}); const fresh = cat.some(p => !hist[p.id]);
  const age = act.length ? Math.min(...act.map(r => (now() - (r.started || r.created)) / 864e5)) : Infinity; if (age < (fresh ? 1 : Number(env.ROTATE_DAYS || 10))) return;
  const used = new Set([...act.map(r => r.productId), ...endedPids]); const next = cat.filter(p => !used.has(p.id)).sort((a, b) => (hist[a.id] || 0) - (hist[b.id] || 0))[0]; if (!next) return;
  await say(env, fresh ? "🆕 नयाँ Ebook भेटियो — यसको Ad तयार गर्दैछु…" : "🔄 अर्को Ebook को पालो आयो — Ad तयार गर्दैछु…"); await newAd(env, next.id);
}
async function fullReport(env, daily) {
  const list = await getJ(env, "list", []); let out = []; let adv = [];
  for (const id of list) { const rec = await getJ(env, "c:" + id); if (!rec || !["active", "paused"].includes(rec.status)) continue; out.push(await reportText(env, rec)); const l = await insights(env, rec.id, "maximum").catch(() => null); const a = advice(env, rec, l);
    if (a) adv.push(`${rec.title}: ${a}`);
    if (daily && rec.status === "active" && l && l.spend >= rec.daily * Number(env.WASTE_LIMIT_DAYS || 3) && l.conv === 0) { try { await setStatus(env, rec, "PAUSED"); rec.status = "paused"; await putJ(env, "c:" + id, rec); adv.push(`🛑 ${rec.title}: खर्च व्यर्थ भएकाले आफैं Pause गरियो।`); } catch {} }
    if (daily && rec.status === "active") { try { const m = await optimize(env, rec); await putJ(env, "c:" + id, rec); for (const x of m) adv.push(`🤖 ${rec.title}: ${x}`); } catch {} }
    if (daily && rec.status === "active") { try { const ads = await meta(env, "GET", `${rec.id}/ads`, { fields: "effective_status,name" }); const bad = (ads.data || []).filter(a => /DISAPPROVED|WITH_ISSUES/.test(a.effective_status)); if (bad.length) adv.push(`⛔ ${rec.title}: ${bad.length} वटा Ad Meta ले अस्वीकार गर्‍यो (Ads Manager → Account Quality हेर्नुहोस्)`); } catch {} } }
  if (!out.length) return daily ? null : say(env, "📊 सक्रिय Campaign छैन।", kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }]]));
  return say(env, `📊 ${daily ? "दैनिक Report" : "Report"}\n\n${out.join("\n\n")}${adv.length ? "\n\n" + adv.join("\n") : ""}`, kb([[{ text: "➕ नयाँ Ad", callback_data: "na:0" }, { text: "📋 Campaigns", callback_data: "ls:0" }]]));
}
async function onMessage(env, msg) {
  const t = esc(msg.text).trim(); const low = t.toLowerCase();
  if (low === "/start" || low === "/menu") return say(env, "👋 StudyNotes Ads Bot तयार छ।\n\n➕ नयाँ Ad बनाउँछ (तपाईंले Approve नगरेसम्म खर्च हुँदैन)\n📊 Report, ⏸ Pause, ▶️ Resume, ⛔ Stop र 💰 बजेट यहीँबाट।", MENU);
  if (t.startsWith("➕") || low.startsWith("/newad")) { const m = t.match(/\b(SN[A-Z0-9]{3,8})\b/i); if (!m && t.startsWith("➕")) return productPicker(env); return newAd(env, m && m[1]); }
  if (t.startsWith("⚙️") || low === "/settings") return settingsCard(env);
  if (t.startsWith("📊") || low === "/report") return fullReport(env, false);
  if (t.startsWith("📋") || low === "/campaigns") return listCampaigns(env);
  if (t.startsWith("⏸")) return bulk(env, "PAUSED");
  if (t.startsWith("▶️")) return bulk(env, "ACTIVE");
  if (t.startsWith("⛔")) return bulk(env, "ARCHIVED");
  if (low === "/check") { try { const a = await meta(env, "GET", acct(env), { fields: "name,account_status,currency,amount_spent" }); return say(env, `✅ Meta जडान ठीक\n🏷 ${a.name}\n💱 ${a.currency}\n📌 status ${a.account_status}\n💸 कुल खर्च ${major(env, a.amount_spent)}`); } catch (e) { return say(env, "❗ " + String(e.message).slice(0, 400)); } }
  return say(env, "तलको बटन प्रयोग गर्नुहोस् 👇", MENU);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/setup" && url.searchParams.get("key") === env.TG_SECRET) {
      const hook = `${url.origin}/tg`; const r = await tg(env, "setWebhook", { url: hook, secret_token: env.TG_SECRET, allowed_updates: ["message", "callback_query"] });
      await say(env, "✅ Ads Bot जडान भयो। /start लेख्नुहोस्।", MENU).catch(() => {});
      return new Response(JSON.stringify({ webhook: hook, telegram: r, meta_token: !!env.META_TOKEN, account: !!env.AD_ACCOUNT_ID, page: !!env.PAGE_ID, kv: !!env.ADS, gemini: !!env.GEMINI_API_KEY }, null, 2), { headers: { "content-type": "application/json" } });
    }
    if (url.pathname === "/tg" && req.method === "POST") {
      if (req.headers.get("x-telegram-bot-api-secret-token") !== env.TG_SECRET) return new Response("no", { status: 403 });
      const u = await req.json().catch(() => null); if (!u) return new Response("ok");
      const from = String(((u.message || {}).chat || {}).id || ((u.callback_query || {}).message || {}).chat?.id || "");
      if (from !== String(env.TG_OWNER_CHAT_ID)) return new Response("ok");                 // मालिक मात्र
      ctx.waitUntil((async () => { try { env = await withCfg(env); await withDeadline((async () => { if (u.callback_query) { const d = String(u.callback_query.data); if (d.startsWith("ls:")) { await tg(env, "answerCallbackQuery", { callback_query_id: u.callback_query.id }); await listCampaigns(env); } else await onCallback(env, u.callback_query); } else if (u.message && u.message.text) await onMessage(env, u.message); })(), 27000); } catch (e) { await say(env, "❗ " + String(e.message || e).slice(0, 500)).catch(() => {}); } })());
      return new Response("ok");
    }
    return new Response("StudyNotes Ads Bot");
  },
  async scheduled(_e, env0, ctx) { ctx.waitUntil((async () => { const env = await withCfg(env0); await fullReport(env, true); const ended = await expire(env); await rotate(env, ended); })().catch(e => say(env0, "❗ " + String(e).slice(0, 300)).catch(() => {}))); },
};
