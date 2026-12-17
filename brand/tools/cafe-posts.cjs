// Renders the café campaign from the post studio (site/studio/index.html) into brand/social/cafe/*.png.
// Run after build.sh: node brand/tools/cafe-posts.cjs
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs");
const R = path.join(__dirname, "../.."), OUT = path.join(R, "brand/social/cafe");
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto("file://" + path.join(R, "site/studio/index.html"));
  await p.waitForFunction(() => window.__studioReady, null, { timeout: 30000 });
  const ids = await p.evaluate(() => CAMPAIGNS.find((c) => c.id === "cafe").posts.map((x) => x.id));
  const captions = [];
  for (const [i, id] of ids.entries()) {
    await p.click("#post-" + id);
    const { data, name, caption } = await p.evaluate(() => { render(true); const post = CAMPAIGNS[0].posts.find((x) => x.id === st.preset);
      return { data: document.getElementById("cv").toDataURL("image/png"), name: `${st.preset}-${st.format}`, caption: post.caption }; });
    const file = `${String(i + 1).padStart(2, "0")}-${name}.png`;
    fs.writeFileSync(path.join(OUT, file), Buffer.from(data.split(",")[1], "base64"));
    captions.push(`## ${file}\n\n${caption}\n`);
  }
  fs.writeFileSync(path.join(OUT, "captions-ar.md"), "# نصوص منشورات حملة المقاهي\n\nانسخ النص مع الصورة اللي بنفس الرقم.\n\n" + captions.join("\n"));
  console.log("café posts:", ids.length); await b.close();
})();
