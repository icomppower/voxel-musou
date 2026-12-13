// Guard · parry · counter (sim, deterministic) — the hero's answer to a boss's telegraph (officer duels).
//   Guard: hold `guard` (input.js: U / pad L1). Entered from idle / run / an N-string's recovery only (and held through);
//     DUEL.guardSpeed × run speed, facing locked on the nearest boss, no attacks; a dodge rolls out of it.
//   · a soldier's / crowd officer's blow from the front 180° → no damage, a small push (hero.hurt → guardBlow)
//   · a boss blow (actors.js blow() → guardBoss) → DUEL.chip of its damage on the attack's first tick and a DUEL.push m
//     shove, no flinch; later ticks of the same attack are blocked for free
//   Parry: the guard was pressed within game.diff.parry sim frames before the blow's first active frame (a leap: its
//     landing) → the rest of the attack is cancelled (the boss drops into its recovery), his poise − DUEL.parryPoise ×
//     max, Musou gauge + DUEL.parryMusou, DUEL.parryStop sf of hitstop, `parry` event; for DUEL.counter sf the hero's
//     hits on that boss deal × DUEL.counterK (actors.js hurt).
//   Unblockable (attack.unblockable): guard and parry both fail — dodge it or leave the area.
// h.guardAge counts the hero's own steps since the press that raised the guard (1 on that step); hitstop freezes it
// together with the boss's attack clock, so the window is exact in sim frames.
// Events: guard { x, y, z, boss, dmg } · parry { key, x, y, z, tint }.
import { stickDir, turnToward, startDodge, setState, LOCO } from './locomotion.js';
import { sampleClip, CH } from './rig.js';
import { clampWalk } from '../world/map.js';
import { wrap } from '../crowd/crowd.js';
import { emit } from '../core/events.js';
import { DUEL } from '../actors/duel.js';

/** May the guard come up this frame? */
function canGuard(h) {
  if (!h.grounded || h.dead) return false;
  if (h.state === 'guard' || h.state === 'idle' || h.state === 'run') return true;
  const m = h.state === 'attack' && h.move && h.kit.moves[h.move];
  // an N-string's recovery: a light move lets go once its last strike is through (N6 and the charges are a commitment)
  return !!m && h.move[0] === 'n' && !m.armor && !m.air && m.hits.every(({ f }) => h.moveT > f[1]);
}

/** One sim step of the guard. Returns true while the hero is guarding (combo / locomotion must not run this frame). */
export function stepGuard(h, inp, game) {
  const held = !!inp.held?.guard, pressed = !!inp.pressed?.guard;
  // the parry clock: sim frames since the press, while it stays held (a press made mid-swing still counts from the press)
  h.guardAge = pressed ? 1 : held ? h.guardAge + 1 : 1e6;
  if (!(held || pressed) || !canGuard(h)) {
    if (h.state === 'guard') setState(h, 'idle');
    return false;
  }
  if (h.state !== 'guard') {
    h.move = null; h.buf = null; h.runT = 0;
    setState(h, 'guard');
    const a = game.actors.nearestFoe(h.x, h.z, 14);
    if (a) h.yaw = Math.atan2(a.x - h.x, a.z - h.z);             // squares up to the nearest boss
    emit('guard:up', { x: h.x, y: h.y, z: h.z });
  }
  h.buf = null;                                                   // no attacks out of a held guard
  if (h.dodgeBuf) { h.dodgeBuf = 0; h.guardAge = 1e6; startDodge(h, inp, game.cam.yaw); return true; }
  const [dx, dz, mag] = stickDir(inp, game.cam.yaw), sp = LOCO.runSpeed * DUEL.guardSpeed * mag;
  h.vx = dx * sp; h.vz = dz * sp; h.speed = sp;
  const a = game.actors.nearestFoe(h.x, h.z, 14);
  if (a) turnToward(h, Math.atan2(a.x - h.x, a.z - h.z), 0.2);   // strafes: the shield side stays on him
  else if (mag) turnToward(h, Math.atan2(dx, dz), 0.12);
  return true;
}

const front = (h, fromX, fromZ) => Math.abs(wrap(Math.atan2(fromX - h.x, fromZ - h.z) - h.yaw)) <= Math.PI / 2;
function shove(h, fromX, fromZ, d) {
  const dx = h.x - fromX, dz = h.z - fromZ, l = Math.hypot(dx, dz) || 1;
  [h.x, h.z] = clampWalk(h.x + dx / l * d, h.z + dz / l * d);
}

/** A soldier's / crowd officer's blow on a guarding hero (hero.hurt): true = blocked. */
export function guardBlow(h, fromX, fromZ) {
  if (h.state !== 'guard' || !front(h, fromX, fromZ)) return false;
  shove(h, fromX, fromZ, DUEL.gruntPush);
  h.guards++;
  emit('guard', { x: h.x, y: h.y + 1.2, z: h.z, boss: false, dmg: 0 });
  return true;
}

/** Boss a's attack k (table entry D) is about to land `dmg` on the hero from (ox, oz) (actors.js blow()).
 *  → 'parry' (the caller cancels the attack) | 'guard' (blocked: chip on the first tick) | null (it lands: hero.hurt). */
export function guardBoss(h, game, a, k, D, dmg, ox, oz) {
  if (h.state !== 'guard' || D.unblockable || h.dead) return null;
  if (!front(h, ox, oz)) return null;
  if (!k.guarded && h.guardAge <= game.diff.parry) {
    h.musou = Math.min(h.musouMax, h.musou + h.musouMax * DUEL.parryMusou);
    h.iframes = Math.max(h.iframes, 12);
    h.parries++;
    game.hitstop = Math.max(game.hitstop, DUEL.parryStop);
    emit('parry', { key: a.key, x: h.x, y: h.y + 1.2, z: h.z, tint: a.tint });
    return 'parry';
  }
  if (!k.guarded) {                                               // first tick: chip + shove, no flinch
    k.guarded = true;
    const chip = Math.round(dmg / h.defK * DUEL.chip);
    h.hp = Math.max(1, h.hp - chip);                              // chip never kills
    shove(h, ox, oz, DUEL.push);
    h.guards++;
    emit('hero:hurt', { dmg: chip, hp: h.hp, x: h.x, y: h.y + 1.2, z: h.z, armored: true, guard: true });
    emit('guard', { x: h.x, y: h.y + 1.2, z: h.z, boss: true, dmg: chip });
  }
  return 'guard';
}

/** The guard pose: the kit's own `guard` clip, else its idle braced lower with the weapon brought up across the body. */
export function guardPose(K, t, out) {
  if (K.clips.guard) return sampleClip(K.clips.guard, t, out);
  sampleClip(K.clips.idle, 0, out);
  out[CH.hips + 1] -= 0.09; out[CH.hips + 2] -= 0.03; out[CH.spine] += 9; out[CH.chest] += 5;
  out[CH.spear] += 0.12; out[CH.spear + 1] += 0.14; out[CH.spear + 2] += 0.24; out[CH.spear + 3] += 42; out[CH.spear + 4] = Math.max(out[CH.spear + 4], 38);
  return out;
}
