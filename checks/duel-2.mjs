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
