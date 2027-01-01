// Renders the release video from the real app, one frame at a time, so it never drops a frame.
// Needs Chrome, ffmpeg and puppeteer-core (npm i --no-save puppeteer-core).
//   node tools/video/render.js stills 1.2,8.4    single frames, to review
//   node tools/video/render.js video             out/sudoku-coach.mp4 and its poster
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), http = require('http');
const puppeteer = require('puppeteer-core');
const ROOT = path.join(__dirname, '../..'), OUT = process.env.OUT_DIR || path.join(__dirname, 'out'), FPS = 60, WORKERS = 5;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [mode, arg] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

// Two saved games: one to play, one a single number away from the end.
const S = require('../../engine.js'); global.window = {}; require('../../puzzles.js');
const game = (p, v, t, hints) => ({ p, v, n: new Array(81).fill(0), sol: S.solve(p)[0], t, err: 0, hints, done: false });
const demo = [...'050060294002000001917008060200084103000050420081037006106049500590002000004073019'].map(Number);
const last = window.PUZZLES.easy[1].split('').map(Number), full = S.solve(last)[0], hole = last.findIndex((x, c) => !x && c > 38), near = full.slice(); near[hole] = 0;
const GAMES = { demo: { easy: game(demo, demo.slice(), 0, 0) }, win: { easy: game(last, near, 252, 2) } };

// Replaces the page's clock, timers and animation time with ours, and makes the shuffles repeatable.
function inject(GAMES, answer) {
  const games = GAMES[new URLSearchParams(location.search).get('s')]; window.__last = answer;
  let seed = 7, now = 0, id = 0; const timers = new Map(), born = new WeakMap();
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  Storage.prototype.getItem = () => games ? JSON.stringify({ games }) : null; Storage.prototype.setItem = () => {};
  if (!games) return;
  const add = every => (fn, ms = 0) => { timers.set(++id, { fn, ms, at: now + ms, every }); return id; };
  window.setTimeout = add(false); window.setInterval = add(true); window.clearTimeout = window.clearInterval = i => timers.delete(i);
  window.__step = t => {
    now = t * 1000;
    for (const [i, x] of [...timers]) while (timers.has(i) && x.at <= now) { if (x.every) x.at += Math.max(x.ms, 1); else timers.delete(i); x.fn(); }
    for (const a of document.getAnimations()) {
      if (!born.has(a)) { born.set(a, now); a.pause(); }
      const at = now - born.get(a); if (at >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = at;
    }
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const serve = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  });
  if (mode === 'video') {
    const dir = path.join(OUT, 'frames'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const codes = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise(r => spawn(process.execPath, [__filename, 'part', i], { stdio: 'inherit' }).on('exit', r))));
    if (codes.some(Boolean)) process.exit(1);
    const mp4 = path.join(OUT, 'sudoku-coach.mp4');
    const run = a => { if (spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' }).status) process.exit(1); };
    run(['-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-crf', '25', '-preset', 'slow', '-tune', 'animation', '-movflags', '+faststart', mp4]);
    run(['-ss', '18.9', '-i', mp4, '-frames:v', '1', '-q:v', '3', path.join(OUT, 'sudoku-coach-poster.jpg')]);
    return;
  }
  await new Promise(r => serve.listen(0, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
  const page = await browser.newPage(); let failed = false;
  page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
  await page.setViewport({ width: 1920, height: 1080 });
  await page.evaluateOnNewDocument(inject, GAMES, full[hole]);
  await page.goto(`http://127.0.0.1:${serve.address().port}/tools/video/video.html`, { waitUntil: 'networkidle0' });
  const icon = fs.readFileSync(path.join(ROOT, 'favicon.svg'), 'utf8').replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');
  const total = await page.evaluate(async icon => {
    window.ICON = icon; for (const w of [window[0], window[1]]) w.document.head.insertAdjacentHTML('beforeend', '<style>#keys{visibility:hidden}</style>'); // the captions stand here
    for (const w of [window, window[0], window[1]]) await w.document.fonts.ready; return DURATION;
  }, icon) * FPS;
  const wanted = mode === 'stills' ? new Map(arg.split(',').map(s => [Math.round(s * FPS), `still-${(+s).toFixed(2)}.jpg`])) : null;
  const from = wanted ? Math.min(...wanted.keys()) : Math.floor(total * arg / WORKERS), to = wanted ? Math.max(...wanted.keys()) + 1 : Math.floor(total * (+arg + 1) / WORKERS);
  await page.evaluate(n => { for (let i = 0; i < n; i++) draw(i / 60); }, from); // catch up without taking pictures
  for (let i = from; i < to; i++) {
    await page.evaluate(t => draw(t), i / FPS);
    if (!wanted || wanted.has(i)) await page.screenshot({ path: wanted ? path.join(OUT, wanted.get(i)) : path.join(OUT, 'frames', String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 95, optimizeForSpeed: true });
  }
  await browser.close(); serve.close(); process.exit(failed ? 1 : 0);
})();
