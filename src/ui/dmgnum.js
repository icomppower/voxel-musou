// Damage numbers (officer duels 5). Officers only — boss actors and crowd officers, never grunts. White normally, gold
// while the boss is in 崩勢, the boss's tint during a counter. Hits within MERGE sf on one target merge into one number.
// A pool of POOL DOM nodes; render-only (reads the sim, jitter from vrng, never writes game state). ?nodmg hides them.
import * as THREE from 'three';
import { vrng } from '../core/rng.js';
import { on } from '../core/events.js';

export const DMGNUM = { pool: 24, merge: 6, life: 54 };
const GOLD = '#ffd75a', WHITE = '#ffffff';
const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

/** el: an empty container inside the HUD. Returns { update(W, H), live() }. */
export function createDmgNums(el, game, camera) {
  const off = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nodmg');
  el.innerHTML = '<i></i>'.repeat(DMGNUM.pool);
  const N = [...el.children].map((node) => ({ node, key: null, total: 0, f0: -1e9, fl: -1e9, x: 0, y: 0, z: 0, jx: 0, col: WHITE, big: false, shown: '' }));
  const prev = new Map(), v3 = new THREE.Vector3();
  const add = (key, dmg, x, y, z, col, big) => {
    if (off || !(dmg >= 1)) return;
    const f = game.frame;
    let n = N.find((m) => m.key === key && f - m.fl <= DMGNUM.merge && f - m.f0 < DMGNUM.life);
    if (n) { n.total += dmg; n.fl = f; n.x = x; n.y = y; n.z = z; if (col !== WHITE) n.col = col; n.big ||= big; return; }
    n = N[0]; for (const m of N) if (m.f0 < n.f0) n = m;                  // the oldest slot
    Object.assign(n, { key, total: dmg, f0: f, fl: f, x, y, z, jx: vrng.range(-0.6, 0.6), col, big });
  };
  on('actor:hit', (e) => add(`a:${e.key}`, e.dmg, e.x, e.y + 0.9, e.z, e.broken ? GOLD : e.counter ? css(e.tint) : WHITE, !!(e.broken || e.counter)));
  on('hit', (e) => {                                                       // crowd officers: the hit carries no amount → HP delta
    if (!e.officer || e.i < 0) return;
    const c = game.crowd, hp = Math.max(0, c.hp[e.i]);
    let p = prev.get(e.i); if (p == null || p <= hp) p = c.hpMax[e.i];
    prev.set(e.i, e.killed ? null : hp);
    add(`c:${e.i}`, p - hp, e.x, e.y + 1.0, e.z, WHITE, false);
  });
  return {
    reset() { prev.clear(); for (const n of N) { n.key = null; n.f0 = n.fl = -1e9; } },
    live: () => N.filter((n) => game.frame - n.f0 < DMGNUM.life).map((n) => ({ key: n.key, total: Math.round(n.total), col: n.col })),
    update(W, H) {
      const f = game.frame, rem = H / 72;
      for (const n of N) {
        const t = f - n.f0, s = n.node.style;
        if (t < 0 || t >= DMGNUM.life) { if (n.shown) { s.opacity = '0'; n.shown = ''; } continue; }
        v3.set(n.x, n.y + 0.022 * t, n.z).project(camera);
        if (v3.z >= 1) { s.opacity = '0'; n.shown = ''; continue; }
        const pop = 1 + 0.5 * Math.max(0, 1 - (f - n.fl) / 5), txt = String(Math.round(n.total));
        if (n.shown !== txt) { n.node.textContent = txt; n.shown = txt; }
        s.color = n.col; s.fontSize = `${(n.big ? 3.4 : 2.6) * rem}px`;
        s.opacity = Math.min(1, (DMGNUM.life - t) / 14).toFixed(2);
        s.transform = `translate(${((v3.x + 1) / 2 * W + n.jx * 3 * rem).toFixed(1)}px, ${((1 - v3.y) / 2 * H).toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      }
    },
  };
}
