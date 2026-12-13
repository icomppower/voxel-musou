// Bot answers to a boss telegraph, shared by checks/trials-bot.mjs and checks/campaign-walk.mjs (inputs only).
//   const policy = bossPolicy({ dodge, parry });  policy(game, inp, boss, steer)   — edits inp in place
// dodge: roll out of the shape over the last 18 sf of the wind-up (a leap: before the landing) and through the active
//   phase — sideways out of a lane, away from a disc. parry: tap guard on the last frame before the first active one
//   (a leap: its landing), hold it otherwise while the shape covers the hero; an unblockable is rolled instead.
// steer(wx, wz): set the stick to a world direction.
export function bossPolicy({ dodge = false, parry = false } = {}) {
  let wasHeld = false;
  return (game, inp, boss, steer) => {
    const h = game.hero;
    let threat = null;
    for (const b of game.actors.list) { const k = b.atk; if (b.isFoe && k && k.t <= k.w + k.a && (!threat || strikeIn(k) < strikeIn(threat.atk))) threat = b; }
    // --parry: within reach of a boss the bot ends its strings without the charge finisher (armoured, it commits past
    // any wind-up; a guard comes up from a light move once its last strike is through)
    if (parry && inp.pressed.charge) for (const b of game.actors.list) if (b.isFoe && !b.dead && b.mode === 'join' && Math.hypot(b.x - h.x, b.z - h.z) < 9) { inp.pressed.charge = false; break; }
    const a = threat?.atk;
    if (!a || h.state === 'musou') { wasHeld = false; return; }
    const D = a.A, left = strikeIn(a);                         // sf until the blow's first active frame (≤ 0: it is out)
    const roll = dodge || (parry && D.unblockable);
    if (parry && !D.unblockable && left > 0) {
      // release one frame, press on the parry frame: the press lands inside every tier's window (≥ 4 sf)
      const tap = left === 1, hold = left > 2;   // guard up through the wind-up (it drops the buffered swing)
      inp.held.guard = hold || tap; inp.pressed.guard = (hold && !wasHeld) || tap;
      wasHeld = inp.held.guard;
      // stop swinging 40 sf out: a guard only comes up from idle / run / an N-string's recovery
      inp.pressed.attack = inp.pressed.charge = inp.pressed.jump = false;
      return;
    }
    wasHeld = false;
    if (roll && left <= 18) {
      if (D.shape === 'lane') steer(Math.cos(a.yaw), -Math.sin(a.yaw));
      else if (D.shape === 'ring') { const l = Math.hypot(threat.x - h.x, threat.z - h.z) || 1; steer((threat.x - h.x) / l, (threat.z - h.z) / l); }
      else { const ox = D.shape === 'leap' ? a.tx : a.x, oz = D.shape === 'leap' ? a.tz : a.z, l = Math.hypot(h.x - ox, h.z - oz) || 1; steer((h.x - ox) / l, (h.z - oz) / l); }
      inp.pressed.dodge = game.frame % 4 === 0; inp.pressed.attack = inp.pressed.charge = false;
    }
  };
}
/** Sim frames until attack k's first active frame (a leap: its landing). */
export const strikeIn = (k) => (k.A.shape === 'leap' ? k.w + k.a : k.w + 1) - k.t;
