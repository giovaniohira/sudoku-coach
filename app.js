{
  const S = window.Sudoku, $ = id => document.getElementById(id), KEY = 'sudoku-coach-v1';
  const LEVELS = ['easy', 'medium', 'hard', 'expert', 'master', 'extreme'], cap = s => s[0].toUpperCase() + s.slice(1);
  const calm = matchMedia('(prefers-reduced-motion:reduce)');

  // What each strategy is, and how to spot it. The worked example comes from the engine.
  const LESSONS = {
    'last-cell': ['When a row, column or box has one empty square, the missing number goes there.', 'Scan for lines and boxes that are nearly full.'],
    'hidden-single-box': ['A number has only one possible square left in a 3×3 box, even if that square looks open to other numbers.', 'Pick a number that appears often. Draw lines out from each copy and see which box has one square left.'],
    'hidden-single-line': ['The same idea along a row or column: only one square in the line can take the number.', 'Pick a line with few gaps. For each missing number, check which gaps are blocked from the side.'],
    'naked-single': ['Every number but one already appears in the square’s row, column or box.', 'Look at squares where a busy row, column and box meet, and count off 1 to 9.'],
    'pointing': ['Inside a box, a number fits only along one line. That line’s copy must be in this box, so the rest of the line loses it.', 'In your notes, look for a number whose two or three places in a box line up.'],
    'claiming': ['The mirror image of a pointing pair: in a line, a number fits only inside one box. The rest of that box loses it.', 'In a row or column, look for a number whose remaining places all fall in the same box.'],
    'naked-pair': ['Two squares in the same line or box hold the same two notes. Those numbers are spoken for.', 'Look for matching squares with exactly two notes.'],
    'hidden-pair': ['Two numbers fit only in the same two squares, so any other notes in those squares can go.', 'Count where each number can go. Two numbers that share the same two places are a hidden pair.'],
    'naked-triple': ['Three squares share three numbers between them. No single square needs to hold all three.', 'Look for three squares with two or three notes each, drawn from the same three numbers.'],
    'hidden-triple': ['Three numbers fit only in the same three squares, so every other note in those squares can go.', 'Look for three numbers that are missing from most of a line or box.'],
    'x-wing': ['A number has two places in each of two rows, and they line up in the same two columns. It works the other way round too.', 'Follow one number at a time and look for a rectangle.'],
    'skyscraper': ['Like an X-wing with one corner out of place. One end or the other must be true.', 'Find two rows or columns with two places each for a number, lined up at just one end.'],
    'xy-wing': ['Three squares with two notes each. Whatever the middle square is, one of its two partners takes the same number.', 'Start from a square with two notes, then look for two-note squares it can see that share one number with it.'],
    'xyz-wing': ['An XY-wing whose middle square holds the shared number as well, so it has three notes.', 'Start from a three-note square and look for two partners holding two of its numbers each.'],
    'swordfish': ['An X-wing stretched to three rows and three columns.', 'Follow one number. Look for three rows where it has two or three places, all within the same three columns.'],
    'unique-rectangle': ['Four squares that could swap two numbers freely would give the puzzle two answers. A proper puzzle has one, so the swap must break.', 'Look for the same pair of notes on three corners of a rectangle that spans two boxes.'],
    'chain': ['Ask “what if this is not true?” and follow what must happen, link by link. If the trail ends on another number, one of the two ends is true.', 'Start from squares with two notes and numbers with two places. Solid lines mean at least one end is true. Dashed lines mean both can’t be true.'],
  };
  const techs = S.TECH.filter(t => LESSONS[t.id] && window.EXAMPLES[t.id]);

  // ---------- State ----------
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  let games = store.games || {}, level = 'easy', view = 'play', lesson = techs[0].id, learnTier = 0;
  let sel = 40, noting = false, hint = null, past = [], future = [], g = null, sure = 0;
  const lessonCache = {};
  let marking = store.check !== false;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ games, check: marking })); } catch {} };
  function build(p, v) {
    return { p, v: (v || p).slice(), n: new Array(81).fill(0), sol: S.solve(p)[0], t: 0, err: 0, hints: 0, done: false };
  }
  function deal(l) { const b = window.PUZZLES[l]; return build(S.shuffle(b[(Math.random() * b.length) | 0])); }
  function open(l, fresh) {
    if (fresh || !games[l] || games[l].done) games[l] = deal(l);
    level = l; g = games[l]; view = 'play'; hint = null; past = []; future = [];
    const first = g.v.indexOf(0); sel = first < 0 ? 40 : first;
    cells.forEach(el => el.getAnimations().forEach(x => x.cancel()));
    save(); paint(); wave(40);
  }

  // ---------- Board ----------
  const cells = [];
  for (let r = 0; r < 9; r++) {
    const line = document.createElement('div'); line.setAttribute('role', 'row');
    for (let k = 0; k < 9; k++) {
      const b = document.createElement('div'), c = r * 9 + k;
      b.className = 'c'; b.setAttribute('role', 'gridcell'); b.dataset.c = c; line.append(b); cells.push(b);
    }
    $('grid').append(line);
  }
  const ruler = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  $('cols').innerHTML = $('rows').innerHTML = ruler.map(d => `<span>${d}</span>`).join('');
  $('pad').innerHTML = ruler.map(d => `<button type="button" data-d="${d}"><span>${d}</span><small></small></button>`).join('');
  // Left-hand keys in the same 3×3 layout as the notes: Q W E / A S D / Z X C are 1 to 9.
  const HAND = 'QWEASDZXC';
  $('caps').innerHTML = [...HAND].map((k, i) => `<span><kbd>${k.toLowerCase()}</kbd>${i + 1}</span>`).join('');
  LEVELS.forEach(l => $('levels').insertAdjacentHTML('beforeend', `<button type="button" id="level-${l}" data-l="${l}">${l}</button>`));

  const noteHTML = (mask, cls = () => '') => mask ? `<span class="n">${S.digits(mask).map(d => `<i class="${cls(d)}" style="grid-area:${((d - 1) / 3 | 0) + 1}/${(d - 1) % 3 + 1}">${d}</i>`).join('')}</span>` : '';
  const setOf = a => new Set(a.map(([c, d]) => c * 10 + d));

  function example() {
    if (!lessonCache[lesson]) {
      const [p, v] = window.EXAMPLES[lesson].map(x => [...x].map(Number)), s = S.makeState(v), step = S.nextStep(s);
      step.cand = s.cand.slice(); lessonCache[lesson] = { p, v, step };
    }
    return lessonCache[lesson];
  }

  function paint() {
    const learn = view === 'learn', G = learn ? example() : g;
    const step = learn ? G.step : hint && hint.kind === 'precise' ? hint.steps[hint.i] : null;
    const aim = hint && hint.kind === 'precise' ? hint.cell : -1;
    const spot = hint && hint.kind === 'square' ? hint.box : -1;
    const units = new Set(), blocks = new Set(), crosses = new Map();
    let pat, alt, out;
    if (step) {
      step.units.forEach(u => S.UNITS[u].forEach(c => units.add(c)));
      step.block.forEach(c => blocks.add(c));
      step.cross.forEach(([c, d]) => crosses.set(c, d));
      pat = setOf(step.pat); alt = setOf(step.alt); out = setOf(step.elim);
    }
    const sv = G.v[sel], quiet = !!step || aim >= 0;
    for (let c = 0; c < 81; c++) {
      const v = G.v[c], given = !!G.p[c], k = ['c'];
      let html = v ? `<b>${v}</b>` : '', bad = false;
      if (given) k.push('given');
      if (!learn && v && !given) bad = marking ? v !== g.sol[c] : S.PEERS[c].some(p => g.v[p] === v);
      if (bad) k.push('bad');
      if (step) {
        if (units.has(c)) k.push('wash');
        if (blocks.has(c)) k.push('block');
        if (step.place && step.place[0] === c) { k.push('target'); html = `<b>${step.place[1]}</b>`; }
        else if (c === aim) k.push('aim');
        if (!v && !(step.place && step.place[0] === c)) {
          if (step.elim.length || step.links.length) html = noteHTML(step.cand[c], d => { const x = c * 10 + d; return out.has(x) ? 'out' : pat.has(x) ? 'pat' : alt.has(x) ? 'alt' : ''; });
          else if (crosses.has(c)) html = '<em class="no">×</em>';
        }
      } else if (aim === c) k.push('aim');
      else if (!v) html = noteHTML(G.n ? G.n[c] : 0, d => d === sv ? 'hit' : '');
      if (!quiet && !learn) {
        if (c === sel) k.push('pick');
        else if (sv && v === sv) k.push('same');
        else if (spot >= 0 && S.box(c) === spot) k.push('wash');
        else if (S.SEES[sel][c]) k.push('peer');
      }
      const el = cells[c], cls = k.join(' ');
      if (el.className !== cls) el.className = cls;
      if (el._h !== html) { el.innerHTML = html; el._h = html; }
      el.tabIndex = c === sel && !learn ? 0 : -1;
      const label = `Row ${S.row(c) + 1}, column ${S.col(c) + 1}, ${v ? v + (given ? ', given' : bad ? ', wrong' : '') : 'empty' + (!learn && g.n[c] ? ', notes ' + S.digits(g.n[c]).join(' ') : '')}`;
      if (el._l !== label) { el.setAttribute('aria-label', label); el._l = label; }
      el.setAttribute('aria-selected', c === sel && !learn);
    }
    const sp = $('spot');
    if (spot >= 0) { sp.style.left = (spot % 3) * 33.333 + '%'; sp.style.top = ((spot / 3) | 0) * 33.333 + '%'; }
    sp.classList.toggle('show', spot >= 0);
    $('links').innerHTML = step ? step.links.map(line).join('') : '';

    const showCoach = learn || (hint && !hint.quiet) || g.done;
    $('controls').hidden = $('keys').hidden = learn || g.done; $('coach').hidden = !showCoach; document.body.classList.toggle('coached', !!showCoach);
    for (const b of $('pad').children) {
      const left = 9 - g.v.filter(x => x === +b.dataset.d).length;
      b.lastChild.innerHTML = left > 0 ? left : '✓'; b.classList.toggle('full', left <= 0);
      b.setAttribute('aria-label', `${b.dataset.d}, ${left > 0 ? left + ' left' : 'done'}`);
    }
    $('undo').disabled = !past.length; $('redo').disabled = !future.length;
    $('notes').setAttribute('aria-pressed', noting); $('check').setAttribute('aria-pressed', marking);
    for (const l of LEVELS) $('level-' + l).setAttribute('aria-pressed', learn ? LEVELS[learnTier] === l : level === l);
    $('levels-label').textContent = learn ? 'Strategies for:' : 'Difficulty:';
    $('nav-play').toggleAttribute('aria-current', !learn); $('nav-learn').toggleAttribute('aria-current', learn);
    $('options').hidden = learn;
    info();
  }
  // Curved link between two notes; solid = at least one is true, dashed = not both.
  function line([a, d, b, e, strong]) {
    const at = (c, n) => [S.col(c) * 100 + ((n - 1) % 3) * 31 + 19, S.row(c) * 100 + (((n - 1) / 3) | 0) * 31 + 19];
    const [x1, y1] = at(a, d), [x2, y2] = at(b, e), dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, r = Math.min(17, len / 3);
    const bow = len > 120 ? 24 : 0, mx = (x1 + x2) / 2 - dy / len * bow, my = (y1 + y2) / 2 + dx / len * bow, ux = dx / len * r, uy = dy / len * r;
    return `<path class="${strong ? '' : 'weak'}" d="M${x1 + ux} ${y1 + uy}Q${mx} ${my} ${x2 - ux} ${y2 - uy}"/>`;
  }
  const clock = t => `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function info() {
    if (view === 'learn') { $('info').textContent = 'example from a real puzzle'; return; }
    const rest = [level === 'practice' && 'practice: ' + S.byId[g.tech].name, marking && g.err && many(g.err, 'mistake'), g.hints && many(g.hints, 'hint')].filter(Boolean).join(', ');
    $('info').innerHTML = `<b>${clock(g.t)}</b>${rest}`;
  }
  function glow(list, from) {
    if (calm.matches) return;
    for (const c of list) {
      const far = Math.abs(S.row(c) - S.row(from)) + Math.abs(S.col(c) - S.col(from));
      cells[c].animate([{ backgroundColor: '#75621f', offset: .3 }, {}], { duration: 620, delay: far * 38, easing: 'ease-out' });
    }
  }
  function wave(from) {
    if (calm.matches) return;
    cells.forEach((el, c) => el.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: (Math.abs(S.row(c) - S.row(from)) + Math.abs(S.col(c) - S.col(from))) * 22, fill: 'backwards', easing: 'ease-out' }));
  }

  // ---------- Playing ----------
  const snap = () => ({ v: g.v.slice(), n: g.n.slice() });
  function change(fn) { past.push(snap()); if (past.length > 300) past.shift(); future = []; fn(); hint = null; save(); paint(); }
  function put(d, c = sel, note = noting) {
    if (view !== 'play' || g.done || g.p[c]) return;
    if (note) { if (!g.v[c]) change(() => { g.n[c] ^= S.bit(d); }); return; }
    if (g.v[c] === d) return change(() => { g.v[c] = 0; });
    change(() => {
      g.v[c] = d; g.n[c] = 0;
      if (d === g.sol[c]) for (const p of S.PEERS[c]) g.n[p] &= ~S.bit(d); else g.err++;
    });
    if (g.v.every((x, i) => x === g.sol[i])) return finish(c);
    if (d === g.sol[c]) for (const u of S.unitsOf(c)) if (S.UNITS[u].every(x => g.v[x] === g.sol[x])) glow(S.UNITS[u], c);
  }
  function erase(c = sel) { if (view === 'play' && !g.done && !g.p[c] && (g.v[c] || g.n[c])) change(() => { g.v[c] = 0; g.n[c] = 0; }); }
  function travel(from, to) { if (!from.length || g.done) return; to.push(snap()); Object.assign(g, from.pop()); hint = null; save(); paint(); }
  function fillNotes() {
    if (g.done) return;
    const s = S.makeState(g.v); change(() => { g.n = s.cand; });
  }
  function finish(c) { g.done = true; document.body.classList.remove('typing'); save(); paint(); showWin(); glow(cells.map((_, i) => i), c); }

  // ---------- Hints ----------
  const esc = s => s.replace(/'/g, '’').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  const refs = s => esc(s).replace(/R([1-9])C([1-9])/g, (m, r, c) => `<span class="r" data-r="${(r - 1) * 9 + +c - 1}">${m}</span>`);
  function findHint() {
    const wrong = g.v.findIndex((x, c) => x && x !== g.sol[c]);
    if (wrong >= 0) return { wrong, cell: wrong, steps: [] };
    const steps = S.walkthrough(g.v), cell = steps ? steps[steps.length - 1].place[0] : g.v.indexOf(0);
    return { wrong: -1, cell, steps: steps || [] };
  }
  function ask(kind) {
    if (view !== 'play' || g.done) return;
    // Moving from the square hint to the precise one is the same hint, one level deeper.
    if (!(hint && hint.kind === 'square' && kind === 'precise')) { g.hints++; save(); }
    const f = findHint();
    hint = { kind, ...f, box: S.box(f.cell), i: 0 };
    paint(); showHint(); reveal();
  }
  function reveal() {
    const r = $('coach').getBoundingClientRect();
    if (innerWidth < 860 && r.top > innerHeight - 180) $('info').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    $('coach').scrollTop = 0;
  }
  function explain(step) {
    const [a, b, c] = step.text;
    return `<dl class="why" style="margin:0"><div><dt>Look</dt><dd><p>${refs(a)}</p></dd></div>
      <div><dt>Why</dt><dd>${step.chain.length ? `<ol>${step.chain.map(x => `<li>${refs(x)}</li>`).join('')}</ol>` : `<p>${refs(b)}</p>`}</dd></div>
      <div><dt>So</dt><dd><p>${refs(c)}</p></dd></div></dl>`;
  }
  const key = step => step.links.length ? 'Solid line: at least one end is true. Dashed line: they can’t both be true. Red notes get crossed off.'
    : step.elim.length ? 'Yellow notes make the pattern. Red notes get crossed off.' : step.block.length ? 'Light squares do the blocking.' : '';
  function showHint() {
    const h = hint, box = S.BOXES[h.box], r = ((h.box / 3) | 0) * 3, k = (h.box % 3) * 3, name = S.cellName(h.cell);
    let html;
    if (h.kind === 'square') {
      const n = h.steps.length - 1;
      html = `<h2>Look in the ${box} box</h2>
        <p>${h.wrong >= 0 ? 'Before the next number, fix a mistake: one number in this 3×3 box is wrong.' : `The next number goes in this 3×3 box: rows ${r + 1} to ${r + 3}, columns ${k + 1} to ${k + 3}.`}</p>
        ${h.wrong >= 0 ? '' : `<p class="lead">${n > 0 ? `You’ll need to cross off some notes first. It takes ${many(n, 'step')} before the number falls into place.` : 'You can place it straight away, with no notes to cross off first.'}</p>`}
        <div class="row"><button type="button" class="go" data-a="try">Let me try</button><button type="button" data-a="precise">Show the exact square</button></div>`;
    } else if (h.wrong >= 0) {
      const v = g.v[h.cell], clash = S.PEERS[h.cell].find(p => g.v[p] === v && g.v[p] === g.sol[p]);
      html = `<h2>${name} is wrong</h2><p>${refs(clash !== undefined ? `There is already a ${v} at ${S.cellName(clash)}, and the two squares share a line or box.` : `${v} doesn’t clash with anything yet, but it leaves the puzzle with no solution.`)}</p>
        <p class="lead">Clear it, then ask again for the next number.</p>
        <div class="row"><button type="button" class="go" data-a="clear">Clear ${name}</button><button type="button" data-a="close">Close</button></div>`;
    } else if (!h.steps.length) {
      html = `<h2>${name} is ${g.sol[h.cell]}</h2><p>No named strategy reaches this one, so here is the answer.</p><div class="row"><button type="button" class="go" data-a="place">Place ${g.sol[h.cell]}</button><button type="button" data-a="close">Close</button></div>`;
    } else {
      const n = h.steps.length, step = h.steps[h.i], last = h.i === n - 1, t = S.byId[step.t];
      html = `<h2>${last ? `${name} is ${step.place[1]}` : `Working towards ${name}`}</h2>
        ${n > 1 ? `<div class="bar" aria-hidden="true">${h.steps.map((_, j) => `<i class="${j <= h.i ? 'on' : ''}"></i>`).join('')}</div>` : ''}
        <p class="lead">${n > 1 ? `Step ${h.i + 1} of ${n}. ` : ''}Strategy: <b>${t.name}</b></p>
        ${explain(step)}
        <div class="row">${n > 1 ? `<button type="button" data-a="back" ${h.i ? '' : 'disabled'}>Back</button>` : ''}
          ${last ? `<button type="button" class="go" data-a="place">Place ${step.place[1]}</button>` : '<button type="button" class="go" data-a="next">Next step</button>'}
          <button type="button" data-a="close">Close</button></div>
        ${LESSONS[t.id] && window.EXAMPLES[t.id] ? `<button type="button" class="link" data-a="lesson" data-t="${t.id}">Learn this strategy: ${t.name}</button>` : ''}
        <p class="foot">${key(step)} ${name} means row ${S.row(h.cell) + 1}, column ${S.col(h.cell) + 1}.</p>`;
    }
    setCoach(html);
  }
  function setCoach(html) { const el = $('coach'); el.innerHTML = html; }
  function showWin() {
    const used = S.grade(g.p).used, next = LEVELS[LEVELS.indexOf(level) + 1];
    setCoach(`<h2>Solved!</h2><p>${clock(g.t)}, with ${many(g.err, 'mistake')} and ${many(g.hints, 'hint')}.</p>
      <p class="lead">This puzzle can be solved with these strategies. Pick one to review it.</p>
      <div class="row">${techs.filter(t => used[t.id]).map(t => `<button type="button" data-a="lesson" data-t="${t.id}">${t.name}</button>`).join('')}</div>
      <div class="row"><button type="button" class="go" data-a="again">${level === 'practice' ? 'Play an easy puzzle' : `New ${level} puzzle`}</button>${next && level !== 'practice' ? `<button type="button" data-a="up">Try ${next}</button>` : ''}</div>`);
  }

  // ---------- Strategy guides ----------
  function learn(id) {
    lesson = id; learnTier = S.byId[id].tier; view = 'learn'; hint = null;
    const at = techs.findIndex(t => t.id === id), t = techs[at], [what, spot] = LESSONS[id], e = example();
    paint();
    setCoach(`<div class="row" role="group" aria-label="${cap(LEVELS[learnTier])} strategies">${techs.filter(x => x.tier === learnTier).map(x => `<button type="button" data-a="lesson" data-t="${x.id}" aria-pressed="${x.id === id}">${x.name}</button>`).join('')}</div>
      <h2>${t.name}</h2><p>${what}</p><p><b>How to spot it.</b> ${spot}</p>
      <p class="lead">On this board:</p>${explain(e.step)}
      <p class="foot">${key(e.step)} R4C7 means row 4, column 7.</p>
      <div class="row"><button type="button" class="go" data-a="practise">Practise from this position</button>${techs[at + 1] ? `<button type="button" data-a="lesson" data-t="${techs[at + 1].id}">Next: ${techs[at + 1].name}</button>` : ''}</div>`);
    $('coach').scrollTop = 0;
  }
  function practise() {
    const e = example(), x = build(e.p, e.v); x.tech = lesson;
    if (S.byId[lesson].tier > 1 || e.step.elim.length) x.n = e.step.cand.slice();
    games.practice = x; open('practice');
  }

  // ---------- Events ----------
  const act = {
    try() { hint.quiet = true; paint(); }, precise() { ask('precise'); }, close() { hint = null; paint(); },
    next() { hint.i++; paint(); showHint(); $('coach').scrollTop = 0; }, back() { hint.i--; paint(); showHint(); },
    place() { const c = hint.cell; sel = c; put(g.sol[c], c, false); }, clear() { const c = hint.cell; sel = c; erase(c); },
    lesson(b) { learn(b.dataset.t); }, practise, again() { open(level === 'practice' ? 'easy' : level, true); }, up() { open(LEVELS[LEVELS.indexOf(level) + 1]); },
  };
  $('coach').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a; act[a](b);
    // Keep keyboard users in place after the panel is redrawn.
    const again = document.contains(b) ? null : $('coach').querySelector(`[data-a="${a}"]:not(:disabled)`) || $('coach').querySelector('.go');
    if (!$('coach').hidden && again) again.focus({ preventScroll: true }); else if (view === 'play') cells[sel].focus({ preventScroll: true });
  });
  const ref = on => e => { const r = e.target.closest('.r'); if (r) cells[r.dataset.r].classList.toggle('ref', on); };
  $('coach').addEventListener('pointerover', ref(true)); $('coach').addEventListener('pointerout', ref(false));

  $('grid').addEventListener('pointerdown', e => { const c = e.target.closest('.c'); if (!c || view !== 'play') return; sel = +c.dataset.c; paint(); });
  $('grid').addEventListener('focusin', e => { const c = e.target.closest('.c'); if (c && view === 'play' && sel !== +c.dataset.c) { sel = +c.dataset.c; paint(); } });
  $('pad').addEventListener('click', e => { const b = e.target.closest('button'); if (b) put(+b.dataset.d); });
  $('undo').onclick = () => travel(past, future); $('redo').onclick = () => travel(future, past);
  $('erase').onclick = () => erase(); $('fill').onclick = fillNotes;
  $('notes').onclick = () => { noting = !noting; paint(); };
  $('check').onclick = () => { marking = !marking; save(); paint(); };
  $('hint-square').onclick = () => ask('square'); $('hint-precise').onclick = () => ask('precise');
  $('levels').addEventListener('click', e => {
    const l = e.target.dataset.l; if (!l) return;
    if (view === 'learn') learn(techs.find(t => t.tier === LEVELS.indexOf(l)).id); else if (l !== level) open(l);
  });
  function play() { if (view === 'play') return; view = 'play'; hint = null; paint(); if (g.done) showWin(); }
  $('nav-play').onclick = play; $('nav-learn').onclick = () => { if (view !== 'learn') learn(lesson); };
  // A started puzzle needs a second tap before it is replaced.
  $('new').onclick = () => {
    const begun = !g.done && g.v.some((x, c) => x && !g.p[c]);
    const say = $('new').lastElementChild;
    if (begun && !sure) { say.textContent = 'discard this one?'; sure = setTimeout(() => { sure = 0; say.textContent = ''; }, 3000); return; }
    clearTimeout(sure); sure = 0; say.textContent = ''; open(level === 'practice' ? 'easy' : level, true);
  };
  // Fade the menus while typing, like a typing test; any pointer move or tabbing brings them back.
  const calmDown = on => document.body.classList.toggle('typing', on);
  for (const x of ['pointermove', 'pointerdown']) addEventListener(x, () => calmDown(false));
  addEventListener('focusin', e => { if (!e.target.closest('.c')) calmDown(false); });
  addEventListener('keydown', e => {
    if (view !== 'play' || e.altKey) return;
    const k = e.key, low = k.toLowerCase(), onCell = !e.target.closest('button,input');
    if (e.metaKey) { if (low === 'z') { e.preventDefault(); e.shiftKey ? travel(future, past) : travel(past, future); } return; }
    if (e.ctrlKey && low === 'c' && !getSelection().isCollapsed) return; // leave copying selected text alone
    const num = /^(?:Digit|Numpad)([1-9])$/.exec(e.code), d = num ? +num[1] : HAND.indexOf(/^Key(.)$/.exec(e.code)?.[1] || (!e.code && k.length === 1 ? k.toUpperCase() : '-')) + 1, move = { ArrowLeft: [0, 8], ArrowRight: [0, 1], ArrowUp: [8, 0], ArrowDown: [1, 0] }[k];
    if (d) { calmDown(true); e.preventDefault(); if (!e.repeat) put(d, sel, noting !== (e.shiftKey || e.ctrlKey)); }
    else if (e.ctrlKey) { if (low === 'y') { e.preventDefault(); travel(future, past); } }
    else if (move) { sel = ((S.row(sel) + move[0]) % 9) * 9 + (S.col(sel) + move[1]) % 9; paint(); cells[sel].focus({ preventScroll: true }); e.preventDefault(); }
    else if (k === 'Backspace' || k === 'Delete' || (k === '0' && onCell)) { erase(); e.preventDefault(); }
    else if (low === 'u') travel(past, future);
    else if (low === 'y') travel(future, past);
    else if (low === 'n') { noting = !noting; paint(); }
    else if (low === 'h') ask('square');
    else if (low === 'j') ask('precise');
    else if (k === 'Escape' && hint) { hint = null; paint(); }
  });
  let ticks = 0;
  setInterval(() => { if (document.hidden || view !== 'play' || g.done) return; g.t++; info(); if (++ticks % 10 === 0) save(); }, 1000);
  addEventListener('pagehide', save);

  // Every visit lands on Easy; a page update puts you back where you were.
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ games, level, view, lesson }));
  const start = d => {
    if (d?.games) games = d.games;
    open(d?.level && games[d.level] ? d.level : 'easy');
    if (d?.view === 'learn' && LESSONS[d.lesson]) learn(d.lesson);
  };
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}
