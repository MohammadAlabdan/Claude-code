// Social-account kit: profile pictures sized per platform, headers, Instagram highlight covers, video intro/outro,
// a 3-post launch row, a video watermark, ready bios and an email signature. Writes brand/accounts/ and its index.json,
// which build-kit.cjs turns into the «تجهيز الحسابات» section of /brand/. Run: node brand/tools/account-kit.cjs
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const B = path.resolve(__dirname, "..");
const OUT = path.join(B, "accounts");
const C = { teal: "#0E3B3A", deep: "#0A2C2B", gold: "#C9A66B", cream: "#F3EDE2", paper: "#F7F3EC", ink: "#10292A" };
const SITE = "jay-live.netlify.app";
const SLOGAN = "دورك جاي.. وأنت مرتاح";
const svgOf = (f) => fs.readFileSync(path.join(B, f), "utf8");
const MARK = svgOf("jay-mark.svg"), MARK_DARK = svgOf("jay-mark-on-dark.svg");
const LOGO = svgOf("jay-logo-horizontal.svg"), LOGO_DARK = svgOf("jay-logo-horizontal-on-dark.svg");
const COMPACT_DARK = svgOf("jay-logo-compact-on-dark.svg");
const img = (svg, style) => `<img style="${style}" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`;

// Tabler icons (MIT), outline paths, for the highlight covers.
const ICON = {
  route: '<path d="M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4z"/><path d="M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"/>',
  store: '<path d="M3 21l18 0"/><path d="M3 7v1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1h-18l2 -4h14l2 4"/><path d="M5 21l0 -10.15"/><path d="M19 21l0 -10.15"/><path d="M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4"/>',
  tag: '<path d="M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/><path d="M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3z"/>',
  help: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M12 16v.01"/><path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483"/>',
  chat: '<path d="M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1"/>',
  new: '<path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z"/>',
  kid: '<path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/><path d="M9 10l.01 0"/><path d="M15 10l.01 0"/><path d="M9.5 15a3.5 3.5 0 0 0 5 0"/><path d="M12 3a2 2 0 0 0 0 4"/>',
  offer: '<path d="M9 15l6 -6"/><circle cx="9.5" cy="9.5" r=".5" fill="currentColor"/><circle cx="14.5" cy="14.5" r=".5" fill="currentColor"/><path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/>',
};
const icon = (k, size, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${ICON[k]}</svg>`;

const fontCss = ["Regular:400", "Medium:500", "SemiBold:600", "Bold:700"].map((x) => { const [w, n] = x.split(":");
  return `@font-face{font-family:"Readex Pro";src:url("file://${B}/fonts/ReadexPro-${w}.ttf");font-weight:${n}}@font-face{font-family:"Plex";src:url("file://${B}/fonts/IBMPlexSansArabic-${w}.ttf");font-weight:${n}}`; }).join("");
const page = (w, h, body, bg = C.teal) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${fontCss}
*{box-sizing:border-box;margin:0}html,body{width:${w}px;height:${h}px;overflow:hidden}
body{background:${bg};font-family:"Plex",sans-serif;color:${C.cream};position:relative}
.d{font-family:"Readex Pro",sans-serif}.gold{color:${C.gold}}
.glow{position:absolute;inset:0;background:radial-gradient(70% 60% at 80% 10%,#18595A 0%,transparent 70%),radial-gradient(60% 50% at 10% 95%,#0A2C2B 0%,transparent 70%)}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
</style></head><body>${body}</body></html>`;

// Each item: file, group, name, size note, html (w,h) — rendered at 1:1 pixels.
const items = [];
const add = (group, file, name, w, h, html, note = "") => items.push({ group, file, name, w, h, html, note });

// 1) Profile pictures: the ticket mark centred inside the circle crop, one per platform at its upload size.
const avatar = (s, dark = true) => page(s, s, `${dark ? '<div class="glow"></div>' : ""}<div class="c">${img(dark ? MARK_DARK : MARK, `width:${Math.round(s * 0.6)}px`)}</div>`, dark ? C.teal : C.cream);
for (const [p, s, note] of [["instagram", 1080, "انستقرام يعرضها دائرة صغيرة. ارفعها كما هي"], ["tiktok", 1080, "تيك توك: دائرة، والحد الأدنى ٢٠٠×٢٠٠"],
  ["snapchat", 1080, "سناب شات: للملف العام (Public Profile)"], ["x", 400, "إكس: المقاس الموصى به ٤٠٠×٤٠٠"],
  ["google", 800, "صورة حساب قوقل وجيميل، تظهر جنب كل إيميل ترسله"], ["whatsapp", 640, "واتساب للأعمال"]])
  add("profiles", `profile-${p}-${s}.png`, { instagram: "انستقرام", tiktok: "تيك توك", snapchat: "سناب شات", x: "إكس", google: "قوقل وجيميل", whatsapp: "واتساب للأعمال" }[p], s, s, avatar(s), note);
add("profiles", "profile-cream-1080.png", "نسخة كريمية (لأي منصة)", 1080, 1080, avatar(1080, false), "لو حبيت صورة فاتحة تختلف عن خلفية المنصة الداكنة");

// 2) Headers: content kept in the middle band, away from the avatar corner (it sits bottom-left or bottom-right by language).
const header = (w, h, dark) => page(w, h, `${dark ? '<div class="glow"></div>' : ""}
  <div class="c" style="gap:${Math.round(h * 0.05)}px;padding-bottom:${Math.round(h * 0.12)}px">${img(dark ? LOGO_DARK : LOGO, `height:${Math.round(h * 0.4)}px`)}
  <div class="d" style="font-size:${Math.round(h * 0.075)}px;font-weight:600;color:${dark ? C.cream : C.ink}">خلّ زبونك ينتظر في سيارته… <span style="color:${dark ? C.gold : "#8E6A2C"}">مو عند الباب</span></div>
  <div style="font-size:${Math.round(h * 0.05)}px;direction:ltr;color:${dark ? "#CFDCD6" : "#5C6B67"}">${SITE}</div></div>`, dark ? C.teal : C.paper);
add("covers", "x-header-teal-1500x500.png", "غلاف إكس · أخضر", 1500, 500, header(1500, 500, true), "١٥٠٠×٥٠٠، والكلام في النص بعيد عن مكان صورة الحساب");
add("covers", "x-header-cream-1500x500.png", "غلاف إكس · كريمي", 1500, 500, header(1500, 500, false), "");
add("covers", "linkedin-cover-1584x396.png", "غلاف لينكدإن", 1584, 396, header(1584, 396, true), "لو فتحت صفحة شركة على لينكدإن");

// 3) Instagram highlight covers: icon in the centre circle, the label is typed in Instagram itself.
const HL = [["route", "كيف يشتغل"], ["store", "الأنشطة"], ["tag", "الباقات"], ["offer", "العروض"], ["kid", "استلام آمن"], ["help", "أسئلة"], ["new", "جديد"], ["chat", "تواصل"]];
HL.forEach(([k, label], i) => add("highlights", `highlight-${String(i + 1).padStart(2, "0")}-${k}.png`, label, 1080, 1920,
  page(1080, 1920, `<div class="glow"></div><div class="c"><div style="width:560px;height:560px;border-radius:50%;border:6px solid ${C.gold};display:grid;place-items:center;background:rgba(10,44,43,.55)">${icon(k, 300, C.gold)}</div></div>`), `اكتب «${label}» كاسم للهايلايت في انستقرام`));

// 4) Video frames: intro, outro and a cover with room for a title (Reels, TikTok, Snapchat Spotlight, stories).
add("video", "video-intro-1080x1920.png", "بداية الفيديو", 1080, 1920, page(1080, 1920, `<div class="glow"></div><div class="c" style="gap:70px">${img(COMPACT_DARK, "width:640px")}
  <div class="d" style="font-size:80px;font-weight:700;line-height:1.4">${SLOGAN.replace("وأنت مرتاح", '<span class="gold">وأنت مرتاح</span>')}</div></div>`), "أول ثانيتين في الريلز والتيك توك");
add("video", "video-outro-1080x1920.png", "نهاية الفيديو", 1080, 1920, page(1080, 1920, `<div class="glow"></div><div class="c" style="gap:48px">${img(MARK_DARK, "width:300px")}
  <div class="d" style="font-size:78px;font-weight:700;line-height:1.35">جرّب «جاي»<br><span class="gold">مجاناً ١٤ يوم</span></div>
  <div style="font-size:46px;direction:ltr;background:${C.gold};color:#2A1B00;padding:18px 44px;border-radius:999px;font-weight:600">${SITE}</div></div>`), "آخر ٣ ثواني: الدعوة والرابط");
add("video", "video-cover-1080x1920.png", "غلاف ريلز وتيك توك (اكتب العنوان)", 1080, 1920, page(1080, 1920, `<div class="glow"></div>
  <div style="position:absolute;top:150px;inset-inline:0;display:flex;justify-content:center">${img(COMPACT_DARK, "height:110px")}</div>
  <div style="position:absolute;top:560px;bottom:560px;inset-inline:90px;border:4px dashed rgba(201,166,107,.55);border-radius:40px;display:grid;place-items:center;color:rgba(243,237,226,.45);font-size:44px">العنوان هنا (منطقة آمنة)</div>`), "العنوان داخل الإطار يبقى ظاهر في شبكة الحساب");
add("video", "watermark-600.png", "علامة مائية للفيديو", 600, 600, page(600, 600, `<div class="c">${img(MARK_DARK, "width:600px;opacity:.85")}</div>`, "transparent"), "PNG شفاف، حطه في زاوية الفيديو");

// 5) Launch row: one wide picture cut in three; the grid shows the newest post first, so post the right tile first.
const ROW = [["دورك", "١"], ["جاي..", "٢"], ["وأنت مرتاح", "٣"]];
const launchHtml = page(3240, 1350, `<div class="glow"></div>
  <svg style="position:absolute;inset:0" width="3240" height="1350"><path d="M3240 1010 C2600 1180 2200 820 1620 980 S 600 1180 0 960" fill="none" stroke="${C.gold}" stroke-width="5" stroke-dasharray="4 26" stroke-linecap="round" opacity=".7"/></svg>
  <div style="position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,1080px)">${ROW.map(([w], i) => `<div class="c" style="position:relative;gap:40px">
    ${i === 0 ? img(MARK_DARK, "width:300px") : i === 2 ? `<div style="font-size:44px;direction:ltr;color:#CFDCD6">${SITE}</div>` : ""}
    <div class="d" style="font-size:${i === 2 ? 150 : 190}px;font-weight:700;${i === 1 ? `color:${C.gold}` : ""}">${w}</div></div>`).join("")}</div>`);

// 6) Email banner under the signature.
add("email", "email-banner-1200x300.png", "بانر توقيع الإيميل", 1200, 300, page(1200, 300, `<div class="glow"></div><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between;padding:0 70px">
  ${img(LOGO_DARK, "height:150px")}<div style="text-align:left"><div class="d" style="font-size:38px;font-weight:700">جرّب مجاناً ١٤ يوم</div><div style="font-size:26px;direction:ltr;color:${C.gold};margin-top:6px">${SITE}</div></div></div>`), "يعرض بعرض ٦٠٠ بكسل في الإيميل");

// Ready texts: names, bios within each platform's limit, and the email signature.
const BIOS = [
  ["انستقرام", 150, "جاي | طابور رقمي لمحلك\nدورك جاي.. وأنت مرتاح\nللمقاهي والمطاعم والحلاقين والصالونات والروضات\nجرّب مجاناً ١٤ يوم 👇"],
  ["تيك توك", 80, "دورك جاي.. وأنت مرتاح\nطابور رقمي لمحلك. جرّب مجاناً 👇"],
  ["إكس", 160, "«جاي» يخلّي زبونك ينتظر في سيارته مو عند الباب. طابور رقمي للمقاهي والمطاعم والحلاقين والصالونات والروضات. جرّب مجاناً ١٤ يوم."],
  ["سناب شات", 150, "دورك جاي.. وأنت مرتاح\nطابور رقمي للمقاهي والمطاعم والحلاقين والصالونات والروضات والأكاديميات."],
  ["قوقل (الملف التجاري)", 750, "«جاي» نظام طابور رقمي سعودي للمحلات. الزبون يمسح الباركود وياخذ رقمه من جواله، ويجيه تنبيه قبل دوره، فينتظر في سيارته أو يكمّل مشواره بدل الوقوف عند الباب. مصمم لستة أنشطة: المقهى، المطعم، الروضة، الأكاديمية الرياضية، الحلاق، والصالون النسائي. شاشة الموظف بخمس لغات، ولوحة لصاحب المحل فيها الزحمة والتقييمات وملخص المساء. جرّب مجاناً ١٤ يوم."],
];
const len = (s) => [...s].length;
for (const [n, max, t] of BIOS) if (len(t) > max) throw new Error(`bio too long: ${n} ${len(t)}/${max}`);
const NAME = "جاي | Jay";
const HANDLES = "jayappsa";
const SIGNATURE = `<table cellpadding="0" cellspacing="0" style="font-family:Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#10292A">
  <tr><td style="padding-bottom:8px"><b style="font-size:16px">[اسمك]</b><br><span style="font-size:13px;color:#5C6B67">[وظيفتك] · «جاي»</span></td></tr>
  <tr><td style="font-size:13px;padding-bottom:10px"><a href="https://${SITE}" style="color:#0E3B3A;text-decoration:none">${SITE}</a> · <span dir="ltr">[رقم الجوال]</span></td></tr>
  <tr><td><a href="https://${SITE}/start"><img src="https://${SITE}/brand/accounts/email-banner-1200x300.png" width="600" height="150" alt="جاي · جرّب مجاناً ١٤ يوم" style="display:block;border:0;border-radius:10px"></a></td></tr>
</table>`;

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage();
  const shot = async (html, w, h, file, transparent = false) => {
    await p.setViewportSize({ width: w, height: h });
    const tmp = path.join(OUT, ".render.html"); fs.writeFileSync(tmp, html);
    await p.goto("file://" + tmp); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(120);
    await p.screenshot({ path: path.join(OUT, file), omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
  };
  for (const it of items) await shot(it.html, it.w, it.h, it.file, it.file.startsWith("watermark"));
  // launch row: render once, cut into three posts (post 1 = right tile, since Arabic reads right to left and the newest post shows first)
  await shot(launchHtml, 3240, 1350, ".launch.png");
  for (let i = 0; i < 3; i++) {
    await p.setViewportSize({ width: 1080, height: 1350 });
    await p.setContent(`<body style="margin:0;overflow:hidden"><img src="data:image/png;base64,${fs.readFileSync(path.join(OUT, ".launch.png")).toString("base64")}" style="display:block;margin-left:-${(2 - i) * 1080}px"></body>`);
    await p.waitForTimeout(80);
    const file = `launch-${i + 1}-1080x1350.png`;
    await p.screenshot({ path: path.join(OUT, file), clip: { x: 0, y: 0, width: 1080, height: 1350 } });
    items.push({ group: "launch", file, name: `منشور الإطلاق ${["الأول", "الثاني", "الثالث"][i]} · «${ROW[i][0]}»`, w: 1080, h: 1350, note: i === 0 ? "انشره أول" : i === 1 ? "بعده" : "آخر واحد" });
  }
  await b.close();
  fs.rmSync(path.join(OUT, ".render.html")); fs.rmSync(path.join(OUT, ".launch.png"));

  fs.writeFileSync(path.join(OUT, "email-signature.html"), `<!doctype html><meta charset="utf-8"><title>توقيع إيميل جاي</title>
<p style="font-family:Tahoma">انسخ التوقيع اللي تحت (ظلّله كله ثم نسخ)، وفي جيميل: الإعدادات ← عرض كل الإعدادات ← التوقيع ← ألصقه. غيّر اللي بين الأقواس.</p><hr>
${SIGNATURE}\n`);
  const md = [`# تجهيز حسابات «جاي»`, "", `**الاسم الظاهر في كل المنصات:** ${NAME}`, `**اسم المستخدم المقترح:** ${HANDLES} (تأكد إنه متاح، واستخدم نفس الاسم في كل المنصات)`, `**الرابط:** https://${SITE}`, "",
    "## النبذة (Bio) لكل منصة", ...BIOS.flatMap(([n, max, t]) => [`### ${n} (${len(t)} من ${max} حرف)`, "```", t, "```", ""]),
    "## الترتيب المقترح", "1. سوّ إيميل قوقل أولاً، وسجّل فيه كل الحسابات.", "2. ارفع صورة الحساب من مجلد profiles حسب المنصة.", "3. ارفع غلاف إكس، وانسخ النبذة.",
    "4. في انستقرام: انشر منشورات الإطلاق الثلاثة بالترتيب (١ ثم ٢ ثم ٣)، وسوّ الهايلايت بالأغطية.", "5. فعّل التحقق بخطوتين في كل حساب.", ""].join("\n");
  fs.writeFileSync(path.join(OUT, "bios-ar.md"), md);
  const order = ["profiles", "covers", "highlights", "launch", "video", "email"];
  const list = items.sort((a, z) => order.indexOf(a.group) - order.indexOf(z.group)).map(({ group, file, name, w, h, note }) => ({ group, file, name, w, h, note }));
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ name: NAME, handle: HANDLES, site: SITE, bios: BIOS.map(([n, max, t]) => ({ platform: n, max, text: t })), signature: SIGNATURE, items: list }, null, 2) + "\n");
  console.log("accounts:", list.length, "images");
})();
