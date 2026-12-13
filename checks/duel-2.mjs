// Officer duels gate, part 2 (imported by duel.mjs): 崩勢 break, the two-boss attack token and pincers.
import assert from 'node:assert/strict';
import { boot, step, NO_INPUT, DIFFS } from './lib/sim.mjs';
const { DUEL } = await import('../src/actors/duel.js');
const out = globalThis.__duelOut;

// ---- 崩勢: poise to 0 → 120 sf at × 1.5, then the poise refills and the multiplier is gone
{
  const B = boot({ mode: 'free', map: 'dingjun', story: false, seed: 3 }), g = B.game, h = g.hero;
  const a = g.actors.spawn('b', { kit: 'lubu', role: 'boss', at: [h.x, h.z + 12] });
  a.taunt = 0; a.cd = 1e9; h.iframes = 1e9;
  const hit = (n) => { const hp = a.hp; g.actors.hurt(a, n, false, false); return hp - a.hp; };
  assert.equal(hit(100), 100, 'before the break: × 1');
  let broke = 0; const { events } = await import('./lib/sim.mjs'); events.on('actor:break', () => { broke++; });
  g.actors.hurt(a, a.poise, false, false);                         // the rest of his poise
  assert.equal(a.state, 'stagger'); assert.equal(broke, 1); assert.equal(a.poise, 0, 'the poise bar is empty through the break');
  let frames = 0, mult = [];
  while (a.state === 'stagger' && frames < 1000) { if (frames % 30 === 0) mult.push(hit(100) / 100); step(g, NO_INPUT()); frames++; }
  assert.equal(frames, DUEL.breakT, `崩勢 lasts ${DUEL.breakT} sf (got ${frames})`);
  assert.equal(DUEL.breakT, 120); assert.equal(DUEL.breakK, 1.5);
  assert(mult.length >= 4 && mult.every((m) => m === 1.5), `× 1.5 throughout the break (${mult})`);
  assert.equal(a.poise, a.poiseMax, 'poise refills when the break ends');
  assert.equal(hit(100), 100, 'after the break: × 1');
  out.break = { frames, mult: 1.5, refill: `${a.poise}/${a.poiseMax}` };
  B.off();
}

// ---- two officers: the attack token (never both in wind-up / active outside a pincer), stalking at 6-9 m, pincers on
// 上級 / 修羅 only (each leaves a safe spot), the survivor enrages when his partner falls
{
  const { inAttack, strikeFrame } = await import('../src/actors/actors.js');
  const { events } = await import('./lib/sim.mjs');
  out.duo = {};
  for (const [pair, diff] of [[['xiahouyuan', 'zhanghe'], 'easy'], [['xiahouyuan', 'zhanghe'], 'normal'], [['xiahouyuan', 'zhanghe'], 'hard'], [['lubu', 'caocao'], 'chaos'], [['zhangliao', 'lubu'], 'hard']]) {
    const B = boot({ mode: 'free', map: 'dingjun', story: false, seed: 11, diff }), g = B.game, h = g.hero, A = g.actors;
    const [p, q] = pair.map((kit, n) => A.spawn(`duo${n}`, { kit, role: 'boss', at: [h.x + (n ? 6 : -6), h.z + 12], hp: 1e7 }));
    let pincers = 0; events.on('actor:pincer', () => { if (g === B.game && !B.done) pincers++; });
    const live = (a) => a.atk && a.atk.t <= a.atk.w + a.atk.a;         // in wind-up / active
    const n = { [p.key]: 0, [q.key]: 0 }, seq = {}, stalk = [], safe = [];
    let both = 0, pincerFrames = 0;
    for (let f = 0; f < 10000; f++) {
      h.iframes = 1e9; h.hp = h.hpMax;
      // the hero walks a slow figure so the bosses have to move with him
      step(g, { mx: Math.sin(f / 240) * 0.25, my: Math.cos(f / 410) * 0.2, held: {}, pressed: {} });
      for (const a of [p, q]) if (a.atk && seq[a.key] !== a.atk.seq) {
        seq[a.key] = a.atk.seq; n[a.key]++;
        if (a.atk.pincer && a === A.tok.who) {                         // (once per pincer, on the lane boss) a safe spot within 9 m of the hero
          const ks = [p.atk, q.atk]; let ok = false;
          for (let i = 0; i < 400 && !ok; i++) {
            const r = 9 * Math.sqrt((i + 0.5) / 400), th = i * 2.399963, x = h.x + Math.cos(th) * r, z = h.z + Math.sin(th) * r;
            ok = ks.every((k) => !inAttack(k.A, k.x, k.z, k.yaw, x, z));
          }
          safe.push(ok);
        }
      }
      if (live(p) && live(q)) { if (p.atk.pincer && q.atk.pincer) pincerFrames++; else both++; }
      const s = A.tok.who === p ? q : A.tok.who === q ? p : null;
      if (s && s.state !== 'attack' && s.state !== 'stagger' && !live(p) && !live(q) && f > 600) stalk.push(Math.hypot(s.x - h.x, s.z - h.z));
    }
    B.done = true;
    const tier = diff === 'hard' || diff === 'chaos';
    assert.equal(both, 0, `${pair} ${diff}: both bosses in wind-up / active outside a pincer for ${both} sf`);
    assert(n[p.key] >= 10 && n[q.key] >= 10, `${pair} ${diff}: both must get their turns (${JSON.stringify(n)})`);
    assert.equal(A.tok.pincers, pincers);
    if (tier) { assert(pincers >= 4 && pincers <= 9, `${pair} ${diff}: about one pincer per 20 s (${pincers} in 10,000 sf)`); assert(safe.length === pincers && safe.every(Boolean), `${pair} ${diff}: every pincer leaves a safe spot`); }
    else assert.equal(pincers, 0, `${pair} ${diff}: pincers only on 上級 / 修羅`);
    stalk.sort((a, b) => a - b);
    const med = stalk[stalk.length >> 1], inBand = stalk.filter((d) => d >= 5 && d <= 10).length / stalk.length;
    assert(med >= 5.5 && med <= 9.5 && inBand > 0.7, `${pair} ${diff}: the waiting boss stalks at 6-9 m (median ${med?.toFixed(1)}, ${(inBand * 100).toFixed(0)} % in 5-10 m)`);
    out.duo[`${pair.join('+')} ${diff}`] = { attacks: n, overlapOutsidePincer: both, pincers, pincerFrames, stalkMedian: +med.toFixed(1), stalkInBand: +inBand.toFixed(2) };
    // one falls → the other enrages at once
    assert(!q.enraged && !A.raged(q));
    A.hurt(p, p.hp, true, false);
    assert(p.dead && q.enraged && A.raged(q), `${pair}: the survivor enrages when his partner falls`);
    B.off();
  }
  // a single boss never holds a token conversation: no pincer, no stalking
  const B = boot({ mode: 'free', map: 'dingjun', story: false, seed: 5, diff: 'chaos' }), g = B.game;
  g.actors.spawn('solo', { kit: 'lubu', role: 'boss', at: [g.hero.x, g.hero.z + 8], hp: 1e7 });
  for (let f = 0; f < 3000; f++) { g.hero.iframes = 1e9; step(g, NO_INPUT()); }
  assert.equal(g.actors.tok.pincers, 0); B.off();
}

// ---- damage numbers: officers only (never grunts), merge within 6 sf on one target, white / gold (崩勢) / tint (counter)
{
  const { createDmgNums, DMGNUM } = await import('../src/ui/dmgnum.js');
  const THREE = await import('three');
  const mk = () => ({ style: {}, textContent: '' });
  const el = { children: [], set innerHTML(v) { this.children = Array.from({ length: v.split('<i>').length - 1 }, mk); } };
  const B = boot({ mode: 'story', ch: 'hulao', char: 'guanyu', seed: 2 }), g = B.game, h = g.hero, c = g.crowd;
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500); cam.position.set(h.x, 12, h.z - 14); cam.lookAt(h.x, 1, h.z); cam.updateMatrixWorld();
  const D = createDmgNums(el, g, cam);
  assert.equal(el.children.length, 24); assert.equal(DMGNUM.merge, 6);
  // grunts: 600 sf of the hero swinging into the crowd → kills, no numbers
  h.iframes = 1e9;
  const k0 = h.kos;
  for (let f = 0; f < 2400; f++) { h.iframes = 1e9; step(g, { mx: 0, my: f % 120 < 60 ? 1 : 0, held: {}, pressed: { attack: f % 14 === 0 } }); }
  assert(h.kos > k0, 'the bot must have hit grunts'); assert.equal(D.live().length, 0, 'grunts never show a number');
  // a boss: two hits 6 sf apart merge, a third 7 sf later is a new number; colours
  const a = g.actors.spawn('b', { kit: 'lubu', role: 'boss', at: [h.x, h.z + 6], hp: 1e6 }); a.cd = 1e9; a.taunt = 0;
  g.actors.hurt(a, 40, false, false); for (let i = 0; i < 6; i++) step(g, NO_INPUT()); g.actors.hurt(a, 25, false, false);
  let L = D.live(); assert.equal(L.length, 1); assert.equal(L[0].total, 65, 'hits within 6 sf merge'); assert.equal(L[0].col, '#ffffff');
  for (let i = 0; i < 7; i++) step(g, NO_INPUT()); g.actors.hurt(a, 10, false, false);
  L = D.live(); assert.equal(L.length, 2, '7 sf later: a new number');
  const drain = () => { for (let i = 0; i < 600 && D.live().length; i++) step(g, NO_INPUT()); assert.equal(D.live().length, 0); };
  drain();
  a.counterT = 20; g.actors.hurt(a, 100, false, false);
  L = D.live(); assert.equal(L.length, 1); assert.equal(L[0].total, 130); assert.equal(L[0].col, `#${a.tint.toString(16)}`, 'the boss tint during a counter');
  drain(); a.counterT = 0;
  g.actors.hurt(a, a.poise, false, false); for (let i = 0; i < 20; i++) step(g, NO_INPUT()); g.actors.hurt(a, 100, false, false);
  L = D.live(); assert.equal(L.at(-1).total, 150); assert.equal(L.at(-1).col, '#ffd75a', 'gold during 崩勢');
  // the pool never grows; update() writes only to its own nodes
  for (let i = 0; i < 400; i++) { g.actors.hurt(a, 5, false, false); step(g, NO_INPUT()); if (i % 3 === 0) step(g, NO_INPUT()); for (let j = 0; j < 7 * (i % 2); j++) step(g, NO_INPUT()); }
  D.update(1280, 720); assert.equal(el.children.length, 24); assert(D.live().length <= 24);
  out.dmgnum = { pool: el.children.length, merge: DMGNUM.merge, grunts: 0 };
  B.off();
}
