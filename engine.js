// Sudoku engine: finds the next logical step the way a person would, and explains it.
// Works as a plain <script> (window.Sudoku) and in Node (module.exports).
(function (root) {
  'use strict';

  // ---------- Geometry ----------
  // Units 0-8 are rows, 9-17 columns, 18-26 boxes.
  const row = c => (c / 9) | 0, col = c => c % 9, box = c => ((row(c) / 3) | 0) * 3 + ((col(c) / 3) | 0);
  const ALL = [...Array(81).keys()], N9 = [...Array(9).keys()];
  const UNITS = [
    ...N9.map(r => N9.map(i => r * 9 + i)),
    ...N9.map(k => N9.map(i => i * 9 + k)),
    ...N9.map(b => ALL.filter(c => box(c) === b)),
  ];
  const unitsOf = c => [row(c), 9 + col(c), 18 + box(c)];
  const PEERS = ALL.map(c => [...new Set(unitsOf(c).flatMap(u => UNITS[u]))].filter(x => x !== c));
  const SEES = ALL.map(c => { const s = new Uint8Array(81); PEERS[c].forEach(p => s[p] = 1); return s; });

  // ---------- Bit helpers: digit d (1-9) is bit d-1 ----------
  const bit = d => 1 << (d - 1);
  const count = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const digits = m => { const o = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) o.push(d); return o; };
  const combos = (a, k) => {
    const out = [], go = (i, p) => {
      if (p.length === k) { out.push(p); return; }
      for (let j = i; j <= a.length - (k - p.length); j++) go(j + 1, [...p, a[j]]);
    };
    go(0, []); return out;
  };

  // ---------- Words ----------
  const BOXES = ['top-left', 'top-middle', 'top-right', 'middle-left', 'centre', 'middle-right', 'bottom-left', 'bottom-middle', 'bottom-right'];
  const cellName = c => `R${row(c) + 1}C${col(c) + 1}`;
  const unitName = u => u < 9 ? `row ${u + 1}` : u < 18 ? `column ${u - 8}` : `the ${BOXES[u - 18]} box`;
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const list = (a, w = 'and') => a.length < 2 ? String(a[0] ?? '') : a.slice(0, -1).join(', ') + ` ${w} ` + a[a.length - 1];
  const cells = (a, w) => list([...new Set(a)].sort((x, y) => x - y).map(cellName), w);
  const lines = us => (us[0] < 9 ? 'rows ' : 'columns ') + list(us.map(u => u < 9 ? u + 1 : u - 8));
  const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

  // ---------- State ----------
  function makeState(values) {
    const v = Array.from(values, Number), cand = new Array(81).fill(0);
    for (const c of ALL) if (!v[c]) {
      let m = 511;
      for (const p of PEERS[c]) if (v[p]) m &= ~bit(v[p]);
      cand[c] = m;
    }
    return { v, cand };
  }
  function apply(s, step) {
    for (const [c, d] of step.elim) s.cand[c] &= ~bit(d);
    if (step.place) {
      const [c, d] = step.place;
      s.v[c] = d; s.cand[c] = 0;
      for (const p of PEERS[c]) s.cand[p] &= ~bit(d);
    }
  }
  const has = (s, c, d) => (s.cand[c] & bit(d)) !== 0;
  const spots = (s, u, d) => UNITS[u].filter(c => has(s, c, d));
  const mk = o => ({ place: null, elim: [], units: [], pat: [], alt: [], block: [], cross: [], links: [], need: [], chain: [], ...o });
  // "need" lists candidates whose absence the step relies on, so a walkthrough can drop unrelated steps.
  const notInUnit = (u, d, keep) => UNITS[u].filter(c => !keep.includes(c)).map(c => [c, d]);
  const notInCell = (c, mask) => digits(511 & ~mask).map(d => [c, d]);

  // ---------- Finders ----------
  function* lastCell(s) {
    for (let u = 0; u < 27; u++) {
      const open = UNITS[u].filter(c => !s.v[c]);
      if (open.length !== 1) continue;
      const c = open[0], d = digits(511 & ~UNITS[u].reduce((m, x) => s.v[x] ? m | bit(s.v[x]) : m, 0))[0];
      if (!has(s, c, d)) continue;
      yield mk({ t: 'last-cell', place: [c, d], units: [u], pat: [[c, d]],
        text: [`${cap(unitName(u))} has just one empty square, ${cellName(c)}.`, `The other eight squares hold every number except ${d}.`, `So ${cellName(c)} is ${d}.`] });
    }
  }
  function hiddenSingle(from, to, t) {
    return function* (s) {
      const found = [];
      for (let u = from; u < to; u++) for (let d = 1; d <= 9; d++) {
        const p = spots(s, u, d);
        if (p.length === 1) found.push([UNITS[u].filter(c => !s.v[c]).length, u, d, p[0]]);
      }
      found.sort((a, b) => a[0] - b[0]);
      for (const [, u, d, c] of found) {
        const others = UNITS[u].filter(x => x !== c && !s.v[x]);
        // Smallest-first greedy choice of placed d's that block the other squares.
        let left = others.slice(); const block = [];
        for (;;) {
          let best = null, n = 0;
          for (const x of ALL) if (s.v[x] === d) { const k = left.filter(y => SEES[x][y]).length; if (k > n) { n = k; best = x; } }
          if (best === null) break;
          block.push(best); left = left.filter(y => !SEES[best][y]);
        }
        const why = [];
        if (block.length) why.push(`The ${d}${block.length > 1 ? 's' : ''} at ${cells(block)} already ${block.length > 1 ? 'block' : 'blocks'} ${left.length ? cells(others.filter(x => !left.includes(x))) : 'every other empty square there'}.`);
        if (left.length) why.push(`The earlier steps ruled ${d} out of ${cells(left)}.`);
        yield mk({ t, place: [c, d], units: [u], pat: [[c, d]], block, cross: others.map(x => [x, d]), need: notInUnit(u, d, [c]),
          text: [`${cap(unitName(u))} still needs a ${d}.`, why.join(' '), `${cellName(c)} is the only square left for it, so ${cellName(c)} is ${d}.`] });
      }
    };
  }
  function* nakedSingle(s) {
    for (const c of ALL) if (count(s.cand[c]) === 1) {
      const d = digits(s.cand[c])[0], block = [], gone = [], seen = [];
      for (const e of digits(511 & ~bit(d))) {
        const b = PEERS[c].find(p => s.v[p] === e);
        if (b === undefined) gone.push(e); else { block.push(b); seen.push(e); }
      }
      const us = unitsOf(c);
      yield mk({ t: 'naked-single', place: [c, d], units: us, pat: [[c, d]], block, need: notInCell(c, bit(d)),
        text: [`Look at ${cellName(c)} and everything it shares a line or box with: ${list(us.map(unitName))}.`,
          `Together they already contain ${list(seen)}.` + (gone.length ? ` The earlier steps ruled out ${list(gone)}.` : ''),
          `The only number left is ${d}, so ${cellName(c)} is ${d}.`] });
    }
  }
  function* pointing(s) {
    for (let u = 18; u < 27; u++) for (let d = 1; d <= 9; d++) {
      const p = spots(s, u, d);
      if (p.length < 2 || p.length > 3) continue;
      for (const l of [row(p[0]), 9 + col(p[0])]) {
        if (!p.every(c => UNITS[l].includes(c))) continue;
        const elim = spots(s, l, d).filter(c => !p.includes(c));
        if (elim.length) yield mk({ t: 'pointing', elim: elim.map(c => [c, d]), units: [u, l], pat: p.map(c => [c, d]), need: notInUnit(u, d, p),
          text: [`In ${unitName(u)}, ${d} can only go in ${cells(p, 'or')}.`, `Those squares all sit in ${unitName(l)}, so the ${d} for ${unitName(l)} has to be inside this box.`, `Cross ${d} off the rest of ${unitName(l)}: ${cells(elim)}.`] });
      }
    }
  }
  function* claiming(s) {
    for (let l = 0; l < 18; l++) for (let d = 1; d <= 9; d++) {
      const p = spots(s, l, d);
      if (p.length < 2 || p.length > 3 || !p.every(c => box(c) === box(p[0]))) continue;
      const u = 18 + box(p[0]), elim = spots(s, u, d).filter(c => !p.includes(c));
      if (elim.length) yield mk({ t: 'claiming', elim: elim.map(c => [c, d]), units: [l, u], pat: p.map(c => [c, d]), need: notInUnit(l, d, p),
        text: [`In ${unitName(l)}, ${d} can only go in ${cells(p, 'or')}.`, `Those squares all sit in ${unitName(u)}, so that box gets its ${d} from ${unitName(l)}.`, `Cross ${d} off the rest of the box: ${cells(elim)}.`] });
    }
  }
  function nakedSubset(k, t) {
    return function* (s) {
      for (let u = 0; u < 27; u++) {
        const open = UNITS[u].filter(c => s.cand[c]);
        for (const g of combos(open.filter(c => count(s.cand[c]) <= k), k)) {
          const m = g.reduce((a, c) => a | s.cand[c], 0);
          if (count(m) !== k) continue;
          const shared = [...Array(27).keys()].filter(x => g.every(c => UNITS[x].includes(c)));
          const elim = [];
          for (const c of ALL) if (!g.includes(c) && shared.some(x => UNITS[x].includes(c))) for (const d of digits(s.cand[c] & m)) elim.push([c, d]);
          if (!elim.length) continue;
          const ds = digits(m);
          yield mk({ t, elim, units: shared, pat: g.flatMap(c => digits(s.cand[c]).map(d => [c, d])), need: g.flatMap(c => notInCell(c, s.cand[c])),
            text: [`In ${list(shared.map(unitName))}, the ${NUM[k]} squares ${cells(g)} have only ${list(ds)} between them.`,
              `${cap(NUM[k])} squares and ${NUM[k]} numbers: each number must land in one of those squares, even if you don't know which yet.`,
              `No other square in ${list(shared.map(unitName), 'or')} can use them. Cross off ${elimWords(elim)}.`] });
        }
      }
    };
  }
  function hiddenSubset(k, t) {
    return function* (s) {
      for (let u = 0; u < 27; u++) {
        const ds = []; for (let d = 1; d <= 9; d++) { const n = spots(s, u, d).length; if (n >= 2 && n <= k) ds.push(d); }
        for (const g of combos(ds, k)) {
          const cs = [...new Set(g.flatMap(d => spots(s, u, d)))];
          if (cs.length !== k) continue;
          const m = g.reduce((a, d) => a | bit(d), 0), elim = cs.flatMap(c => digits(s.cand[c] & ~m).map(d => [c, d]));
          if (!elim.length) continue;
          yield mk({ t, elim, units: [u], pat: cs.flatMap(c => digits(s.cand[c] & m).map(d => [c, d])), need: g.flatMap(d => notInUnit(u, d, cs)),
            text: [`In ${unitName(u)}, the numbers ${list(g)} fit only in ${cells(cs)}.`, `${cap(NUM[k])} numbers need ${NUM[k]} squares, so these squares are fully booked.`, `Nothing else can go there. Cross off ${elimWords(elim)}.`] });
        }
      }
    };
  }
  function fish(k, t) {
    return function* (s) {
      for (const base of [0, 9]) for (let d = 1; d <= 9; d++) {
        const cross = base ? row : col, off = base ? 0 : 9;
        const ls = N9.map(i => base + i).filter(u => { const n = spots(s, u, d).length; return n >= 2 && n <= k; });
        for (const g of combos(ls, k)) {
          const p = g.flatMap(u => spots(s, u, d)), cov = [...new Set(p.map(cross))].sort();
          if (cov.length !== k) continue;
          const cu = cov.map(x => off + x), elim = cu.flatMap(u => spots(s, u, d)).filter(c => !p.includes(c));
          if (!elim.length) continue;
          yield mk({ t, elim: elim.map(c => [c, d]), units: [...g, ...cu], pat: p.map(c => [c, d]), need: g.flatMap(u => notInUnit(u, d, p)),
            text: [`In ${lines(g)}, ${d} fits only in ${lines(cu)}: ${cells(p)}.`, `Each of those ${base ? 'columns' : 'rows'} needs its own ${d}, and no two can share a ${base ? 'row' : 'column'}. So they use up ${lines(cu)} completely.`, `Cross ${d} off everywhere else in ${lines(cu)}: ${cells(elim)}.`] });
        }
      }
    };
  }
  function* skyscraper(s) {
    for (const base of [0, 9]) for (let d = 1; d <= 9; d++) {
      const cross = base ? row : col, off = base ? 0 : 9;
      const ls = N9.map(i => base + i).filter(u => spots(s, u, d).length === 2);
      for (const [a, b] of combos(ls, 2)) {
        const A = spots(s, a, d), B = spots(s, b, d);
        for (const i of [0, 1]) for (const j of [0, 1]) {
          if (cross(A[i]) !== cross(B[j]) || cross(A[1 - i]) === cross(B[1 - j])) continue;
          const x = A[1 - i], y = B[1 - j], elim = ALL.filter(c => c !== x && c !== y && has(s, c, d) && SEES[c][x] && SEES[c][y]);
          if (!elim.length) continue;
          const u = off + cross(A[i]);
          yield mk({ t: 'skyscraper', elim: elim.map(c => [c, d]), units: [a, b, u], pat: [[x, d], [y, d]], alt: [[A[i], d], [B[j], d]], links: [[x, d, A[i], d, 1], [A[i], d, B[j], d, 0], [B[j], d, y, d, 1]], need: [...notInUnit(a, d, A), ...notInUnit(b, d, B)],
            text: [`In ${lines([a, b])}, ${d} has just two possible squares each. One from each pair lines up in ${unitName(u)}: ${cells([A[i], B[j]])}.`, `${cap(unitName(u))} can hold only one ${d}, so at least one of the other ends, ${cells([x, y], 'or')}, must be ${d}.`, `Any square that sees both ends can't be ${d}. Cross it off ${cells(elim)}.`] });
        }
      }
    }
  }
  function wing(withZ, t) {
    return function* (s) {
      for (const p of ALL) if (count(s.cand[p]) === (withZ ? 3 : 2)) {
        const pm = s.cand[p], w = PEERS[p].filter(c => count(s.cand[c]) === 2);
        for (const [a, b] of combos(w, 2)) {
          const A = s.cand[a], B = s.cand[b], z = A & B;
          if (A === B || count(z) !== 1) continue;
          if (withZ ? (A | B) !== pm : (pm & z) || (pm & A) === 0 || (pm & B) === 0 || (A | B | pm) !== (A | B) || count(A | B) !== 3) continue;
          const d = digits(z)[0], x = digits(A & ~z)[0], y = digits(B & ~z)[0];
          const elim = ALL.filter(c => c !== p && c !== a && c !== b && has(s, c, d) && SEES[c][a] && SEES[c][b] && (!withZ || SEES[c][p]));
          if (!elim.length) continue;
          yield mk({ t, elim: elim.map(c => [c, d]), pat: [[a, d], [b, d], ...(withZ ? [[p, d]] : [])], alt: [[p, x], [p, y], [a, x], [b, y]], links: [[p, x, a, x, 0], [p, y, b, y, 0]], need: [p, a, b].flatMap(c => notInCell(c, s.cand[c])),
            text: [`${cellName(p)} holds ${list(digits(pm), 'or')}. It sees ${cellName(a)} (${list(digits(A), 'or')}) and ${cellName(b)} (${list(digits(B), 'or')}).`,
              `If ${cellName(p)} is ${x}, then ${cellName(a)} must be ${d}. If it is ${y}, then ${cellName(b)} must be ${d}.` + (withZ ? ` And it could be ${d} itself.` : ''),
              `Whichever happens, one of these squares is ${d}. Cross ${d} off every square that sees ${withZ ? 'all three' : 'both ends'}: ${cells(elim)}.`] });
        }
      }
    };
  }
  function* uniqueRectangle(s) {
    for (const [r1, r2] of combos(N9, 2)) for (const [c1, c2] of combos(N9, 2)) {
      const q = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
      if (new Set(q.map(box)).size !== 2) continue;
      for (const x of q) {
        const o = q.filter(c => c !== x), m = s.cand[o[0]];
        if (count(m) !== 2 || !o.every(c => s.cand[c] === m) || (s.cand[x] & m) !== m || s.cand[x] === m) continue;
        const ds = digits(m);
        yield mk({ t: 'unique-rectangle', elim: ds.map(d => [x, d]), pat: o.flatMap(c => ds.map(d => [c, d])), alt: digits(s.cand[x] & ~m).map(d => [x, d]), need: o.flatMap(c => notInCell(c, m)),
          text: [`${cells(q)} form a rectangle across two boxes. Three corners hold only ${list(ds)}.`, `If ${cellName(x)} were also ${list(ds, 'or')}, you could swap the two numbers around the rectangle and get a second valid answer. A proper sudoku has only one.`, `So ${cellName(x)} can't be ${list(ds, 'or')}.`] });
      }
    }
  }
  // Alternating chain: "if A is false, then ... B is true", so A or B holds and anything seeing both is out.
  function* chain(s) {
    const ids = []; for (const c of ALL) for (const d of digits(s.cand[c])) ids.push(c * 9 + d - 1);
    const weak = {}, strong = {};
    for (const n of ids) {
      const c = (n / 9) | 0, d = n % 9 + 1, st = new Map();
      weak[n] = [...PEERS[c].filter(p => has(s, p, d)).map(p => p * 9 + d - 1), ...digits(s.cand[c] & ~bit(d)).map(e => c * 9 + e - 1)];
      for (const u of unitsOf(c)) { const p = spots(s, u, d); if (p.length === 2) { const o = (p[0] === c ? p[1] : p[0]) * 9 + d - 1; if (!st.has(o)) st.set(o, u); } }
      if (count(s.cand[c]) === 2) st.set(c * 9 + digits(s.cand[c] & ~bit(d))[0] - 1, -1);
      strong[n] = st;
    }
    let best = null, limit = 24;
    for (const a of ids) {
      if (!strong[a].size) continue;
      const near = new Set(weak[a]), on = new Map(), off = new Map([[a, null]]);
      let front = [a], depth = 0;
      search: while (front.length && depth + 1 < limit) {
        const ons = [];
        for (const n of front) for (const [m] of strong[n]) if (!on.has(m)) { on.set(m, n); ons.push(m); }
        depth++;
        for (const b of ons) {
          const hits = b === a ? [] : weak[b].filter(x => near.has(x));
          if (b === a || hits.length) { best = { a, b, hits, on: new Map(on), off: new Map(off) }; limit = depth; break search; }
        }
        front = [];
        for (const n of ons) for (const m of weak[n]) if (!off.has(m)) { off.set(m, n); front.push(m); }
        depth++;
      }
    }
    if (!best) return;
    const path = [[best.b, 1]]; let n = best.b;
    for (;;) { const f = best.on.get(n); path.unshift([f, 0]); const g = best.off.get(f); if (g === null) break; path.unshift([g, 1]); n = g; }
    const C = x => (x / 9) | 0, D = x => x % 9 + 1, say = x => `${cellName(C(x))} is ${D(x)}`;
    const need = [], links = [], why = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const [p, pOn] = path[i], [q] = path[i + 1];
      links.push([C(p), D(p), C(q), D(q), pOn ? 0 : 1]);
      if (pOn) continue;
      const u = strong[p].get(q), lead = i ? `Then ${cellName(C(p))} can't be ${D(p)}` : `Suppose ${cellName(C(p))} is not ${D(p)}`;
      if (u === -1) { why.push(`${lead}, so it must be ${D(q)}.`); need.push(...notInCell(C(p), s.cand[C(p)])); }
      else { why.push(`${lead}, so ${say(q)}, the only other place in ${unitName(u)}.`); need.push(...notInUnit(u, D(p), [C(p), C(q)])); }
    }
    const pat = path.filter(x => x[1]).map(([x]) => [C(x), D(x)]), alt = path.filter(x => !x[1]).map(([x]) => [C(x), D(x)]);
    const loop = best.a === best.b, A = [C(best.a), D(best.a)], elim = best.hits.map(x => [C(x), D(x)]);
    yield mk({ t: 'chain', place: loop ? A : null, elim, pat, alt, links, need, chain: why,
      text: loop
        ? [`Start at ${cellName(A[0])} and ask: what if it is not ${A[1]}?`, '', `Assuming it is not ${A[1]} forces it to be ${A[1]}. So ${cellName(A[0])} is ${A[1]}.`]
        : [`Start at ${cellName(A[0])} and ask: what if it is not ${A[1]}?`, '', `So either ${say(best.a)} or ${say(best.b)}. Both cases rule out ${elimWords(elim)}.`] });
  }
  // Last resort: try a number, follow singles, and show where it breaks.
  function* contradiction(s) {
    let best = null;
    for (const c of ALL) for (const d of digits(s.cand[c])) {
      const t = { v: s.v.slice(), cand: s.cand.slice() }, why = [];
      apply(t, { elim: [], place: [c, d] });
      for (let g = 0; g < 60; g++) {
        const dead = ALL.find(x => !t.v[x] && !t.cand[x]);
        if (dead !== undefined) { why.push(`Then ${cellName(dead)} has no number left.`); break; }
        let bad = null, mv = null;
        for (let u = 0; u < 27 && !bad; u++) for (let e = 1; e <= 9; e++) {
          if (UNITS[u].some(x => t.v[x] === e)) continue;
          const p = spots(t, u, e);
          if (!p.length) { bad = [u, e]; break; }
          if (p.length === 1 && !mv) mv = [p[0], e];
        }
        if (bad) { why.push(`Then ${unitName(bad[0])} has nowhere for ${bad[1]}.`); break; }
        if (!mv) { const x = ALL.find(y => count(t.cand[y]) === 1); if (x !== undefined) mv = [x, digits(t.cand[x])[0]]; }
        if (!mv) { why.length = 0; break; }
        why.push(`Then ${cellName(mv[0])} must be ${mv[1]}.`); apply(t, { elim: [], place: mv });
      }
      if (why.length && (!best || why.length < best.why.length)) best = { c, d, why };
    }
    if (!best) return;
    const { c, d, why } = best;
    yield mk({ t: 'contradiction', elim: [[c, d]], pat: [[c, d]], chain: why, need: ALL.flatMap(x => s.v[x] ? [] : notInCell(x, s.cand[x])),
      text: [`Test ${d} in ${cellName(c)} and follow what it forces.`, '', `That breaks the puzzle, so ${cellName(c)} can't be ${d}.`] });
  }
  function elimWords(elim) {
    const by = new Map();
    for (const [c, d] of elim) { if (!by.has(d)) by.set(d, []); by.get(d).push(c); }
    return list([...by].sort((a, b) => a[0] - b[0]).map(([d, cs]) => `${d} from ${cells(cs)}`), 'and');
  }

  // Easiest first. tier: 0 easy, 1 medium, 2 hard, 3 expert, 4 master, 5 extreme.
  const TECH = [
    ['last-cell', 'Last empty square', 0, lastCell],
    ['hidden-single-box', 'Hidden single in a box', 0, hiddenSingle(18, 27, 'hidden-single-box')],
    ['hidden-single-line', 'Hidden single in a line', 0, hiddenSingle(0, 18, 'hidden-single-line')],
    ['naked-single', 'Naked single', 1, nakedSingle],
    ['pointing', 'Pointing pair', 1, pointing],
    ['claiming', 'Box-line reduction', 1, claiming],
    ['naked-pair', 'Naked pair', 2, nakedSubset(2, 'naked-pair')],
    ['hidden-pair', 'Hidden pair', 2, hiddenSubset(2, 'hidden-pair')],
    ['naked-triple', 'Naked triple', 2, nakedSubset(3, 'naked-triple')],
    ['hidden-triple', 'Hidden triple', 2, hiddenSubset(3, 'hidden-triple')],
    ['x-wing', 'X-wing', 3, fish(2, 'x-wing')],
    ['skyscraper', 'Skyscraper', 3, skyscraper],
    ['xy-wing', 'XY-wing', 3, wing(false, 'xy-wing')],
    ['xyz-wing', 'XYZ-wing', 4, wing(true, 'xyz-wing')],
    ['swordfish', 'Swordfish', 4, fish(3, 'swordfish')],
    ['naked-quad', 'Naked quad', 4, nakedSubset(4, 'naked-quad')],
    ['unique-rectangle', 'Unique rectangle', 4, uniqueRectangle],
    ['chain', 'Alternating chain', 5, chain],
    ['contradiction', 'Contradiction test', 6, contradiction],
  ].map(([id, name, tier, find]) => ({ id, name, tier, find }));
  const byId = Object.fromEntries(TECH.map(t => [t.id, t]));

  function nextStep(s, maxTier = 9) {
    for (const t of TECH) { if (t.tier > maxTier) break; const r = t.find(s).next(); if (!r.done) return r.value; }
    return null;
  }
  // The shortest relevant list of steps that ends in a number being placed.
  function walkthrough(values) {
    const s = makeState(values), all = [];
    for (let i = 0; i < 200; i++) {
      const before = s.cand.slice(), step = nextStep(s);
      if (!step) return null;
      step.cand = before; all.push(step);
      if (step.place) break;
      apply(s, step);
    }
    const last = all[all.length - 1];
    if (!last.place) return null;
    const need = new Set(last.need.map(([c, d]) => c * 10 + d)), keep = [last];
    for (let i = all.length - 2; i >= 0; i--) {
      if (!all[i].elim.some(([c, d]) => need.has(c * 10 + d))) continue;
      keep.unshift(all[i]); for (const [c, d] of all[i].need) need.add(c * 10 + d);
    }
    // Show only candidates removed by the steps that were kept.
    const shown = makeState(values);
    for (const k of keep) { k.cand = shown.cand.slice(); for (const [c, d] of k.elim) shown.cand[c] &= ~bit(d); }
    return keep;
  }
  function grade(values, maxTier = 9) {
    const s = makeState(values), used = {}; let tier = 0;
    while (s.v.some(x => !x)) {
      const step = nextStep(s, maxTier);
      if (!step) return null;
      used[step.t] = (used[step.t] || 0) + 1; tier = Math.max(tier, byId[step.t].tier); apply(s, step);
    }
    return { tier, used, solution: s.v };
  }

  // ---------- Brute force: solution and uniqueness ----------
  function solve(values, limit = 1, rnd = null) {
    const v = Array.from(values, Number), R = new Array(27).fill(0), out = [];
    for (const c of ALL) if (v[c]) for (const u of unitsOf(c)) { if (R[u] & bit(v[c])) return []; R[u] |= bit(v[c]); }
    (function go() {
      let best = -1, bm = 0, bn = 10;
      for (const c of ALL) if (!v[c]) {
        const m = 511 & ~(R[row(c)] | R[9 + col(c)] | R[18 + box(c)]), n = count(m);
        if (n < bn) { bn = n; best = c; bm = m; if (n < 2) break; }
      }
      if (best < 0) { out.push(v.slice()); return; }
      const ds = digits(bm); if (rnd) ds.sort(() => rnd() - .5);
      for (const d of ds) {
        v[best] = d; for (const u of unitsOf(best)) R[u] |= bit(d);
        go();
        v[best] = 0; for (const u of unitsOf(best)) R[u] &= ~bit(d);
        if (out.length >= limit) return;
      }
    })();
    return out;
  }
  // Relabel digits and reorder rows/columns: looks like a new puzzle, same logic.
  function shuffle(p, rnd = Math.random) {
    const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const D = [0, ...mix([1, 2, 3, 4, 5, 6, 7, 8, 9])], order = () => mix([0, 1, 2]).flatMap(b => mix([0, 1, 2]).map(i => b * 3 + i));
    const r = order(), k = order(), flip = rnd() < .5;
    return ALL.map(c => { const a = r[row(c)], b = k[col(c)]; return D[+p[flip ? b * 9 + a : a * 9 + b]]; });
  }

  const api = { UNITS, PEERS, SEES, BOXES, TECH, byId, row, col, box, bit, digits, count, cellName, unitName, unitsOf, makeState, apply, nextStep, walkthrough, grade, solve, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sudoku = api;
})(typeof window !== 'undefined' ? window : globalThis);
