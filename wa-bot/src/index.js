// StudyNotes WhatsApp Auto-Assistant — Cloudflare Worker (Free plan)
// WhatsApp Cloud API ⇄ Worker ⇄ Telegram (owner approval)
// तपाईंले गर्ने काम: Telegram मा आएको Payment Screenshot हेरेर ✅ Approve थिच्ने। बाँकी सबै automatic।

const disp = p => /^\d{6,}$/.test(String(p)) ? "+" + p : "ID " + p;
const GRAPH = env => `https://graph.facebook.com/${env.GRAPH_VERSION || "v21.0"}`;
const DAY = 86400000, WINDOW_MS = 23.5 * 3600000;

/* ================= संदेशहरू (यहीँबाट सम्पादन गर्न सकिन्छ) ================= */
const MSG = {
  paidAskShot: (o, s) => `नमस्ते ${o.name || ""} 🙏\n\nतपाईंको order (${o.ref}) प्राप्त भयो ✅\n${o.itemsText}\n💰 Total: रु. ${o.total ? fm(o.total) : "-"}\n\nPayment गरिसक्नुभएको भए कृपया *Payment को Screenshot* यहीँ पठाउनुहोस्। हामी verify गरेर ${s.delivery} भित्र Ebook पठाइदिन्छौं।`,
  directPay: (o, s) => `नमस्ते ${o.name || ""} 🙏\n\nतपाईंको order (${o.ref}) प्राप्त भयो ✅\n${o.itemsText}\n💰 तिर्नुपर्ने रकम: *रु. ${o.total ? fm(o.total) : "-"}*\n\n👇 तलको QR Scan गरेर (eSewa, Khalti, Mobile Banking, Fonepay आदि) *ठ्याक्कै यही रकम* तिर्नुहोस्।\nPayment पछि *Screenshot* यहीँ पठाउनुहोस् — verify गरेर ${s.delivery} भित्र Ebook पठाइन्छ।`,
  directPayNoQr: (o, s) => `नमस्ते 🙏 तपाईंको order (${o.ref}) प्राप्त भयो।\n💰 रु. ${o.total ? fm(o.total) : "-"}\nPayment गर्न ${s.origin} खोलेर NSPAY बाट QR Scan गर्नुहोस्, अनि Screenshot यहीँ पठाउनुहोस्।`,
  gotShot: s => `Screenshot प्राप्त भयो ✅\nहामी अहिले verify गर्दैछौं — सामान्यतया ${s.delivery} भित्र Ebook यहीँ WhatsApp मा आइपुग्छ। 🙏`,
  shotNoOrder: () => `Screenshot प्राप्त भयो ✅ तर कुन Ebook को Payment हो भन्ने थाहा भएन।\nकृपया Ebook को नाम/ID लेखिदिनुहोस् (जस्तै: SN001CS), हामी verify गर्छौं।`,
  rejected: () => `माफ गर्नुहोला 🙏 Payment verify हुन सकेन।\nकृपया सही / स्पष्ट Payment Screenshot (रकम, मिति र Transaction ID देखिने) फेरि पठाइदिनुहोस्। केही समस्या भए यहीँ लेख्नुहोस्।`,
  delivered: (o, links) => `✅ Payment verify भयो — धन्यवाद ${o.name || ""}! 🎉\n\nतपाईंको Ebook:\n${links}\n\nKunai problem भए यहीँ लेख्नुहोस्।`,
  fu1: () => `नमस्ते 🙏 Ebook लिंक राम्ररी खुल्यो? Download/पढ्न केही समस्या भए यहीँ लेख्नुहोस्, हामी तुरुन्तै सहयोग गर्छौं।`,
  fu2: s => `नमस्ते 🙏 Ebook कस्तो लाग्यो? १–२ लाइन Feedback लेखिदिनुभयो भने हामीलाई धेरै सहयोग हुन्छ।${s.review ? `\n⭐ Review: ${s.review}` : ""}`,
  payReminder: o => `नमस्ते 🙏 तपाईंको order (${o.ref}) को Payment बाँकी देखिन्छ। Payment गरिसकेपछि *Screenshot* यहीँ पठाउनुहोस्, हामी तुरुन्तै Ebook पठाउँछौं। केही अलमल भए सोध्न सक्नुहुन्छ।`,
  handoff: () => `तपाईंको प्रश्न हाम्रो team लाई पठाइयो 🙏 छिट्टै यहीँ reply आउँछ।`,
  nonText: () => `तपाईंको message प्राप्त भयो 🙏 कृपया लेखेर सोध्नुहोस्, वा Payment Screenshot (फोटो) पठाउनुहोस्।`,
  rateLimit: () => `तपाईंको message प्राप्त भयो 🙏 हाम्रो team ले छिट्टै reply गर्नेछ।`,
};
const FOLLOWUP_AFTER_MIN = { fu1: 30, fu2: 20 * 60 };   // delivery पछि (मिनेट)
const REMIND_PAY_AFTER_MIN = 120;                         // Payment नगरेकालाई एकपटक reminder
const MAX_BOT_REPLIES_PER_DAY = 25;                       // प्रति ग्राहक (loop/abuse रोक्न)

/* ================= सानो सहायक कार्यहरू ================= */
const J = (d, st = 200) => new Response(JSON.stringify(d), { status: st, headers: { "content-type": "application/json" } });
const now = () => Date.now();
const getJ = async (env, k, d = null) => { try { const v = await env.BOT.get(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const putJ = (env, k, v, ttl) => env.BOT.put(k, JSON.stringify(v), ttl ? { expirationTtl: ttl } : undefined);
const hasDev = s => /[ऀ-ॿ]/.test(s || "");
const esc = s => String(s == null ? "" : s);
const fm = n => Number(n || 0).toLocaleString("en-US");
const money = n => Number(String(n).replace(/[^\d]/g, "")) || 0;

async function hmacOk(secret, body, header) {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const hex = [...sig].map(b => b.toString(16).padStart(2, "0")).join("");
  const a = hex, b = header.slice(7); if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}

/* ================= WhatsApp / Telegram API ================= */
async function getQr(env) {
  const h = { accept: "application/json", Origin: env.SITE_ORIGIN || "https://srain.com.np", Referer: (env.SITE_ORIGIN || "https://srain.com.np") + "/", "User-Agent": "Mozilla/5.0 (StudyNotesBot)" };
  const r = env.QR ? await env.QR.fetch(new Request("https://nspay-config.internal/", { headers: h })) : await fetch(env.QR_ENDPOINT, { headers: h });
  if (!r.ok) throw new Error("QR endpoint " + r.status + " " + (await r.text().catch(() => "")).slice(0, 120));
  const j = await r.json(); if (!j || !j.p) throw new Error("QR endpoint: p खाली");
  return atob(j.p);
}
async function waSend(env, to, payload) {
  const r = await fetch(`${GRAPH(env)}/${env.WA_PHONE_ID}/messages`, { method: "POST", headers: { Authorization: `Bearer ${env.WA_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", ...(/^\+?\d{6,}$/.test(String(to)) ? { to: String(to).replace(/^\+/, "") } : { recipient: String(to) }), ...payload }) });
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`WA ${r.status} ${t.slice(0, 200)}`); }
  return r.json().catch(() => ({}));
}
const waText = (env, to, body) => waSend(env, to, { type: "text", text: { body: body.slice(0, 4000), preview_url: true } });
const waImage = (env, to, link, caption) => waSend(env, to, { type: "image", image: { link, caption: (caption || "").slice(0, 900) } });

async function tg(env, method, body, isForm) {
  const r = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, { method: "POST", headers: isForm ? undefined : { "content-type": "application/json" }, body: isForm ? body : JSON.stringify(body) });
  return r.json().catch(() => ({}));
}
const tgOwner = (env, text, extra = {}) => tg(env, "sendMessage", { chat_id: env.TG_OWNER_CHAT_ID, text: text.slice(0, 4000), disable_web_page_preview: true, ...extra });

/* ================= Catalog (Website को products.json बाट) ================= */
async function catalog(env) {
  const c = await getJ(env, "cache:cat");
  if (c && now() - c.t < 600000) return c.v;
  try {
    const r = await fetch(`${env.SITE_ORIGIN}/data/products.json?cb=${Math.floor(now() / 600000)}`);
    const d = await r.json(); const site = ((d.products || []).find(p => p.id === "__site__" || p.site) || {}).site || {};
    const v = { products: (d.products || []).filter(p => p.title && p.regularPrice != null), site };
    await putJ(env, "cache:cat", { t: now(), v }); return v;
  } catch { return c ? c.v : { products: [], site: {} }; }
}
const priceOf = p => (p.offerActive && p.offerPrice ? p.offerPrice : p.regularPrice);
function fillSite(t, site) {
  const dl = (site.delivery && site.delivery.time) || "";
  return esc(t).replace(/\{delivery(Ne)?\}/g, dl).replace(/\{categories\}/g, "").replace(/\{[a-zA-Z]+\}/g, "").replace(/\s{2,}/g, " ").trim();
}
function siteBits(env, cat) {
  const dl = (cat.site.delivery && cat.site.delivery.time) || "३–५ मिनेट";
  return { delivery: dl, origin: env.SITE_ORIGIN, review: env.REVIEW_URL || "" };
}

/* ================= Order parsing (Website को WhatsApp message बाट) ================= */
function parseOrder(text) {
  if (!/Order\s*\(\s*\d+\s*Items?\)/i.test(text)) return null;
  const items = []; const re = /^\s*\d+\.\s*\[([A-Z0-9]{4,12})\]\s*(.+)$/gm; let m;
  while ((m = re.exec(text))) {
    const sub = (m[2].match(/\(([A-Z0-9,\s]{4,})\)/) || [])[1];
    items.push({ id: m[1], title: m[2].replace(/\s*[—-]\s*🎁.*$/, "").trim(), sub: sub ? sub.split(/[,\s]+/).filter(x => /^[A-Z0-9]{4,12}$/.test(x)) : [] });
  }
  if (!items.length) return null;
  const g = r => ((text.match(r) || [])[1] || "").trim();
  const paid = /Total Paid Amount/i.test(text) || /Ref:\*?\s*[A-Z]/i.test(text);
  return {
    kind: paid ? "paid" : "direct", items,
    ref: g(/Ref:\*?\s*([A-Z0-9-]{6,})/i) || ("WA-" + new Date().toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(Math.floor(Math.random() * 9000 + 1000))),
    name: g(/Name:\*?\s*(.+)/i).replace(/\*/g, ""),
    total: money(g(/(?:Total Paid Amount|Final Amount):\*?\s*(?:रु\.?|NPR|Rs\.?)?\s*([\d,]+)/i)),
  };
}
const itemsText = o => o.items.map((i, n) => `${n + 1}. [${i.id}] ${i.title}`).join("\n");

/* ================= FAQ + Intent ================= */
const norm = s => esc(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const has = (t, words) => words.some(w => t.includes(w));
function intent(t) {
  const n = norm(t);
  if (/^(hi|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|hlo|hii+)\b/.test(n) && n.split(" ").length <= 4) return "hi";
  if (/^(thanks|thank you|thankyou|dhanyabad|dhanyawad|धन्यवाद|ok|okay|ठिक छ|thik cha|👍|🙏)\b/.test(n) && n.split(" ").length <= 4) return "thanks";
  if (has(n, ["thag", "ठग", "dhoka", "धोका", "fraud", "scam", "complain", "गुनासो", "gunaso", "police", "consumer"])) return null;   // रिसाएको/गुनासो → Owner लाई handoff
  if (has(n, ["refund", "paisa pheri", "paisa farka", "money back", "पैसा फिर्ता", "फिर्ता", "रिफन्ड"])) return "refund";
  if (has(n, ["replacement", "replace", "badal", "बदल", "galat ebook", "wrong ebook", "corrupt", "damaged", "incomplete", "बिग्रे", "bigriyo", "bigreko", "गलत ebook", "गलत इबुक"])) return "replace";
  if (has(n, ["download vayena", "download bhayena", "download hudaina", "download भएन", "डाउनलोड भएन", "link kaam", "link khuldaina", "file khuldaina", "खुल्दैन", "kholna sakina", "ebook paina", "ebook ayena", "ebook aayena", "ayena", "aayena", "आएन", "आएको छैन", "पुगेन", "पाइनँ", "paina", "not received", "didnt receive", "did not receive", "not working", "kaam gardaina", "काम गर्दैन"])) return "problem";
  if (has(n, ["support", "contact", "sampark", "सम्पर्क", "email", "gmail", "helpline", "phone number", "number dinu", "नम्बर दिनु", "help"])) return "support";
  if (has(n, ["delivery", "kahile", "कहिले", "कति समय", "kati bela", "kati time", "कति बेर", "कति मिनेट", "when will", "kati minute", "kati din"])) return "delivery";
  if (has(n, ["how to pay", "kasari pay", "payment kasari", "कसरी तिर्ने", "कसरी payment", "esewa", "khalti", "fonepay", "qr", "भुक्तानी कसरी", "payment garne", "kasari tirne"])) return "pay";
  if (has(n, ["price", "rate", "mulya", "मूल्य", "दाम", "कति पर्छ", "kati parcha", "kati paryo", "kati ho", "kati rupiya", "kati paisa", "कति रुपैयाँ", "कति रुपैया"])) return "price";
  if (has(n, ["list", "kun kun", "के के", "which ebook", "available", "catalog", "कुन कुन", "ebooks"])) return "list";
  return null;
}
function faqMatch(t, site) {
  const items = ((site.faq && site.faq.items) || []).filter(x => x.visible !== false && x.q && x.a);
  const qt = new Set(norm(t).split(" ").filter(w => w.length > 2)); if (!qt.size) return null;
  let best = null, bs = 0;
  for (const f of items) {
    const ft = new Set(norm(f.q + " " + (f.k || "")).split(" ").filter(w => w.length > 2));
    let hit = 0; qt.forEach(w => { if (ft.has(w)) hit++; });
    const sc = hit / Math.max(2, Math.min(qt.size, ft.size));
    if (hit >= 2 && sc > bs) { bs = sc; best = f; }
  }
  return best && bs >= 0.5 ? fillSite(best.a, site) : null;
}
function answerIntent(it, cat, s) {
  const ps = cat.products.filter(p => p.status === "published" && p.availability !== "soldout");
  const list = ps.map(p => `• [${p.id}] ${p.short || p.title}`).join("\n");
  if (it === "hi") return `नमस्ते! StudyNotes मा स्वागत छ 🙏\n\nहाम्रा Ebooks:\n${list}\n\nEbook को नाम/ID लेखेर मूल्य सोध्न सक्नुहुन्छ, वा ${s.origin} बाट सिधै order गर्नुहोस्।`;
  if (it === "refund") return `Refund नीति 📄\nसबै Digital Ebook खरिद delivery भएपछि वा access गरेपछि अन्तिम हुन्छ र पैसा फिर्ता (refund) हुँदैन।\nPayment वा delivery मा कुनै समस्या भए यहीँ लेख्नुहोस् — हामी सहयोग गर्छौं। 🙏`;
  if (it === "replace") return `Replacement नीति 📄\nयदि तपाईंले बिग्रेको (corrupted), अपूर्ण (incomplete), क्षतिग्रस्त (damaged) वा गलत Ebook पाउनुभयो भने, जाँच (verification) पछि हामी कुनै अतिरिक्त शुल्क बिना सही/नयाँ copy पठाइदिन्छौं। 🙏\nकृपया समस्या के हो र Order Ref यहीँ लेख्नुहोस्।`;
  if (it === "problem") return `माफ गर्नुहोला 🙏 कृपया यी दुई कुरा यहीँ लेख्नुहोस्:\n1) Order Ref (जस्तै WA-2026…) वा नाम\n2) के समस्या आयो (link नखुलेको / Ebook नआएको / गलत वा बिग्रेको फाइल)\nहामी जाँच गरी तुरुन्तै सहयोग गर्छौं।`;
  if (it === "support") return `Customer Support 📞\n🌐 ${s.origin}/\n✉️ studynotes.nasa@gmail.com\n💬 WhatsApp: +977 9707509818 (यही नम्बर)\n\nPayment, Order वा Ebook delivery सम्बन्धी जे समस्या भए पनि यहीँ लेख्नुहोस् — हामी सहयोग गर्न तयार छौं। 🙏`;
  if (it === "thanks") return `धन्यवाद! 🙏 अरू केही चाहिएमा यहीँ लेख्नुहोस्।`;
  if (it === "list") return `उपलब्ध Ebooks:\n${list}\n\nपूरा विवरण: ${s.origin}`;
  if (it === "price") return `हाम्रा Ebooks को आजको मूल्य:\n${ps.map(p => `• [${p.id}] ${p.short || p.title} — रु. ${priceOf(p)}${p.offerActive && p.regularPrice > priceOf(p) ? ` (Regular रु. ${p.regularPrice})` : ""}`).join("\n")}\n\nOrder: ${s.origin}`;
  if (it === "delivery") return `Payment verify भएपछि ${s.delivery} भित्र Ebook यहीँ WhatsApp मा पठाइन्छ। 📲`;
  if (it === "pay") return `Payment गर्ने तरिका:\n1) ${s.origin} मा Ebook छानेर "NSPAY" थिच्नुहोस्\n2) QR Scan गरी (eSewa/Khalti/Mobile Banking/Fonepay) रकम तिर्नुहोस्\n3) Payment Screenshot यहीँ पठाउनुहोस्\nVerify पछि ${s.delivery} भित्र Ebook आइपुग्छ।`;
}
async function aiAnswer(env, text, cat, s) {
  if (!env.AI) return null;
  const facts = cat.products.filter(p => p.status === "published").map(p => `[${p.id}] ${p.title} | रु.${priceOf(p)} (regular ${p.regularPrice}) | ${p.pages || "?"} pages | ${p.summary || p.short || ""}`.slice(0, 260)).join("\n");
  const faqs = ((cat.site.faq && cat.site.faq.items) || []).filter(x => x.visible !== false).map(x => `Q: ${x.q}\nA: ${fillSite(x.a, cat.site)}`).join("\n").slice(0, 3500);
  const sys = `You are the WhatsApp assistant of ${env.STORE_NAME || "StudyNotes"}, a Nepali ebook store. Answer ONLY from the facts below. Reply in the customer's language/script (Nepali Devanagari, romanized Nepali, or English), max 2 short lines, friendly. Never invent prices, discounts, links or policies. STORE POLICY (exact): Refund — all digital ebook purchases are final and non-refundable once delivered or accessed; for payment or delivery issues the customer should contact support. Replacement — if a customer receives a damaged, corrupted, incomplete or incorrect ebook, StudyNotes provides a corrected or replacement copy at no extra cost after verification. Support — website ${s.origin}/ , email studynotes.nasa@gmail.com , WhatsApp +977 9707509818 (this number). Delivery after payment verification: ${s.delivery}. Payment = scan QR on ${s.origin}, then send screenshot here; owner verifies manually. If the answer is not in the facts, or the customer is angry/complaining/asks for refund or custom deal, reply with exactly: HANDOFF\n\nPRODUCTS:\n${facts}\n\nFAQ:\n${faqs}`;
  try {
    const r = await env.AI.run(env.AI_MODEL || "@cf/meta/llama-3.1-8b-instruct", { messages: [{ role: "system", content: sys }, { role: "user", content: text.slice(0, 500) }], max_tokens: 160 });
    const out = esc(r && (r.response || r.result || "")).trim();
    if (!out || /HANDOFF/i.test(out)) return null; return out;
  } catch { return null; }
}

/* ================= Delivery links ================= */
// Google Drive "share" link → ग्राहकले थिच्दा सिधै Download सुरु हुने link
function normLink(l) {
  const m = String(l).match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^\s]*&)?id=)([\w-]{10,})/);
  return m ? `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t` : String(l);
}
async function resolveLinks(env, order) {
  const lines = [], missing = [], seen = new Set(), add = (label, l) => { if (!seen.has(l)) { seen.add(l); lines.push(`📘 ${label}\n${l}`); } };
  for (const it of order.items) {
    const own = await env.BOT.get("link:" + it.id);
    if (own) { add(it.title, own); continue; }
    if (it.sub && it.sub.length) {
      for (const sid of it.sub) { const l = await env.BOT.get("link:" + sid); l ? add(`[${sid}]`, l) : missing.push(sid); }
    } else missing.push(it.id);
  }
  return { text: lines.join("\n\n"), missing };
}

/* ================= WhatsApp incoming ================= */
async function handleWa(env, body) {
  for (const e of body.entry || []) for (const ch of e.changes || []) {
    const v = ch.value || {}; const names = {}; (v.contacts || []).forEach(c => names[c.wa_id] = c.profile && c.profile.name);
    for (const m of v.messages || []) {
      const c0 = (v.contacts || [])[0] || {};
      m.from = m.from || c0.wa_id || m.from_user_id || c0.user_id || m.user_id || "";
      if (!m.from) await tgOwner(env, `🔎 Debug: customer ID अनौठो आयो → from="${String(m.from).slice(0, 40)}" | message keys: ${Object.keys(m).join(",")} | contact keys: ${Object.keys(c0).join(",")}`).catch(() => {});
      if (!m.from) continue;
      try { await onMessage(env, m, names[m.from] || ""); } catch (err) { await tgOwner(env, `⚠️ Bot error: ${String(err).slice(0, 300)}`).catch(() => {}); } }
  }
}
async function onMessage(env, m, profileName) {
  const phone = m.from; const ps = (await getJ(env, "p:" + phone)) || { ids: [], n: 0, day: "" };
  if ((ps.ids || []).includes(m.id)) return;                       // duplicate webhook
  ps.ids = [...(ps.ids || []).slice(-6), m.id]; ps.last_in = now(); ps.name = ps.name || profileName;
  const today = new Date().toISOString().slice(0, 10); if (ps.day !== today) { ps.day = today; ps.n = 0; }
  const cat = await catalog(env), S = siteBits(env, cat);
  const type = m.type; const text = type === "text" ? (m.text && m.text.body) || "" : (m[type] && m[type].caption) || "";
  const paused = ps.paused_until && ps.paused_until > now();
  const reply = async t => { if (paused) return; if (ps.n >= MAX_BOT_REPLIES_PER_DAY) { if (ps.n === MAX_BOT_REPLIES_PER_DAY) { ps.n++; await waText(env, phone, MSG.rateLimit()); } return; } ps.n++; await waText(env, phone, t); };
  const mirror = (env.TG_MIRROR || "handoff") === "all";
  const who = `${ps.name || "Customer"} (${disp(phone)})`;
  const save = () => putJ(env, "p:" + phone, ps);

  if (type === "text") {
    const o = parseOrder(text);
    if (o) {                                                         // --- Order message
      const order = { ...o, phone, name: o.name || ps.name || "", itemsText: itemsText(o), status: o.kind === "paid" ? "awaiting_shot" : "awaiting_payment", created: now(), remind: 0 };
      await putJ(env, "o:" + order.ref, order); ps.open = order.ref;
      const open = (await getJ(env, "open", [])).filter(r => r !== order.ref); open.push(order.ref); await putJ(env, "open", open);
      await tgOwner(env, `🛒 नयाँ Order — ${order.kind === "paid" ? "Payment गरेको भन्छ (Screenshot कुर्दै)" : "Payment बाँकी"}\nRef: ${order.ref}\n👤 ${order.name || who}\n📱 ${disp(phone)}\n${order.itemsText}\n💰 रु. ${fm(order.total)}`);
      if (order.kind === "paid") await reply(MSG.paidAskShot(order, S));
      else {
        let sent = false;
        try { const payload = await getQr(env); if (payload) { await reply(MSG.directPay(order, S)); if (!paused) await waImage(env, phone, "https://api.qrserver.com/v1/create-qr-code/?size=700x700&margin=20&data=" + encodeURIComponent(payload), `रु. ${fm(order.total)} • ${order.ref}`); sent = true; } } catch (err) { await tgOwner(env, `⚠️ QR load नभयो: ${String(err).slice(0, 220)}`).catch(() => {}); }
        if (!sent) await reply(MSG.directPayNoQr(order, S));
      }
      return save();
    }
    const it = intent(text);
    if (it) { await reply(answerIntent(it, cat, S)); if (["refund", "replace", "problem"].includes(it)) await tgOwner(env, `⚠️ Customer समस्या/माग (${it})\n👤 ${who}\n💬 ${text.slice(0, 300)}\n\nReply: /reply ${phone} <message>`).catch(() => {}); if (mirror) await tgOwner(env, `💬 ${who}: ${text}`); return save(); }
    const open = ps.open ? await getJ(env, "o:" + ps.open) : null;
    if (open && ["awaiting_shot", "awaiting_payment"].includes(open.status) && /(payment|paid|gare|gariyo|garyo|done|pathaye|भुक्तानी|गरें|गरेँ|गरेको)/i.test(text)) {
      await reply(`धन्यवाद 🙏 कृपया Payment को *Screenshot* यहीँ पठाइदिनुहोस् — त्यसपछि हामी तुरुन्तै verify गर्छौं।`); await tgOwner(env, `💬 ${who}: ${text}`); return save();
    }
    const f = faqMatch(text, cat.site); if (f) { await reply(f); if (mirror) await tgOwner(env, `💬 ${who}: ${text}\n🤖 ${f.slice(0, 200)}`); return save(); }
    const ai = await aiAnswer(env, text, cat, S);
    if (ai) { await reply(ai); if (mirror) await tgOwner(env, `💬 ${who}: ${text}\n🤖 ${ai.slice(0, 200)}`); return save(); }
    await reply(MSG.handoff()); await tgOwner(env, `🙋 बोटले जवाफ दिन सकेन — तपाईंले reply गर्नुपर्छ\n👤 ${who}\n💬 ${text}\n\nReply: /reply ${phone} <message>`); return save();
  }

  if (type === "image" || type === "document") {                      // --- Screenshot
    const media = m[type]; const order = ps.open ? await getJ(env, "o:" + ps.open) : null;
    const live = order && ["awaiting_shot", "awaiting_payment", "rejected"].includes(order.status) ? order : null;
    let caption = `🧾 Payment Screenshot\n👤 ${live && live.name || who}\n📱 ${disp(phone)}\n`;
    caption += live ? `Ref: ${live.ref}\n${live.itemsText}\n💰 रु. ${fm(live.total)}\n\nरकम र Transaction मिलाएर निर्णय गर्नुहोस् 👇` : `⚠️ यो ग्राहकको open order भेटिएन।${text ? "\nNote: " + text : ""}`;
    try {
      const mi = await (await fetch(`${GRAPH(env)}/${media.id}`, { headers: { Authorization: `Bearer ${env.WA_TOKEN}` } })).json();
      const bin = await fetch(mi.url, { headers: { Authorization: `Bearer ${env.WA_TOKEN}` } }); const blob = await bin.blob();
      const fd = new FormData(); fd.append("chat_id", env.TG_OWNER_CHAT_ID); fd.append("caption", caption.slice(0, 1000));
      if (live) fd.append("reply_markup", JSON.stringify({ inline_keyboard: [[{ text: "✅ Approve & Send Ebook", callback_data: "ok:" + live.ref }], [{ text: "❌ Reject", callback_data: "no:" + live.ref }]] }));
      const isImg = (mi.mime_type || "").startsWith("image/"); fd.append(isImg ? "photo" : "document", blob, isImg ? "payment.jpg" : "payment.pdf");
      await tg(env, isImg ? "sendPhoto" : "sendDocument", fd, true);
    } catch (err) { await tgOwner(env, caption + `\n(⚠️ फोटो ल्याउन सकिएन: ${String(err).slice(0, 100)}) — WhatsApp मा हेर्नुहोस्।`, live ? { reply_markup: { inline_keyboard: [[{ text: "✅ Approve & Send Ebook", callback_data: "ok:" + live.ref }], [{ text: "❌ Reject", callback_data: "no:" + live.ref }]] } } : {}); }
    if (live) { live.status = "verifying"; live.shotAt = now(); await putJ(env, "o:" + live.ref, live); await reply(MSG.gotShot(S)); } else await reply(MSG.shotNoOrder());
    return save();
  }
  await reply(MSG.nonText()); await tgOwner(env, `📎 ${who} ले ${type} पठायो (बोटले बुझ्दैन) — WhatsApp मा हेर्नुहोस्।`); return save();
}

/* ================= Telegram (owner) ================= */
async function deliver(env, ref, byWho) {
  const o = await getJ(env, "o:" + ref); if (!o) return "Order भेटिएन";
  if (o.status === "delivered") return "पहिले नै पठाइसकिएको छ ✅";
  const ps = (await getJ(env, "p:" + o.phone)) || {}; const { text, missing } = await resolveLinks(env, o);
  if (missing.length) return `❗ यी Ebook को link सेट छैन: ${missing.join(", ")}\nपहिले: /setlink ${missing[0]} <link>\nत्यसपछि फेरि Approve थिच्नुहोस्।`;
  const msg = MSG.delivered(o, text);
  if (!ps.last_in || now() - ps.last_in > WINDOW_MS) return `⏰ ग्राहकको 24 घण्टे WhatsApp window बन्द भइसक्यो — API ले पठाउन सक्दैन।\nWhatsApp App बाट आफैं यो पठाउनुहोस्:\n\n${msg}`;
  try { await waText(env, o.phone, msg); } catch (err) { return `❗ पठाउन सकिएन: ${String(err).slice(0, 200)}`; }
  o.status = "delivered"; o.deliveredAt = now(); o.fu = []; await putJ(env, "o:" + ref, o); return `✅ Ebook पठाइयो — ${o.name || o.phone} (${ref})`;
}
async function onTelegram(env, u) {
  const cb = u.callback_query;
  if (cb) {
    if (String(cb.from.id) !== String(env.TG_OWNER_CHAT_ID)) return;
    const [act, ref] = (cb.data || "").split(":"); let res = "";
    if (act === "ok") res = await deliver(env, ref);
    else if (act === "no") { const o = await getJ(env, "o:" + ref); if (o && o.status !== "delivered") { o.status = "rejected"; await putJ(env, "o:" + ref, o); try { await waText(env, o.phone, MSG.rejected()); res = "❌ Reject गरियो — ग्राहकलाई सूचना गयो"; } catch (e) { res = "❌ Reject (WhatsApp window बन्द हुन सक्छ): " + String(e).slice(0, 120); } } else res = "Order भेटिएन / पहिले नै delivered"; }
    await tg(env, "answerCallbackQuery", { callback_query_id: cb.id, text: res.slice(0, 190) });
    await tgOwner(env, res); return;
  }
  const m = u.message; if (!m || !m.text) return; const chat = String(m.chat.id);
  if (chat !== String(env.TG_OWNER_CHAT_ID)) { await tg(env, "sendMessage", { chat_id: chat, text: `तपाईंको Chat ID: ${chat}\n(यही नम्बर Cloudflare मा TG_OWNER_CHAT_ID मा राख्नुहोस्)` }); return; }
  const [cmd, ...rest] = m.text.trim().split(/\s+/);
  if (cmd === "/start" || cmd === "/help") return void await tgOwner(env, `StudyNotes Bot 🤖\n\n/setlink ID लिंक — Ebook को delivery link सेट\n/links — सेट भएका links\n/orders — खुला orders\n/reply नम्बर सन्देश — ग्राहकलाई WhatsApp reply (24 घण्टा भित्र)\n/pause नम्बर [घण्टा] — त्यो ग्राहकमा बोट चुप (default 6)\n/resume नम्बर — बोट फेरि चालु`);
  if (cmd === "/setlink") { const id = (rest[0] || "").toUpperCase(), link = rest[1]; if (!/^[A-Z0-9]{4,12}$/.test(id) || !/^https:\/\//.test(link || "")) return void await tgOwner(env, "प्रयोग: /setlink SN001CS https://drive.google.com/…"); const fin = normLink(link); await env.BOT.put("link:" + id, fin); const l = await getJ(env, "links", []); if (!l.includes(id)) { l.push(id); await putJ(env, "links", l); } return void await tgOwner(env, `✅ ${id} को link सेट भयो` + (fin !== link ? "\n📥 Direct Download link बनाइयो (ग्राहकले थिच्दा सिधै download हुन्छ)" : /drive\.google\.com\/drive\/folders/.test(link) ? "\n⚠️ यो Folder link हो — सिधै download हुँदैन। एउटै .zip file को link राख्नु राम्रो।" : "")); }
  if (cmd === "/links") { const l = await getJ(env, "links", []); return void await tgOwner(env, l.length ? "Links सेट भएका Ebooks:\n" + l.join(", ") : "कुनै link सेट छैन। /setlink प्रयोग गर्नुहोस्।"); }
  if (cmd === "/orders") { const open = await getJ(env, "open", []); const rows = []; for (const r of open) { const o = await getJ(env, "o:" + r); if (o) rows.push(`${o.ref} • ${o.status} • ${o.name || o.phone} • रु.${fm(o.total)}`); } return void await tgOwner(env, rows.length ? rows.join("\n") : "खुला order छैन।"); }
  if (cmd === "/reply") { const ph = (rest[0] || "").replace(/^\+/, "").replace(/[^A-Za-z0-9.]/g, ""), t = rest.slice(1).join(" "); if (!ph || !t) return void await tgOwner(env, "प्रयोग: /reply 97797XXXXXXXX तपाईंको सन्देश"); try { await waText(env, ph, t); await tgOwner(env, "✅ पठाइयो"); } catch (e) { await tgOwner(env, "❗ पठाउन सकिएन (24 घण्टे window बन्द?): " + String(e).slice(0, 150)); } return; }
  if (cmd === "/pause" || cmd === "/resume") { const ph = (rest[0] || "").replace(/^\+/, "").replace(/[^A-Za-z0-9.]/g, ""); if (!ph) return void await tgOwner(env, `प्रयोग: ${cmd} 97797XXXXXXXX`); const p = (await getJ(env, "p:" + ph)) || { ids: [] }; p.paused_until = cmd === "/pause" ? now() + (Number(rest[1]) || 6) * 3600000 : 0; await putJ(env, "p:" + ph, p); return void await tgOwner(env, cmd === "/pause" ? `⏸ +${ph} मा बोट चुप` : `▶️ +${ph} मा बोट चालु`); }
}

/* ================= Cron: follow-up / reminder ================= */
async function cron(env) {
  const open = await getJ(env, "open", []); if (!open.length) return; const cat = await catalog(env), S = siteBits(env, cat); const keep = [];
  for (const ref of open) {
    const o = await getJ(env, "o:" + ref); if (!o) continue; const ps = (await getJ(env, "p:" + o.phone)) || {}; const winOpen = ps.last_in && now() - ps.last_in < WINDOW_MS; const paused = ps.paused_until && ps.paused_until > now();
    let changed = false;
    if (o.status === "delivered") {
      const mins = (now() - o.deliveredAt) / 60000; o.fu = o.fu || [];
      for (const k of ["fu1", "fu2"]) if (!o.fu.includes(k) && mins >= FOLLOWUP_AFTER_MIN[k]) { if (winOpen && !paused) { try { await waText(env, o.phone, MSG[k](S)); } catch {} } o.fu.push(k); changed = true; }
      if (mins > 3 * 24 * 60 || o.fu.length >= 2) { if (changed) await putJ(env, "o:" + ref, o); continue; }   // काम सकियो → खुला सूचीबाट हटाउने
    } else if (o.status === "awaiting_payment" && !o.remind && ps.open === o.ref && (now() - o.created) / 60000 >= REMIND_PAY_AFTER_MIN && winOpen && !paused) {
      try { await waText(env, o.phone, MSG.payReminder(o)); } catch {} o.remind = 1; changed = true;
    } else if (o.status === "verifying" && !o.ownerPing && (now() - o.shotAt) / 60000 >= 20) {
      await tgOwner(env, `⏰ ${o.name || o.phone} को Screenshot ${Math.round((now() - o.shotAt) / 60000)} मिनेटदेखि verify हुन बाँकी छ (${o.ref})`, { reply_markup: { inline_keyboard: [[{ text: "✅ Approve", callback_data: "ok:" + o.ref }, { text: "❌ Reject", callback_data: "no:" + o.ref }]] } }); o.ownerPing = 1; changed = true;
    }
    if (now() - o.created > 14 * DAY) continue;
    if (changed) await putJ(env, "o:" + ref, o); keep.push(ref);
  }
  if (keep.length !== open.length) await putJ(env, "open", keep);
}

/* ================= Router ================= */
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.pathname === "/wa" && req.method === "GET") {
      return u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === env.WA_VERIFY_TOKEN && env.WA_VERIFY_TOKEN ? new Response(u.searchParams.get("hub.challenge")) : new Response("forbidden", { status: 403 });
    }
    if (u.pathname === "/wa" && req.method === "POST") {
      const raw = await req.text();
      if (!(await hmacOk(env.WA_APP_SECRET, raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
      let body; try { body = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
      ctx.waitUntil(handleWa(env, body)); return new Response("ok");
    }
    if (u.pathname === "/tg" && req.method === "POST") {
      if (!env.TG_SECRET || req.headers.get("x-telegram-bot-api-secret-token") !== env.TG_SECRET) return new Response("forbidden", { status: 403 });
      const upd = await req.json().catch(() => null); if (upd) ctx.waitUntil(onTelegram(env, upd).catch(e => tgOwner(env, "⚠️ " + String(e).slice(0, 300)))); return new Response("ok");
    }
    if (u.pathname === "/setup" && env.TG_SECRET && u.searchParams.get("key") === env.TG_SECRET) {   // एकपटक खोल्नुहोस्: Telegram webhook जोड्छ
      const r = await tg(env, "setWebhook", { url: `${u.origin}/tg`, secret_token: env.TG_SECRET, allowed_updates: ["message", "callback_query"] });
      return J({ telegram: r, whatsappWebhookUrl: `${u.origin}/wa`, kv: !!env.BOT, ai: !!env.AI, waPhoneId: !!env.WA_PHONE_ID, waToken: !!env.WA_TOKEN, appSecret: !!env.WA_APP_SECRET, verifyToken: !!env.WA_VERIFY_TOKEN, tgOwner: !!env.TG_OWNER_CHAT_ID });
    }
    return new Response("StudyNotes WhatsApp Assistant ✅", { status: 200 });
  },
  async scheduled(_e, env, ctx) { ctx.waitUntil(cron(env)); },
};
