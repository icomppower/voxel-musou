// Run: node checks/duel.mjs
// Officer duels gate (seeded, the real 60 Hz sim, inputs only): parry / guard timing per difficulty, unblockables,
// 崩勢 break, rays / ring against their analytic shapes, the two-boss attack token and pincers, tints vs army colours.
import assert from 'node:assert/strict';
import { boot, step, NO_INPUT, DIFFS, CHAPTERS, TRIALS, rng, events } from './lib/sim.mjs';
const { inAttack, strikeFrame, ACTOR } = await import('../src/actors/actors.js');
const { DUEL } = await import('../src/actors/duel.js');
const { NPCS } = await import('../src/chars/npc/index.js');
const { CHARS } = await import('../src/chars/index.js');
const { ARMIES } = await import('../src/crowd/armies.js');
const { makeRng } = await import('../src/core/rng.js');

const out = {};
const BREAK = (a) => (a.state === 'stagger' ? DUEL.breakK : 1);
/** An empty field, the hero and one boss `d` m ahead of him (squared up, past his intro). */
function duel(kit, { diff = 'normal', d = 3, char = 'zhaoyun', poise } = {}) {
  const B = boot({ mode: 'free', map: 'dingjun', char, diff, story: false, seed: 7 });
  const g = B.game, h = g.hero;
  const a = g.actors.spawn('b', { kit, role: 'boss', at: [h.x, h.z + d], poise });
  a.x = h.x; a.z = h.z + d; a.taunt = 0; a.cd = 1e9;            // he only swings when the check says so
  h.yaw = 0; g.cam.yaw = 0;
  return { ...B, g, h, a };
}
const hold = (pressed) => ({ mx: 0, my: 0, held: { guard: true }, pressed: { guard: !!pressed } });
/** Guard pressed `early` sf before the parry frame of the window (0 = the exact last-chance... see below), held on. */
function guardAt(T, id, lead) {
  // lead = sim frames between the press and the blow's first active frame, counted as the spec does: lead 1 = pressed
  // on the frame the blow comes out, lead N = the earliest frame of an N sf window
  const { g, h, a } = T;
  assert(g.actors.force('b', id), `${id}: no such attack`);
  const k = a.atk, strike = strikeFrame(k);
  let pressed = false, guard = 0, parry = 0;
  const offs = [events.on('guard', (e) => { if (e.boss) guard++; }), events.on('parry', () => { parry++; })];
  const hp0 = h.hp, poise0 = a.poise, musou0 = h.musou;
  for (let i = 0; i < 400 && a.atk === k; i++) {
    const now = !pressed && k.t === strike - lead;              // (k.t before this frame's actors.step)
    if (now) pressed = true;
    step(g, pressed ? hold(now) : NO_INPUT());
  }
  return { guard, parry, hpLost: hp0 - h.hp, poiseLost: poise0 - a.poise, musou: h.musou - musou0, parried: !!k.parried, k, strike, state: a.state };
}

// ---- 1 · parry on the exact frame vs 呂布's sweep; one frame outside → guard (20 % chip); the window per difficulty
const WINDOW = { easy: 12, normal: 9, hard: 6, chaos: 4 };
out.parry = {};
for (const d of DIFFS) {
  const N = d.parry;
  assert.equal(N, WINDOW[d.id], `${d.id}: parry window`);
  for (const lead of [1, N]) {                                   // both ends of the window parry
    const T = duel('lubu', { diff: d.id }), r = guardAt(T, 'sweep', lead);
    assert.equal(r.parry, 1, `${d.id}: guard pressed ${lead} sf before the blow must parry`);
    assert(r.parried && r.hpLost === 0, `${d.id}: a parry cancels the attack (hp lost ${r.hpLost})`);
    assert.equal(r.poiseLost, T.a.poiseMax * DUEL.parryPoise, `${d.id}: parry takes 50 % of max poise`);
    assert(Math.abs(r.musou - T.h.musouMax * DUEL.parryMusou) < 1e-9, `${d.id}: parry gives 10 % Musou`);
    T.off();
  }
  const T = duel('lubu', { diff: d.id }), r = guardAt(T, 'sweep', N + 1);   // 1 frame outside
  const chip = Math.round(Math.round(34 * d.dmg) * DUEL.chip);
  assert.equal(r.parry, 0, `${d.id}: ${N + 1} sf before the blow is outside the window`);
  assert.equal(r.guard, 1, `${d.id}: outside the window it is a guard, chip once`);
  assert.equal(r.hpLost, chip, `${d.id}: guard chip = 20 % of ${Math.round(34 * d.dmg)} on the first tick only (lost ${r.hpLost})`);
  assert.equal(r.poiseLost, 0);
  out.parry[d.id] = { window: N, chip, full: Math.round(34 * d.dmg) };
  T.off();
}
// the cancelled attack: no later tick, he is in recovery; the counter window is open for 40 sf at × 1.3
{
  const T = duel('lubu'), r = guardAt(T, 'sweep', 3), { g, a } = T;
  assert(r.parried && r.hpLost === 0);
  const T2 = duel('lubu'); T2.g.actors.force('b', 'sweep');
  const base = (() => { const hp = T2.a.hp; T2.g.actors.hurt(T2.a, 100, false, false); return hp - T2.a.hp; })();
  const hp = a.hp; g.actors.hurt(a, 100, false, false);
  assert.equal(base, 100); assert.equal(hp - a.hp, 100 * DUEL.counterK, 'counter × 1.3 after a parry');
  for (let i = 0; i < DUEL.counter + DUEL.parryStop + 2; i++) step(g, NO_INPUT());
  const hp2 = a.hp, k2 = BREAK(a); g.actors.hurt(a, 100, false, false);
  assert.equal(hp2 - a.hp, 100 * k2, 'the counter window closes after 40 sf');
  T.off(); T2.off();
}
// a leap is parried on its landing
{
  const T = duel('lubu', { d: 8 }), r = guardAt(T, 'leap', 2);
  assert.equal(r.parry, 1, 'a leap is parried on its landing'); assert.equal(r.hpLost, 0);
  T.off();
}

// ---- 2 · unblockable: guard and parry fail, a dodge clears it
out.unblockable = {};
for (const [kit, id] of [['lubu', 'storm'], ['caocao', 'wave'], ['zhangliao', 'six'], ['xiahouyuan', 'moon'], ['zhanghe', 'cross']]) {
  const dist = kit === 'xiahouyuan' ? 4 : 3;
  const T = duel(kit, { d: dist }), D = T.a.attacks.find((x) => x.id === id);
  assert(D.unblockable, `${kit}.${id} is the unblockable`);
  const normalMax = Math.max(...T.a.attacks.filter((x) => !x.unblockable).map((x) => x.windup));
  assert(D.windup >= normalMax + 20, `${kit}.${id}: wind-up ${D.windup} must be ≥ 20 sf over the normal attacks (${normalMax})`);
  assert.equal(T.a.attacks.filter((x) => x.unblockable).length, 1, `${kit}: one unblockable`);
  const r = guardAt(T, id, 2);                                    // inside every parry window: must fail
  assert.equal(r.parry, 0, `${kit}.${id}: parry must fail`); assert.equal(r.guard, 0, `${kit}.${id}: guard must fail`);
  assert(r.hpLost >= Math.round(D.dmg * T.g.diff.dmg), `${kit}.${id}: the blow lands through the guard (lost ${r.hpLost})`);
  T.off();
  // a dodge clears it: roll on the last frames of the wind-up — out of a rays lane sideways into the gap, else away
  const U = duel(kit, { d: dist }), { g, h, a } = U;
  g.actors.force('b', id);
  const k = a.atk, strike = strikeFrame(k), hp0 = h.hp, rays = D.shape === 'rays';
  // rays: the hero stands on spoke 0; roll at half a gap's angle (perpendicular enough to leave the lane)
  const dir = rays ? { mx: 1, my: 0 } : D.shape === 'ring' ? { mx: 0, my: 1 } : { mx: 0, my: -1 };
  for (let i = 0; i < 400 && a.atk === k; i++) {
    const roll = k.t >= strike - 4 && k.t <= strike + 30 && h.state !== 'dodge';
    step(g, { ...dir, held: {}, pressed: { dodge: roll } });
  }
  assert.equal(h.hp, hp0, `${kit}.${id}: a dodge must clear it (lost ${hp0 - h.hp})`);
  out.unblockable[`${kit}.${id}`] = { windup: D.windup, normalMax, through: r.hpLost };
  U.off();
}
// every boss kit: names on every attack, one rays-or-ring attack; at least one rays and one ring across the roster
{
  const kits = { lubu: CHARS.lubu.kit, caocao: NPCS.caocao.kit, zhangliao: NPCS.zhangliao.kit, xiahouyuan: NPCS.xiahouyuan.kit, zhanghe: NPCS.zhanghe.kit };
  const banned = ['赤霞關', '蒼風原', '紫雷天劫', '霜潮破陣', '八方烽火', '馳焰突刺', '格擋成功', '擋下大絕', '破綻'];
  const shapes = new Set(), names = new Set();
  for (const [id, K] of Object.entries(kits)) {
    assert(K.tint > 0, `${id}: kit.tint`);
    const fresh = K.bossAttacks.filter((x) => x.shape === 'rays' || x.shape === 'ring');
    assert.equal(fresh.length, 1, `${id}: one new rays / ring attack`);
    shapes.add(fresh[0].shape);
    for (const x of K.bossAttacks) {
      assert(x.name && [...x.name.zh].length === 4 && x.name.en, `${id}.${x.id}: a 4-character zh name + en`);
      assert(!banned.includes(x.name.zh) && !names.has(x.name.zh), `${id}.${x.id}: name must be original and unique`);
      names.add(x.name.zh);
    }
  }
  assert(shapes.has('rays') && shapes.has('ring'));
  out.names = names.size;
}

// ---- 3 · rays / ring: 1,000 random hero positions against the analytic shape (written independently of inAttack)
{
  const r = makeRng(20261213), TAU = Math.PI * 2;
  const analytic = (D, ox, oz, yaw, x, z) => {
    const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
    if (D.shape === 'ring') return d >= D.r0 && d <= D.r1;
    // rays: angle off the nearest spoke → along / across that spoke (spokes cannot overlap beyond the hub test below)
    const st = TAU / D.n, th = Math.atan2(dx, dz) - yaw;
    for (const j of [Math.round(th / st) - 1, Math.round(th / st), Math.round(th / st) + 1]) {
      const off = th - j * st, along = d * Math.cos(off), across = Math.abs(d * Math.sin(off));
      if (along >= 0 && along <= D.len && across <= D.w / 2) return true;
    }
    return false;
  };
  out.shapes = {};
  for (const [kit, id] of [['lubu', 'spokes'], ['zhangliao', 'six'], ['zhanghe', 'cross'], ['xiahouyuan', 'moon'], ['caocao', 'ring']]) {
    const K = kit === 'lubu' ? CHARS.lubu.kit : NPCS[kit].kit, D = K.bossAttacks.find((x) => x.id === id);
    const R = (D.len || D.r1) + 2;
    let inside = 0;
    for (let i = 0; i < 1000; i++) {
      const ox = r.range(-50, 50), oz = r.range(-50, 50), yaw = r.range(-Math.PI, Math.PI), x = ox + r.range(-R, R), z = oz + r.range(-R, R);
      const s = inAttack(D, ox, oz, yaw, x, z), e = analytic(D, ox, oz, yaw, x, z);
      assert.equal(s, e, `${kit}.${id}: sim and analytic shape disagree at (${(x - ox).toFixed(2)}, ${(z - oz).toFixed(2)}) yaw ${yaw.toFixed(2)}`);
      inside += s;
    }
    assert(inside > 60 && inside < 940, `${kit}.${id}: the sample must cover both sides (${inside} inside)`);
    out.shapes[`${kit}.${id}`] = `${D.shape} 1000/1000 match, ${inside} inside`;
  }
  // and in the sim: 200 hero positions per new shape, the blow lands exactly where the shape says
  for (const [kit, id] of [['lubu', 'spokes'], ['xiahouyuan', 'moon']]) {
    let hits = 0;
    for (let i = 0; i < 200; i++) {
      const T = duel(kit, { d: 3 }), { g, h, a } = T, D = a.attacks.find((x) => x.id === id), R = (D.len || D.r1) + 1.5;
      g.actors.force('b', id);
      const k = a.atk;
      h.x = a.x + r.range(-R, R); h.z = a.z + r.range(-R, R);
      // (kept clear of the boss's body: separate() would shoulder him out of place)
      if (Math.hypot(h.x - a.x, h.z - a.z) < 1.4) { T.off(); continue; }
      const px = h.x, pz = h.z, hp0 = h.hp;
      for (let n = 0; n < strikeFrame(k); n++) step(g, NO_INPUT());
      const want = inAttack(D, k.x, k.z, k.yaw, px, pz);
      assert.equal(h.hp < hp0, want, `${kit}.${id}: sim blow vs shape at (${(px - a.x).toFixed(2)}, ${(pz - a.z).toFixed(2)})`);
      hits += want; T.off();
    }
    out.shapes[`${kit}.${id} sim`] = `${hits} hits of 200 placements, all as the shape says`;
  }
}

// ---- tints: never an army colour of a map the boss fights on, never the unblockable red
{
  const hue = (hex) => { const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    return c === 0 ? 0 : (mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60; };
  const gap = (a, b) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };
  const num = (s) => parseInt(s.slice(1), 16);
  const tintOf = (kit) => (CHARS[kit] || NPCS[kit]).kit.tint;
  out.tints = {};
  for (const C of [...CHAPTERS, ...TRIALS]) for (const b of C.BEATS) for (const d of Object.values(b.actors || {})) {
    if (d.role !== 'boss') continue;
    const t = d.tint ?? tintOf(d.kit);
    for (const side of ['foe', 'ally']) {
      const army = ARMIES[C.CH.army[side]];
      assert(gap(t, num(army.ui)) >= 24, `${C.CH.id}: ${d.kit}'s tint is too close to ${army.name.en}'s colour (${gap(t, num(army.ui)).toFixed(0)}°)`);
    }
    assert(gap(t, 0xff1e14) >= 24, `${d.kit}: tint too close to the unblockable red`);
    out.tints[`${C.CH.id}:${d.kit}`] = `#${t.toString(16)}`;
  }
}

globalThis.__duelOut = out;
await import('./duel-2.mjs');
console.log(JSON.stringify(out, null, 1));
console.log('Officer duels: parry / guard windows, unblockables, 崩勢, rays / ring, attack token and pincers — passed');
