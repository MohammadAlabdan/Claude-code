// Builds the sector landing pages: site/for/<sector>/index.html (served at /for/<sector>/ on the live site).
// Run: node site/for/build.cjs   (build.sh runs it). Screenshots come from site/for/shots.cjs.
const fs = require("fs");
const path = require("path");

const SIGNUP = "https://jay-live.netlify.app/start?category=";
const DEMO = "https://mohammadalabdan.github.io/Claude-code/s/";
const ABOUT = "../../about/";

const SECTORS = {
  barber: {
    nav: "الحلاقين",
    title: "جاي للحلاقين",
    desc: "طابور رقمي للحلاق الرجالي: الزبون يختار حلاقه ويشوف أسرع دور من بيته، ويجيه تنبيه قبل دوره.",
    kicker: "للحلاق الرجالي",
    h1: "زبونك يحجز دوره عند الحلاق اللي يبيه… وهو في بيته",
    lead: "يمسح ملصق الـQR أو يفتح رابط محلك، يشوف الكراسي وكم الانتظار عند كل حلاق، ياخذ دوره، ويجيه تنبيه قبل دوره بوقت يكفيه يوصل. لا تطبيق ولا تسجيل.",
    pains: ["زبون يدخل يشوف المحل مليان ويطلع", "كنبة انتظار زحمة وزبائن متضايقين", "«كم قدّامي؟» عشرين مرة في الساعة"],
    features: [
      ["armchair", "الكراسي الحين", "كل كرسي فاضي أو مشغول وكم قدّامه. الزبون يختار حلاقه، أو «أي واحد · الأسرع»."],
      ["clock-hour-4", "رقم واحد واضح للانتظار", "«أسرع دور تقريباً بعد ٢٠ دقيقة». يُحسب من وقت كل خدمة وعدد الكراسي، مو من عدد الناس بس."],
      ["map-pin", "«كم تبعد؟» و«وصلت»", "الزبون يقول كم يبعد عن المحل، ونبّهه في الوقت اللي يوصله قبل دوره. ولما يوصل يضغط «وصلت»."],
      ["language", "شاشة الحلاق بخمس لغات", "عربي وإنجليزي وأوردو وبنغالي وفلبيني. «نادِ التالي» بضغطة، و«تم» و«لم يحضر»."],
      ["brand-whatsapp", "تنبيه «وصل دورك» على الواتساب", "عبر واتساب الرسمي من Meta، وتنبيه المتصفح بدون أي إعداد."],
    ],
    shots: [["barber-shop.png", "صفحة المحل: الزحمة الحين وأسرع دور"], ["barber-chairs.png", "الكراسي: كل حلاق وكم قدّامه"], ["barber-ticket.png", "تذكرة الزبون: رقمه وكم تبعد"], ["barber-staff.png", "شاشة الحلاق: نادِ التالي"]],
    faq: [
      ["هل الزبون يحتاج يحمّل تطبيق؟", "لا. يمسح الـQR اللي على باب المحل أو يفتح رابطك من الواتساب أو قوقل ماب، وياخذ دوره من المتصفح."],
      ["أقدر أخلي الزبون يختار حلاق معيّن؟", "إيه، في كل الباقات. يشوف كل كرسي وكم قدّامه، أو يختار «أي واحد · الأسرع». وتقدر تحدد لكل حلاق الخدمات اللي يسويها."],
      ["الحلاقين عندي ما يتكلمون عربي، تمشي معهم؟", "شاشة الحلاق تشتغل بخمس لغات، وكل جهاز تختار لغته. أزرارها كبيرة وواضحة: نادِ التالي، تم، لم يحضر."],
      ["وش يصير لو الزبون تأخر؟", "يضغط «تأخرت شوي» ويرجع خطوات بدل ما يضيع دوره، والحلاق يكمل مع اللي بعده."],
      ["والزبون اللي يجي بدون دور؟", "الحلاق يضيفه من شاشته بضغطة ويطلع له رقم، ويدخل نفس الطابور مع اللي حجزوا من بيوتهم."],
      ["كم السعر؟", "من ١٩٩ ريال شهرياً للفرع، وأسبوعين تجربة مجانية بدون بطاقة."],
    ],
  },
  salon: {
    nav: "المشاغل النسائية",
    title: "جاي للمشاغل والصالونات النسائية",
    desc: "طابور رقمي للمشغل النسائي: العميلة تختار المختصة وتشوف أسرع دور من بيتها، وتجي على وقتها.",
    kicker: "للمشاغل والصالونات النسائية",
    h1: "عميلتك تاخذ دورها عند المختصة اللي تبيها… وتجي على وقتها",
    lead: "بدل الانتظار الطويل في الصالة: العميلة تفتح رابط المشغل، تشوف المختصات وكم الانتظار عند كل وحدة، تاخذ دورها، ويجيها تنبيه قبل دورها بوقت يكفيها توصل.",
    pains: ["صالة انتظار مزحومة وعميلات ينتظرن ساعة", "خدمات بمدد مختلفة (قص، صبغة، سشوار) ووقت انتظار ما أحد يعرفه", "اتصالات «عندكم زحمة؟» طول اليوم"],
    features: [
      ["sparkles", "المختصات الحين", "كل مختصة فاضية أو مشغولة وكم قدّامها. العميلة تختار مختصتها، أو «أي واحدة · الأسرع»."],
      ["hourglass", "انتظار محسوب حسب الخدمة", "الصبغة غير السشوار. الوقت يُحسب من مدة كل خدمة عند كل مختصة، ويظهر رقم واحد: «أسرع دور تقريباً بعد كذا دقيقة»."],
      ["list-check", "خدمات كل مختصة", "تحددين لكل مختصة الخدمات اللي تسويها، فما تاخذ العميلة دور عند وحدة ما تسوي خدمتها."],
      ["map-pin", "«كم تبعدين؟» و«وصلت»", "العميلة تقول كم تبعد، ونبّهها في الوقت اللي يوصلها قبل دورها بخمس دقائق."],
      ["language", "شاشة المختصة بخمس لغات", "عربي وإنجليزي وفلبيني وأوردو وبنغالي، بأزرار كبيرة: نادِ التالي، تم، لم تحضر."],
    ],
    shots: [["salon-shop.png", "صفحة المشغل: الزحمة الحين وأسرع دور"], ["salon-chairs.png", "المختصات: كل وحدة وكم قدّامها"], ["salon-ticket.png", "تذكرة العميلة: رقمها وكم تبعد"], ["salon-staff.png", "شاشة المختصة: نادِ التالي"]],
    faq: [
      ["هل هو نظام مواعيد؟", "لا، هو دور حي مو موعد ثابت. العميلة تاخذ دورها من بيتها وتشوف كم باقي، وتجي على وقتها، فما يضيع وقت المختصة بمواعيد فاضية."],
      ["هل العميلة تحتاج تطبيق؟", "لا. تمسح الـQR أو تفتح رابط المشغل من الواتساب أو الإنستقرام، وكل شي من المتصفح."],
      ["أقدر أحدد خدمات كل مختصة؟", "إيه. لكل مختصة خدماتها، والانتظار يُحسب من مدة كل خدمة عندها."],
      ["المختصات عندي من جنسيات مختلفة؟", "شاشة الموظفة بخمس لغات، وكل جهاز تختار لغته."],
      ["أقدر أبيع خدمات إضافية وهي تنتظر؟", "في باقة النمو: «أبيها» تخلي العميلة تضيف خدمة وهي تنتظر، وتوصل للمختصة قبل دورها."],
      ["كم السعر؟", "من ١٩٩ ريال شهرياً للفرع، وأسبوعين تجربة مجانية بدون بطاقة."],
    ],
  },
};

SECTORS.cafe = { nav: "المقاهي", custom: true };
SECTORS.nursery = { nav: "الحضانات وأكاديميات الأطفال", custom: true };   // hand-made page (site/for/nursery/index.html)

SECTORS.carwash = {
  nav: "مغاسل السيارات",
  demo: "lamaa2026",
  title: "جاي لمغاسل السيارات",
  desc: "العميل يسلّم سيارته ويروح، ويتابع مراحلها من جواله لين «جاهزة للاستلام». بدون تطبيق وبدون اتصالات «خلصت؟».",
  kicker: "لمغاسل السيارات",
  h1: "العميل يسلّم سيارته ويروح… ونقول له متى ترجع جاهزة",
  lead: "بدل ما يوقف عند الباب أو يتصل «خلصت السيارة؟»: موظف الاستقبال يسجّل السيارة بضغطة، والعميل يمسح الرمز ويتابع مراحلها من جواله: استلمنا، قيد العمل، جاهزة للاستلام. ولما تجهز يرن جواله.",
  pains: ["عملاء واقفين عند الباب ينتظرون سياراتهم", "اتصالات «خلصت السيارة؟» طول اليوم", "سيارة جاهزة من ساعة وصاحبها ما يدري"],
  features: [
    ["car", "استلام بضغطة", "الموظف يكتب اللوحة أو وصف السيارة، ويطلع رمز يمسحه العميل بكاميرا جواله. ثواني."],
    ["list-check", "مراحل واضحة", "استلمنا، قيد العمل، جاهزة للاستلام، تم الاستلام. العميل يشوف وين وصلت سيارته بدون ما يسأل."],
    ["bell-ringing", "«جاهزة للاستلام» على جواله", "أول ما يضغط الموظف «جاهزة» يرن جوال العميل، حتى لو الصفحة مقفلة. والواتساب الرسمي لمن يبيه."],
    ["language", "شاشة الاستقبال بخمس لغات", "عربي وإنجليزي وأوردو وبنغالي وفلبيني، بأزرار كبيرة لكل مرحلة."],
    ["gauge", "حالة الزحمة قبل ما يجي", "تحدد من شاشة الاستقبال «فاضي» أو «زحمة» بضغطة، ويشوفها العميل في صفحة المغسلة قبل ما يطلع من بيته."],
  ],
  shots: [["carwash-qr.png", "الاستقبال: سجّل السيارة وخلّ العميل يمسح الرمز"], ["carwash-ticket.png", "جوال العميل: وين وصلت سيارته"], ["carwash-ready.png", "«جاهزة للاستلام»: يرن جواله"], ["carwash-staff.png", "شاشة الاستقبال: كل السيارات ومراحلها"]],
  faq: [
    ["هل العميل يحتاج يحمّل تطبيق؟", "لا. يمسح الرمز اللي يطلع على شاشة الموظف، ويتابع سيارته من المتصفح."],
    ["وش يكتب الموظف عند الاستلام؟", "اللوحة أو وصف بسيط مثل «كامري بيضاء ١٢٣٤»، ويختار نوع الغسيل. ثواني ويطلع الرمز."],
    ["وإذا العميل ما مسح الرمز؟", "السيارة تبقى في قائمة الاستقبال بمرحلتها، وتسلّمها له مثل العادة. ما يتعطل شي."],
    ["العمال عندي ما يتكلمون عربي؟", "شاشة الاستقبال بخمس لغات، منها الأوردو والبنغالي، وكل جهاز تختار لغته."],
    ["أقدر أبيع تلميع أو معطّر وهو ينتظر؟", "في باقة النمو: «أبيها» تخلي العميل يضيف خدمة من جواله، وتظهر للموظف جنب سيارته."],
    ["كم السعر؟", "من ١٩٩ ريال شهرياً للفرع، وأسبوعين تجربة مجانية بدون بطاقة."],
  ],
};

const PLANS = [
  ["الأساسية", "199", "صفحة المحل الحيّة، لوحة الكراسي، «كم تبعد؟»، شاشة الموظف بخمس لغات، تنبيه الواتساب", false],
  ["النمو", "399", "كل ما في الأساسية + «أبيها» لإضافة خدمات، العروض حسب الوقت، التحدّيات ونقاط الولاء", true],
  ["المتكاملة", "699", "كل ما في النمو + مساعد يجاوب أسئلة الزبائن، تقرير الذروة، صفحة محلك الكاملة", false],
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function page(key, s) {
  const signup = SIGNUP + key;
  const others = Object.entries(SECTORS).filter(([k]) => k !== key && k !== "cafe").map(([k, o]) => `<a href="../${k}/">${esc(o.nav)}</a>`).concat(key === "cafe" ? [] : [`<a href="../cafe/">المقاهي</a>`]).join(" · ");
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(s.title)}</title>
<meta name="description" content="${esc(s.desc)}">
<meta property="og:title" content="${esc(s.title)}">
<meta property="og:description" content="${esc(s.desc)}">
<meta property="og:image" content="../img/${key}-shop.png">
<meta name="theme-color" content="#0A1918">
<link rel="icon" href="../../assets/logo.svg" type="image/svg+xml">
<script>(function(){var t=null;try{t=localStorage.getItem("dawri.site.theme")}catch(e){}document.documentElement.setAttribute("data-theme",t||"dark")})();</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css">
<style>
:root{--teal:#0E3B3A;--gold:#C9A66B;--cream:#F3EDE2;--bg:#F3EDE2;--card:#FBF8F2;--ink:#0E2524;--muted:#4F6261;--line:#DDD3C3;--accent:#0E3B3A;--on-accent:#F3EDE2;--soft:#E8DFD0}
:root[data-theme="dark"]{--bg:#0A1918;--card:#112423;--ink:#F3EDE2;--muted:#A9B8B5;--line:#21403E;--accent:#C9A66B;--on-accent:#0A1918;--soft:#16302E}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#0A1918;--card:#112423;--ink:#F3EDE2;--muted:#A9B8B5;--line:#21403E;--accent:#C9A66B;--on-accent:#0A1918;--soft:#16302E}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 17px/1.75 "IBM Plex Sans Arabic",system-ui,sans-serif}
h1,h2,h3{font-family:"Readex Pro","IBM Plex Sans Arabic",sans-serif;line-height:1.3;margin:0}
a{color:inherit}
.wrap{max-width:1080px;margin:0 auto;padding:0 16px}
header.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;font:700 1.25rem "Readex Pro",sans-serif}
.logo img{width:34px;height:34px}
.top nav{display:flex;align-items:center;gap:8px;font-size:.92rem}
.top nav a{text-decoration:none;color:var(--muted)}
@media (max-width:640px){.top nav .links{display:none}}
.icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center;cursor:pointer;font-size:1.15rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 22px;border-radius:14px;font:600 1.02rem "Readex Pro",sans-serif;text-decoration:none;border:1px solid var(--line);background:var(--card);color:var(--ink)}
.btn-main{background:var(--accent);color:var(--on-accent);border-color:transparent}
.hero{display:grid;gap:28px;padding:28px 0 40px;align-items:center}
.kicker{display:inline-block;padding:4px 12px;border-radius:999px;background:var(--soft);color:var(--accent);font:600 .9rem "Readex Pro",sans-serif}
.hero h1{font-size:clamp(1.8rem,5.4vw,2.9rem);margin:14px 0 12px}
.hero p.lead{color:var(--muted);font-size:1.08rem;margin:0 0 22px}
.ctas{display:flex;flex-wrap:wrap;gap:10px}
.note{font-size:.88rem;color:var(--muted);margin-top:10px}
.phone{justify-self:center;width:min(300px,78vw);border-radius:34px;border:8px solid #061110;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.35);background:#061110}
.phone img{display:block;width:100%}
section{padding:44px 0}
section h2{font-size:clamp(1.45rem,4vw,2rem);margin-bottom:8px}
section .sub{color:var(--muted);margin:0 0 22px}
.pains{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.pains li{display:flex;gap:10px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.pains i{color:#C0574B;font-size:1.2rem;margin-top:4px}
.feats{display:grid;gap:14px}
.feat{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px}
.feat i{font-size:1.6rem;color:var(--accent)}
.feat h3{font-size:1.12rem;margin:8px 0 4px}
.feat p{margin:0;color:var(--muted)}
.shots{display:grid;grid-auto-flow:column;grid-auto-columns:min(230px,62vw);gap:14px;overflow-x:auto;padding-bottom:10px;scroll-snap-type:x mandatory}
.shots{align-items:start}.shots figure{margin:0;scroll-snap-align:start}
.shots img{width:100%;border-radius:18px;border:1px solid var(--line);display:block}
.shots figcaption{font-size:.9rem;color:var(--muted);margin-top:8px}
.plans{display:grid;gap:14px}
.plan{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;display:grid;gap:8px}
.plan.feat-plan{border:2px solid var(--accent)}
.plan .price b{font:700 2rem "Readex Pro",sans-serif}
.plan .price span{color:var(--muted);margin-inline-start:6px}
.plan p{margin:0;color:var(--muted)}
.faq details{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:10px}
.faq summary{cursor:pointer;font:600 1.02rem "Readex Pro",sans-serif}
.faq p{margin:8px 0 0;color:var(--muted)}
.final{background:var(--teal);color:var(--cream);border-radius:24px;padding:30px 20px;text-align:center}
.final p{color:#CFDAD7}
.final .btn-main{background:var(--gold);color:#0A1918}
footer{padding:28px 0 40px;color:var(--muted);font-size:.9rem;text-align:center}
@media (min-width:820px){
  .hero{grid-template-columns:1.2fr .8fr;padding:48px 0 56px}
  .feats{grid-template-columns:repeat(3,1fr)}
  .plans{grid-template-columns:repeat(3,1fr)}
  .pains{grid-template-columns:repeat(3,1fr)}
}
</style>
</head>
<body>
<div class="wrap">
  <header class="top">
    <a class="logo" href="${ABOUT}"><img src="../../assets/logo.svg" alt="">جاي</a>
    <nav><span class="links">${others}</span><button class="icon-btn" id="theme" type="button" aria-label="تبديل الوضع الداكن والفاتح"><i class="ti ti-moon"></i></button></nav>
  </header>

  <div class="hero">
    <div>
      <span class="kicker">${esc(s.kicker)}</span>
      <h1>${esc(s.h1)}</h1>
      <p class="lead">${esc(s.lead)}</p>
      <div class="ctas">
        <a class="btn btn-main" href="${signup}" data-signup>ابدأ مجاناً</a>
        <a class="btn" href="${DEMO}${s.demo || "aseel2026"}" target="_blank" rel="noopener">شوف محل مثال <small>(للعرض)</small></a>
      </div>
      <p class="note">أسبوعين مجاناً · بدون بطاقة · جاهز خلال ١٠ دقائق</p>
    </div>
    <div class="phone"><img src="../img/${key}-shop.png" alt="${esc(s.shots[0][1])}" width="390" height="844"></div>
  </div>
</div>

<section><div class="wrap">
  <h2>تعرف هالمواقف؟</h2>
  <ul class="pains">${s.pains.map((p) => `<li><i class="ti ti-alert-circle"></i><span>${esc(p)}</span></li>`).join("")}</ul>
</div></section>

<section><div class="wrap">
  <h2>وش يسوي «جاي» لك</h2>
  <p class="sub">مصمم ل${esc(s.nav)}، مو نظام عام.</p>
  <div class="feats">${s.features.map(([ic, t, d]) => `<article class="feat"><i class="ti ti-${ic}"></i><h3>${esc(t)}</h3><p>${esc(d)}</p></article>`).join("")}</div>
</div></section>

<section><div class="wrap">
  <h2>كيف يبان عند الزبون والموظف</h2>
  <p class="sub">لقطات من النسخة التجريبية.</p>
  <div class="shots">${s.shots.map(([f, c]) => `<figure><img src="../img/${f}" alt="${esc(c)}" loading="lazy"><figcaption>${esc(c)}</figcaption></figure>`).join("")}</div>
</div></section>

<section><div class="wrap">
  <h2>الباقات</h2>
  <p class="sub">اشتراك شهري لكل فرع، وكل باقة فيها اللي قبلها.</p>
  <div class="plans">${PLANS.map(([n, p, d, f]) => `<article class="plan${f ? " feat-plan" : ""}"><h3>${n}</h3><div class="price"><b>${p}</b><span>ريال / شهرياً</span></div><p>${esc(d)}</p></article>`).join("")}</div>
  <p class="note"><a href="${ABOUT}#pricing">تفاصيل كل باقة ←</a></p>
</div></section>

<section class="faq"><div class="wrap">
  <h2>أسئلة ${esc(s.nav)}</h2>
  ${s.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n  ")}
</div></section>

<section><div class="wrap">
  <div class="final">
    <h2>جرّب «جاي» في محلك أسبوعين مجاناً</h2>
    <p>سجّل، اختر خدماتك، واطبع ملصق الـQR. خلال ١٠ دقائق يبدأ زبائنك ياخذون دورهم من بيوتهم.</p>
    <a class="btn btn-main" href="${signup}" data-signup>ابدأ مجاناً</a>
  </div>
</div></section>

<footer class="wrap"><a href="${ABOUT}">عن «جاي»</a> · <a href="../../privacy">الخصوصية والشروط</a> · ${others}</footer>

<script>
(function(){
  var root=document.documentElement,b=document.getElementById("theme");
  function paint(){b.innerHTML=root.getAttribute("data-theme")==="dark"?'<i class="ti ti-sun"></i>':'<i class="ti ti-moon"></i>';}
  paint();
  b.addEventListener("click",function(){var t=root.getAttribute("data-theme")==="dark"?"light":"dark";root.setAttribute("data-theme",t);try{localStorage.setItem("dawri.site.theme",t)}catch(e){}paint();});
})();
</script>
</body>
</html>
`;
}

for (const [key, s] of Object.entries(SECTORS)) {
  if (s.custom) continue;   // hand-made page (site/for/cafe/index.html)
  const dir = path.join(__dirname, key);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page(key, s));
}
console.log("sector pages:", Object.keys(SECTORS).map((k) => `/for/${k}/`).join(" "));
