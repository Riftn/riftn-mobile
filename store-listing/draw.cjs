// Draws every store picture into out/<language>/ from the app screens in
// screens/<language>/ and the words in words.json.
//   node draw.cjs apple   iPhone + iPad
//   node draw.cjs play    phone + tablet + the wide graphic
//   node draw.cjs all de,fr   everything, only these languages
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const words = JSON.parse(fs.readFileSync(path.join(__dirname, 'words.json'), 'utf8'));
const store = process.argv[2] ?? 'all';
const only = (process.argv[3] ?? '').split(',').filter(Boolean);

const jobs = [];
for (const [lang, t] of Object.entries(words)) {
  if (only.length ? !only.includes(lang) : (store === 'apple' && !t.apple) || (store === 'play' && !t.play)) continue;
  const base = { ff: t.ff, lh: t.lh, rtl: t.rtl, scr: `../screens/${t.screens}` };
  for (let n = 1; n <= 8; n++) {
    const slide = { ...base, n, h: t.headlines[n - 1], sub: t.lines[n - 1] };
    if (store !== 'play') jobs.push({ ...slide, fmt: 'phone', W: 1320, H: 2868, out: `${lang}/iphone/${n}.jpg` });
    if (store !== 'apple') jobs.push({ ...slide, fmt: 'phone', W: 1320, H: 2640, out: `${lang}/android/${n}.jpg` });
    jobs.push({ ...slide, fmt: 'tablet', W: 2752, H: 2064, out: `${lang}/tablet/${n}.jpg` });
  }
  if (store !== 'apple') jobs.push({ ...base, n: 1, h: t.slogan, sub: '', fmt: 'feature', W: 2048, H: 1000, out: `${lang}/feature.jpg` });
}

const server = http.createServer((q, r) => {
  const f = path.join(__dirname, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)));
  fs.readFile(f, (e, b) => {
    if (e) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'cache-control': 'max-age=9999', 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    r.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const browser = await chromium.launch();
  const total = jobs.length;
  let bad = 0;
  await Promise.all(Array.from({ length: +process.env.WORKERS || 4 }, async () => {
    let page;
    let size = '';
    for (let done = 0; jobs.length; done++) {
      const j = jobs.shift();
      if (done % 60 === 0) {
        await page?.close();
        page = await browser.newPage();
        page.on('console', m => { if (/^BAD/.test(m.text())) { bad++; console.log(m.text()); } });
        await page.goto(`http://127.0.0.1:${server.address().port}/tpl/index.html`);
        size = '';
      }
      if (size !== `${j.W}x${j.H}`) { await page.setViewportSize({ width: j.W, height: j.H }); size = `${j.W}x${j.H}`; }
      const { f } = await page.evaluate(a => window.draw(a), j);
      if (f < 66) console.log(`small headline ${j.out}: ${f}px`);
      const out = path.join(__dirname, 'out', j.out);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const shot = { path: out, type: 'jpeg', quality: 88 };
      if (j.fmt === 'feature') {
        // Drawn at twice the size, saved at the 1024x500 Google asks for.
        const big = (await page.screenshot({ type: 'png' })).toString('base64');
        const small = await page.evaluate(async src => {
          const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode();
          const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 500 });
          const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, 1024, 500);
          return c.toDataURL('image/jpeg', 0.95).split(',')[1];
        }, big);
        fs.writeFileSync(out, Buffer.from(small, 'base64'));
      } else await page.screenshot(shot);
    }
  }));
  await browser.close();
  server.close();
  console.log(`${total} pictures drawn`);
  if (bad) process.exit(1);
})();
