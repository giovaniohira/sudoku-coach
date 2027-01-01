// Checks every puzzle and every hint. Usage: node tools/test.js
const S = require('../engine.js'); global.window = {}; require('../puzzles.js');
const assert = require('assert'), LEVELS = Object.keys(window.PUZZLES), stats = {};
let hints = 0, slow = 0;
function checkWalk(v, sol, lvl) {
  const t = performance.now(), w = S.walkthrough(v); slow = Math.max(slow, performance.now() - t); hints++;
  assert(w, 'no hint for ' + v.join(''));
  const shown = S.makeState(v);
  w.forEach((k, i) => {
    assert.deepStrictEqual(k.cand, shown.cand);
    for (const [c, d] of k.need) assert(!(shown.cand[c] & S.bit(d)), `${k.t}: premise broken at step ${i}`);
    for (const [c, d] of k.elim) { assert(sol[c] !== d, `${k.t} removes the answer`); assert(shown.cand[c] & S.bit(d)); }
    for (const x of k.text) assert(!/undefined|NaN|null/.test(x), x);
    assert(k.elim.length || k.place);
    if (k.place) { assert.strictEqual(sol[k.place[0]], k.place[1], k.t + ' places a wrong number'); assert(i === w.length - 1); }
    S.apply(shown, { elim: k.elim, place: null });
    (stats[lvl].t[k.t] ??= 0); stats[lvl].t[k.t]++;
  });
  stats[lvl].len.push(w.length);
  return w[w.length - 1].place;
}
LEVELS.forEach((lvl, tier) => {
  stats[lvl] = { len: [], t: {} };
  for (const p of window.PUZZLES[lvl]) {
    assert.strictEqual(S.solve(p, 2).length, 1, 'not unique');
    assert.strictEqual(S.grade(p).tier, tier, 'wrong level');
    const q = S.shuffle(p), sol = S.solve(q)[0], v = q.slice();
    assert.strictEqual(S.solve(q, 2).length, 1);
    while (v.some(x => !x)) { const [c, d] = checkWalk(v, sol, lvl); v[c] = d; }        // follow hints to the end
    const r = q.slice(); ALLr(r, sol, Math.random() * .5); if (r.some(x => !x)) checkWalk(r, sol, lvl); // random correct progress
  }
});
function ALLr(r, sol, k) { r.forEach((x, c) => { if (!x && Math.random() < k) r[c] = sol[c]; }); }
for (const [t, [p, v]] of Object.entries(window.EXAMPLES)) { const f = S.nextStep(S.makeState(v)); assert.strictEqual(f.t, t); }
for (const l of LEVELS) { const a = stats[l].len.sort((x, y) => x - y); console.log(l.padEnd(8), window.PUZZLES[l].length, 'puzzles | steps per hint: median', a[a.length >> 1], 'p95', a[(a.length * .95) | 0], 'max', a[a.length - 1], JSON.stringify(stats[l].t)); }
console.log(hints, 'hints checked, slowest', slow.toFixed(0) + 'ms, examples:', Object.keys(window.EXAMPLES).length);
