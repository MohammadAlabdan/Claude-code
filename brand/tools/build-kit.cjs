// Builds the Jay brand kit in brand/: PNG renders of every logo, the colour files, the guide page (index.html),
// the guide as PDF, and one ZIP with everything. Run: node brand/tools/build-kit.cjs
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const B = path.resolve(__dirname, "..");
const R = path.resolve(B, "..");
const rel = (...p) => path.join(B, ...p);

const COLORS = [
  { key: "teal", name: "أخضر جاي", hex: "#0E3B3A", use: "اللون الأساسي: الخلفيات الداكنة، والأزرار، والنصوص المهمة" },
  { key: "gold", name: "ذهبي", hex: "#C9A66B", use: "اللمسات: الكلمات المميزة، والأرقام، والإطارات" },
  { key: "cream", name: "كريمي", hex: "#F3EDE2", use: "الخلفيات الفاتحة، والنص فوق الأخضر" },
  { key: "paper", name: "ورقي", hex: "#F7F3EC", use: "خلفية الصفحات والمنشورات الفاتحة" },
  { key: "gold-dark", name: "ذهبي غامق", hex: "#8E6A2C", use: "نص ذهبي فوق خلفية فاتحة، لوضوح أعلى" },
  { key: "ink", name: "حبر", hex: "#10292A", use: "النصوص الطويلة على الخلفيات الفاتحة" },
];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const cmyk = (hex) => { const [r, g, b] = rgb(hex).map((x) => x / 255); const k = 1 - Math.max(r, g, b);
  if (k === 1) return [0, 0, 0, 100]; return [r, g, b].map((x) => Math.round(100 * (1 - x - k) / (1 - k))).concat(Math.round(100 * k)); };

const LOGOS = [
  { file: "jay-logo-horizontal", name: "الشعار الكامل", use: "رأس الموقع، والملصقات، والعروض، والفواتير", dark: false, w: 2400 },
  { file: "jay-logo-horizontal-on-dark", name: "الشعار الكامل · للخلفيات الداكنة", use: "فوق الأخضر أو أي خلفية داكنة", dark: true, w: 2400 },
  { file: "jay-logo-compact", name: "الشعار المختصر", use: "الأماكن الصغيرة: رأس التطبيق، والتوقيع", dark: false, w: 2000 },
  { file: "jay-logo-compact-on-dark", name: "الشعار المختصر · للخلفيات الداكنة", use: "", dark: true, w: 2000 },
  { file: "jay-mark", name: "الرمز (التذكرة)", use: "أيقونة التطبيق، وصورة الحساب، والختم", dark: false, w: 1024 },
  { file: "jay-mark-on-dark", name: "الرمز · للخلفيات الداكنة", use: "", dark: true, w: 1024 },
  { file: "jay-logo", name: "الشعار الأصلي (مربع)", use: "الملف الأصلي المعتمد", dark: false, w: 2000 },
];
const PROFILES = [["png/profile-teal.png", "صورة الحساب · أخضر"], ["png/profile-cream.png", "صورة الحساب · كريمي"]];
const SOCIAL = fs.readdirSync(rel("social")).filter((f) => f.endsWith(".png")).sort();
// ready campaigns (rendered from the studio by tools/campaign-posts.cjs), each with its captions and index.json
// Every campaign folder in brand/social that has an index.json shows up by itself, in the order the studio lists them.
const CAMPAIGN_DIRS = fs.readdirSync(rel("social"), { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(rel("social", e.name, "index.json")))
  .map((e) => e.name).sort((a, b) => (JSON.parse(fs.readFileSync(rel("social", a, "index.json"), "utf8")).order ?? 99) - (JSON.parse(fs.readFileSync(rel("social", b, "index.json"), "utf8")).order ?? 99));
const CAMPAIGN_INFO = { cafe: { link: "jay-live.netlify.app/for/cafe", who: "أصحاب المقاهي" }, barber: { link: "jay-live.netlify.app/for/barber", who: "أصحاب صوالين الحلاقة" }, salon: { link: "jay-live.netlify.app/for/salon", who: "صاحبات المشاغل والصالونات النسائية" } };
const SOCIAL_AR = { "instagram-post-1080x1350": "منشور انستقرام", "instagram-post-stat-1080x1350": "منشور انستقرام · رقم", "instagram-square-1080x1080": "منشور مربع",
  "story-reels-tiktok-1080x1920": "ستوري · ريلز · تيك توك", "story-quote-1080x1920": "ستوري · رأي عميل", "x-post-1600x900": "منشور إكس", "x-header-1500x500": "غلاف إكس",
  "profile-teal-1080": "صورة الحساب · أخضر", "profile-cream-1080": "صورة الحساب · كريمي" };
const socialName = (f) => { const k = f.replace(/\.png$/, ""); if (SOCIAL_AR[k]) return SOCIAL_AR[k];
  const m = k.match(/^blank-(.+)-(teal|cream)$/); const fmt = { "ig-post": "منشور انستقرام", square: "مربع", story: "ستوري وتيك توك", "x-post": "منشور إكس" };
  return m ? `خلفية فاضية · ${fmt[m[1]] ?? m[1]} · ${m[2] === "teal" ? "أخضر" : "كريمي"}` : k; };
const IG = [["jay-feel", "قبل جاي ومع جاي"], ["jay-sectors", "جاي لكل نشاط"], ["jay-day", "يومك مع جاي"], ["jay-money", "الخسارة اللي ما تنحسب"],
  ["jay-customer", "طريقة الزبون"], ["jay-staff", "طريقة الموظف"], ["jay-owner", "طريقة صاحب المحل"], ["jay-kids", "استلام آمن للحضانات"]];
const SCREENS = [["customer-shop", "الزبون: صفحة المحل"], ["customer-ticket", "الزبون: التذكرة"], ["staff", "الموظف: نادِ التالي"],
  ["owner-home", "صاحب المحل: الرئيسية"], ["owner-pulse", "صاحب المحل: نبضي"], ["admin-overview", "مدير المنصة: نظرة عامة"], ["admin-follow", "مدير المنصة: المتابعة"]];
const FONTS = [["Readex Pro", "ReadexPro", "العناوين والشعار", ["Regular", "Medium", "SemiBold", "Bold"]], ["IBM Plex Sans Arabic", "IBMPlexSansArabic", "النصوص الطويلة", ["Regular", "Medium", "SemiBold", "Bold"]]];

// Social-account kit (built by tools/account-kit.cjs into brand/accounts/)
const ACC = fs.existsSync(rel("accounts/index.json")) ? JSON.parse(fs.readFileSync(rel("accounts/index.json"), "utf8")) : null;
const ACC_GROUPS = [["profiles", "صور الحساب حسب المنصة", "التذكرة في الوسط، فما تنقص لما المنصة تقصّها دائرة. كل ملف بالمقاس اللي توصي فيه المنصة."],
  ["covers", "الأغلفة", "الكلام في منتصف الغلاف، بعيد عن الزاوية اللي تغطيها صورة الحساب."],
  ["highlights", "أغطية الهايلايت في انستقرام", "ارفع الغطاء من «تعديل الهايلايت»، واكتب الاسم تحت الأيقونة في انستقرام نفسه."],
  ["launch", "منشورات الإطلاق (٣ تكمّل بعض)", "صورة عريضة مقسومة على ٣ منشورات. انشرها بالترتيب ١ ثم ٢ ثم ٣، فتظهر في الحساب: «دورك جاي.. وأنت مرتاح»."],
  ["video", "الريلز والتيك توك والستوري", "بداية ونهاية جاهزة لأي فيديو، وغلاف بمكان للعنوان، وعلامة مائية شفافة."],
  ["email", "الإيميل", "بانر يظهر تحت توقيعك في جيميل."]];

function colorFiles() {
  fs.mkdirSync(rel("colors"), { recursive: true });
  fs.writeFileSync(rel("colors/jay-colors.css"), ":root {\n" + COLORS.map((c) => `  --jay-${c.key}: ${c.hex}; /* ${c.name} */`).join("\n") + "\n}\n");
  fs.writeFileSync(rel("colors/jay-colors.json"), JSON.stringify(Object.fromEntries(COLORS.map((c) => [c.key, { name: c.name, hex: c.hex, rgb: rgb(c.hex), cmyk: cmyk(c.hex) }])), null, 2) + "\n");
  fs.writeFileSync(rel("colors/jay-colors.txt"), "ألوان هوية «جاي»\n\n" + COLORS.map((c) => `${c.name}\n  HEX  ${c.hex}\n  RGB  ${rgb(c.hex).join(", ")}\n  CMYK ${cmyk(c.hex).join(", ")} (تقريبي للمطبعة)\n  ${c.use}`).join("\n\n") + "\n");
}

function guideHtml() {
  const dl = (href, label = "تحميل") => `<a class="dl" href="${href}" download>${label}</a>`;
  const logoCards = LOGOS.map((l) => `<figure class="card${l.dark ? " dark" : ""}"><div class="pv"><img src="${l.file}.svg" alt="${l.name}"></div>
    <figcaption><b>${l.name}</b>${l.use ? `<span>${l.use}</span>` : ""}<div class="row">${dl(`${l.file}.svg`, "SVG")}${dl(`png/${l.file}.png`, "PNG")}</div></figcaption></figure>`).join("");
  const colors = COLORS.map((c) => `<div class="sw"><div class="chip" style="background:${c.hex}"></div><b>${c.name}</b><code>${c.hex}</code>
    <small>RGB ${rgb(c.hex).join(", ")} · CMYK ${cmyk(c.hex).join(", ")}</small><span>${c.use}</span></div>`).join("");
  const fonts = FONTS.map(([fam, file, use, ws]) => `<div class="font"><div class="sample" style="font-family:'${fam}'">دورك جاي.. وأنت مرتاح</div>
    <b>${fam}</b><span>${use}</span><div class="row">${ws.map((w) => dl(`fonts/${file}-${w}.ttf`, w)).join("")}</div></div>`).join("");
  const thumbs = (list) => list.map(([src, name]) => `<figure class="th"><img src="${src}" alt="${name}" loading="lazy"><figcaption><span>${name}</span>${dl(src)}</figcaption></figure>`).join("");
  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>هوية جاي · ملفات البراند</title><link rel="icon" href="jay-mark.svg" type="image/svg+xml">
<style>
@font-face{font-family:"Readex Pro";src:url(fonts/ReadexPro-SemiBold.ttf) format("truetype");font-weight:600}
@font-face{font-family:"Readex Pro";src:url(fonts/ReadexPro-Bold.ttf) format("truetype");font-weight:700}
@font-face{font-family:"Readex Pro";src:url(fonts/ReadexPro-Regular.ttf) format("truetype");font-weight:400}
@font-face{font-family:"IBM Plex Sans Arabic";src:url(fonts/IBMPlexSansArabic-Regular.ttf) format("truetype");font-weight:400}
@font-face{font-family:"IBM Plex Sans Arabic";src:url(fonts/IBMPlexSansArabic-SemiBold.ttf) format("truetype");font-weight:600}
:root{--teal:#0E3B3A;--gold:#C9A66B;--cream:#F3EDE2;--paper:#F7F3EC;--ink:#10292A;--muted:#5C6B67;--line:#E2D9C9}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:400 15px/1.7 "IBM Plex Sans Arabic",Tahoma,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-left))}
header{background:radial-gradient(120% 140% at 90% 0%,#18595A,#0E3B3A 55%,#0A2C2B);color:var(--cream);padding:34px 0 40px}
header .wrap{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:24px;align-items:center}
header img{height:92px}header h1{font:700 clamp(28px,5vw,42px)/1.2 "Readex Pro";margin:12px 0 6px}header p{margin:0;color:#CFDCD6;max-width:60ch}
.big{display:inline-flex;gap:10px;align-items:center;background:var(--gold);color:#2A1B00;font:700 17px "Readex Pro";padding:14px 22px;border-radius:16px;text-decoration:none;box-shadow:0 14px 30px -16px rgba(0,0,0,.5)}
.big small{font:600 12px "IBM Plex Sans Arabic";opacity:.8}
nav{display:flex;gap:8px;flex-wrap:wrap;margin:22px 0 0}nav a{color:var(--cream);text-decoration:none;border:1px solid rgba(243,237,226,.25);border-radius:999px;padding:6px 14px;font-size:13px}
section{padding:34px 0 6px}h2{font:700 24px "Readex Pro";margin:0 0 4px}section>.wrap>p{color:var(--muted);margin:0 0 18px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.card{margin:0;background:#fff;border:1px solid var(--line);border-radius:20px;overflow:hidden}
.card .pv{height:170px;display:grid;place-items:center;padding:20px;background:#fff}.card.dark .pv{background:var(--teal)}
.card .pv img{max-height:130px;max-width:100%}
figcaption{padding:12px 14px;display:grid;gap:4px}figcaption b{font:700 15px "Readex Pro"}figcaption span{color:var(--muted);font-size:13px}
.row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.dl{display:inline-block;background:var(--teal);color:var(--cream);text-decoration:none;font:600 12.5px "IBM Plex Sans Arabic";padding:5px 12px;border-radius:9px}
.sw{background:#fff;border:1px solid var(--line);border-radius:18px;padding:12px;display:grid;gap:3px}
.chip{height:86px;border-radius:12px;border:1px solid rgba(0,0,0,.06);margin-bottom:6px}.sw code{font:700 15px ui-monospace,Menlo,monospace;direction:ltr;text-align:right}.sw small{color:var(--muted);direction:ltr;text-align:right}.sw span{font-size:13px}
.font{background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px;display:grid;gap:4px}.sample{font-size:34px;font-weight:700;color:var(--teal);line-height:1.4}.font span{color:var(--muted)}
.th{margin:0;background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}.th img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover;background:var(--cream)}
.th figcaption{display:flex;justify-content:space-between;align-items:center;gap:8px}.th figcaption span{font-size:12.5px;color:var(--ink)}
.rules{display:grid;grid-template-columns:1fr 1fr;gap:14px}.rules div{background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px}
.rules h3{margin:0 0 6px;font:700 16px "Readex Pro"}.rules ul{margin:0;padding-inline-start:20px}.yes h3{color:#1F7A4D}.no h3{color:#B8432F}
.gh{font:700 18px "Readex Pro";margin:26px 0 2px}.gd{color:var(--muted);margin:0 0 12px;font-size:14px}
.acc{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}.acc .th img{max-height:340px}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.facts div{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 14px;display:grid;gap:4px}
.facts span{color:var(--muted);font-size:12.5px}.facts b{font:700 18px "Readex Pro"}.facts small{color:var(--muted);font-size:12px}
.cp{justify-self:start;border:1px solid var(--teal);background:transparent;color:var(--teal);border-radius:9px;padding:4px 12px;font:600 12.5px "IBM Plex Sans Arabic";cursor:pointer}
.bio{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px;display:grid;gap:8px}.bio small{color:var(--muted)}
.bio pre{white-space:pre-wrap;font:400 14px/1.7 "IBM Plex Sans Arabic";margin:0;background:var(--paper);border-radius:10px;padding:10px}
.sig{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px;overflow-x:auto}.sig img{max-width:100%;height:auto}
footer{padding:40px 0;color:var(--muted);font-size:13px;text-align:center}
@media (max-width:700px){header .wrap{grid-template-columns:1fr}.rules{grid-template-columns:1fr}}
@media print{.big,.dl,nav,.cp{display:none!important}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}.card.dark .pv,.chip{-webkit-print-color-adjust:exact;print-color-adjust:exact}section{break-inside:avoid-page}.th img{aspect-ratio:auto;max-height:260px;object-fit:contain}}
</style></head><body>
<header><div class="wrap"><div><img src="jay-logo-horizontal-on-dark.svg" alt="جاي"><h1>هوية «جاي»</h1>
<p>كل ملفات البراند في مكان واحد: الشعار بكل نسخه، والألوان، والخطوط، وصور الحسابات، وقوالب المنشورات، والإنفوجرافيك. اضغط «تحميل» على أي ملف، أو حمّل الحزمة كاملة.</p>
<nav>${ACC ? '<a href="#accounts">تجهيز الحسابات</a>' : ""}<a href="#logo">الشعار</a><a href="#colors">الألوان</a><a href="#fonts">الخطوط</a><a href="#profiles">صور الحساب</a>${CAMPAIGN_DIRS.map((d) => `<a href="#${d}">${JSON.parse(fs.readFileSync(rel("social", d, "index.json"), "utf8")).name.replace(/ \S+$/, "")}</a>`).join("")}<a href="#social">قوالب المنشورات</a><a href="#screens">شاشات التطبيق</a><a href="#ig">الإنفوجرافيك</a><a href="#rules">قواعد الاستخدام</a></nav></div>
<a class="big" href="../guide/" style="background:transparent;color:#F3EDE2;border:1.5px solid #C9A66B;box-shadow:none;margin-inline-end:10px">📘 دليل الاستخدام <small>للزبون والموظف والمالك والمستثمر</small></a>
<a class="big" href="jay-brand-kit.zip" download>⬇ حمّل الحزمة كاملة <small>ZIP</small></a></div></header>
${ACC ? `<section id="accounts"><div class="wrap"><h2>تجهيز الحسابات</h2><p>كل اللي تحتاجه لفتح حسابات انستقرام وتيك توك وسناب شات وإكس وإيميل قوقل: الصور بمقاس كل منصة، والأغلفة، والنبذة الجاهزة للنسخ. حمّل كل شي مرة وحدة، أو كل ملف لحاله.</p>
<div class="row" style="margin-bottom:18px"><a class="dl" style="font-size:15px;padding:10px 18px" href="jay-accounts-kit.zip" download>⬇ حمّل ملفات الحسابات كاملة (ZIP)</a><a class="dl" style="font-size:15px;padding:10px 18px;background:#fff;color:var(--teal);border:1px solid var(--line)" href="accounts/bios-ar.md" download>النبذة والخطوات (ملف نصي)</a></div>
<div class="facts"><div><span>الاسم الظاهر</span><b>${ACC.name}</b><button class="cp" data-copy="${ACC.name}">نسخ</button></div><div><span>اسم المستخدم المقترح</span><b dir="ltr">@${ACC.handle}</b><button class="cp" data-copy="${ACC.handle}">نسخ</button><small>تأكد إنه متاح، ونفسه في كل المنصات</small></div><div><span>الرابط</span><b dir="ltr">${ACC.site}</b><button class="cp" data-copy="https://${ACC.site}">نسخ</button></div></div>
${ACC_GROUPS.map(([g, t, d]) => { const its = ACC.items.filter((x) => x.group === g); return its.length ? `<h3 class="gh">${t}</h3><p class="gd">${d}</p><div class="grid acc">${its.map((x) => `<figure class="th"><img src="accounts/${x.file}" alt="${x.name}" loading="lazy" style="aspect-ratio:${x.w}/${x.h};object-fit:contain;background:#0E3B3A"><figcaption><span><b>${x.name}</b><br><small dir="ltr">${x.w}×${x.h}</small>${x.note ? `<br><small>${x.note}</small>` : ""}</span><a class="dl" href="accounts/${x.file}" download>تحميل</a></figcaption></figure>`).join("")}</div>` : ""; }).join("")}
<h3 class="gh">النبذة (Bio) جاهزة للنسخ</h3><p class="gd">كل نبذة داخل حد الحروف في منصتها.</p><div class="grid bios">${ACC.bios.map((x) => `<div class="bio"><div class="row" style="justify-content:space-between;margin:0"><b>${x.platform}</b><small>${[...x.text].length} من ${x.max} حرف</small></div><pre>${x.text}</pre><button class="cp" data-copy="${x.text.replace(/"/g, "&quot;")}">نسخ النبذة</button></div>`).join("")}</div>
<h3 class="gh">توقيع الإيميل</h3><p class="gd">ظلّل التوقيع وانسخه، وفي جيميل: الإعدادات ← عرض كل الإعدادات ← التوقيع ← ألصقه، وغيّر اللي بين الأقواس. أو <a href="accounts/email-signature.html" download>حمّل ملف التوقيع</a>.</p><div class="sig">${ACC.signature}</div>
</div></section>` : ""}
<section id="logo"><div class="wrap"><h2>الشعار</h2><p>SVG للطباعة والتصميم (يكبر بدون ما يتشوّه)، وPNG بخلفية شفافة وبدقة عالية للاستخدام المباشر. النصوص داخل الشعار محوّلة لأشكال، فيظهر صحيحاً حتى بدون الخط.</p><div class="grid">${logoCards}</div></div></section>
<section id="colors"><div class="wrap"><h2>الألوان</h2><p>استخدم هذه الأكواد بالضبط. ملفات الألوان (CSS وJSON وTXT) داخل مجلد colors.</p><div class="grid">${colors}</div><h3>لون كل نشاط داخل التطبيق</h3><p>الحلاقين وباقي الأنشطة على اللون الأساسي. هذي الألوان للتطبيق فقط (صفحة المحل والتذكرة واللوحة وشاشة الموظف)، والشعار يبقى بألوانه.</p><div class="grid">${[["المشاغل النسائية · موف","#6E3B5E","#E3A9C8"],["الروضات والأكاديميات · ألوان الروضة","#5B4BDB","#FFC23D"],["المقاهي · بني قهوة","#5A3A26","#D9A877"]].map(([n,l,dk]) => `<figure class="sw"><div style="display:flex;height:96px;border-radius:14px;overflow:hidden"><span style="flex:1;background:${l}"></span><span style="flex:1;background:${dk}"></span></div><figcaption><b>${n}</b><br>فاتح ${l} · داكن ${dk}</figcaption></figure>`).join("")}</div></div></section>
<section id="fonts"><div class="wrap"><h2>الخطوط</h2><p>خطان مجانيان برخصة مفتوحة (SIL Open Font License). ثبّتهم على جهازك قبل التصميم في Canva أو فوتوشوب.</p><div class="grid">${fonts}</div></div></section>
<section id="profiles"><div class="wrap"><h2>صور الحساب</h2><p>1080×1080، والتذكرة في الوسط عشان ما تنقص لما تصير دائرية في إكس وانستقرام وتيك توك.</p><div class="grid">${thumbs(PROFILES)}</div></div></section>
${CAMPAIGN_DIRS.map((d) => { const ix = JSON.parse(fs.readFileSync(rel("social", d, "index.json"), "utf8")), info = CAMPAIGN_INFO[d] ?? { link: ix.handle ?? "jay-live.netlify.app", who: "أصحاب المحلات" };
  return `<section id="${d}"><div class="wrap"><h2>${ix.name}</h2><p>${ix.posts.length} منشوراً جاهزاً للنشر، موجّهة ل${info.who}، وكلها تودّي لصفحة ${info.link}. نص كل منشور (الكابشن) والهاشتاقات في <a href="social/${d}/captions-ar.md" download>ملف النصوص</a>، وتقدر تعدّلها في الاستوديو من «حملات جاهزة».</p><div class="grid">${thumbs(ix.posts.map((x, i) => [`social/${d}/${x.file}`, `${i + 1}. ${x.name}`]))}</div></div></section>`; }).join("\n")}
<section id="social"><div class="wrap"><h2>قوالب المنشورات</h2><p>أمثلة جاهزة، وخلفيات فاضية بالهوية تكمل عليها في Canva أو CapCut. وللقوالب القابلة للتعديل: jay-live.netlify.app/studio</p><div class="grid">${thumbs(SOCIAL.map((f) => [`social/${f}`, socialName(f)]))}</div></div></section>
<section id="screens"><div class="wrap"><h2>شاشات التطبيق</h2><p>صور حقيقية من «جاي» بالوضع الداكن، تصلح للعروض والمنشورات. وشرحها بالأرقام في دليل الاستخدام: jay-live.netlify.app/guide</p><div class="grid">${thumbs(SCREENS.map(([f, n]) => [`screens/${f}.png`, n]))}</div></div></section>
<section id="ig"><div class="wrap"><h2>الإنفوجرافيك</h2><p>ثماني لوحات 1080×1350: أربع للإعلان، وأربع تشرح الاستخدام (منها استلام آمن للحضانات).</p><div class="grid">${thumbs(IG.map(([f, n]) => [`infographics/${f}.png`, n]))}</div></div></section>
<section id="rules"><div class="wrap"><h2>قواعد الاستخدام</h2><div class="rules">
<div class="yes"><h3>✓ افعل</h3><ul><li>استخدم الشعار الكامل مع الشعار النصي «دورك جاي.. وأنت مرتاح» في الإعلانات.</li><li>فوق الخلفيات الداكنة استخدم نسخة «للخلفيات الداكنة».</li><li>اترك حول الشعار مسافة فاضية بعرض التذكرة الصغيرة على الأقل.</li><li>الأخضر والكريمي أساس، والذهبي للمسات فقط.</li></ul></div>
<div class="no"><h3>✕ لا تفعل</h3><ul><li>لا تغيّر ألوان الشعار ولا تمدّه أو تضغطه.</li><li>لا تحط الشعار الأخضر فوق خلفية خضراء.</li><li>لا تضيف ظلالاً أو تأثيرات على الشعار.</li><li>لا تكتب «جاي» بخط آخر بدل ملف الشعار.</li></ul></div></div></div></section>
<script>document.addEventListener("click",async(e)=>{const b=e.target.closest(".cp");if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);const t=b.textContent;b.textContent="تم النسخ ✓";setTimeout(()=>b.textContent=t,1500)}catch{prompt("انسخ النص:",b.dataset.copy)}});</script>
<footer>هوية «جاي» · دورك جاي.. وأنت مرتاح</footer>
</body></html>
`;
}

(async () => {
  colorFiles();
  // infographics live with the kit so the page and the ZIP work on their own
  fs.mkdirSync(rel("infographics"), { recursive: true });
  for (const [f] of IG) fs.copyFileSync(path.join(R, "site/infographics", `${f}.png`), rel("infographics", `${f}.png`));
  // real app screens (taken in demo mode for the usage guide at /guide/)
  fs.mkdirSync(rel("screens"), { recursive: true });
  for (const [f] of SCREENS) fs.copyFileSync(path.join(R, "site/guide/shots", `${f}.png`), rel("screens", `${f}.png`));
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const l of LOGOS) {
    const svg = fs.readFileSync(rel(`${l.file}.svg`), "utf8");
    const vb = svg.match(/viewBox="([\d.\s-]+)"/)[1].split(/\s+/).map(Number);
    const h = Math.round(l.w * vb[3] / vb[2]);
    await p.setViewportSize({ width: l.w, height: h });
    await p.setContent(`<body style="margin:0;background:transparent"><img style="display:block;width:${l.w}px;height:${h}px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body>`);
    await p.waitForTimeout(80);
    await p.screenshot({ path: rel("png", `${l.file}.png`), omitBackground: true, clip: { x: 0, y: 0, width: l.w, height: h } });
  }
  fs.writeFileSync(rel("index.html"), guideHtml());
  await p.setViewportSize({ width: 1200, height: 900 });
  await p.goto("file://" + rel("index.html"));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(500);
  await p.pdf({ path: rel("jay-brand-guide.pdf"), format: "A4", printBackground: true, margin: { top: "10mm", bottom: "10mm", left: "8mm", right: "8mm" } });
  await b.close();
  const zip = rel("jay-brand-kit.zip");
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  execFileSync("zip", ["-qr", zip, ".", "-x", "tools/*", "jay-brand-kit.zip", "jay-accounts-kit.zip"], { cwd: B });
  if (ACC) { const az = rel("jay-accounts-kit.zip"); if (fs.existsSync(az)) fs.unlinkSync(az);
    execFileSync("zip", ["-qr", az, "accounts", "-x", "accounts/index.json"], { cwd: B }); console.log("accounts kit:", (fs.statSync(az).size / 1048576).toFixed(1), "MB"); }
  console.log("kit:", (fs.statSync(zip).size / 1048576).toFixed(1), "MB");
})();
