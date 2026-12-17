// Renders the ready campaigns from the post studio (site/studio/index.html) into brand/social/<campaign>/*.png,
// with captions-ar.md (text + hashtags per post) and index.json (names, read by build-kit.cjs).
// Run after build.sh: node brand/tools/campaign-posts.cjs [campaign-id …]   (no id = every campaign)
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs");
const R = path.join(__dirname, "../..");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto("file://" + path.join(R, "site/studio/index.html"));
  await p.waitForFunction(() => window.__studioReady, null, { timeout: 30000 });
  const all = await p.evaluate(() => CAMPAIGNS.map((c, order) => ({ id: c.id, name: c.name, handle: c.handle, order, posts: c.posts.map((x) => ({ id: x.id, name: x.name })) })));
  const want = process.argv.slice(2);
  for (const c of all.filter((x) => !want.length || want.includes(x.id))) {
    const OUT = path.join(R, "brand/social", c.id);
    fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
    const captions = [], index = [];
    for (const [i, post] of c.posts.entries()) {
      await p.click("#post-" + post.id);
      const { data, format, caption } = await p.evaluate(() => { render(true); const x = CAMPAIGNS.flatMap((k) => k.posts).find((k) => k.id === st.preset);
        return { data: document.getElementById("cv").toDataURL("image/png"), format: st.format, caption: x.caption }; });
      const file = `${String(i + 1).padStart(2, "0")}-${post.id}-${format}.png`;
      fs.writeFileSync(path.join(OUT, file), Buffer.from(data.split(",")[1], "base64"));
      captions.push(`## ${file}\n\n${caption}\n`); index.push({ file, name: post.name });
    }
    fs.writeFileSync(path.join(OUT, "captions-ar.md"), `# نصوص منشورات ${c.name}\n\nانسخ النص مع الصورة اللي بنفس الرقم.\n\n` + captions.join("\n"));
    fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ name: c.name, handle: c.handle, order: c.order, posts: index }, null, 1));
    console.log(c.id, "posts:", c.posts.length);
  }
  await b.close();
})();
