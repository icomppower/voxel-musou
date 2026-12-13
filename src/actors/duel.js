// Officer duels — shared data for the boss kits (sim-safe, no THREE): the warning hints per hitbox shape, the helper
// that puts a boss's own attack names on a weapon class's table, and the duel constants the sim (actors.js, hero/guard.js)
// and the HUD share. Attack names are authored in each boss kit next to its bossAttacks (4 characters zh + short en).
export const HINTS = {
  circle: { zh: '退出圈外', en: 'Back out of the circle' },
  lane: { zh: '橫移避開', en: 'Sidestep the lane' },
  leap: { zh: '離開落點', en: 'Leave the landing spot' },
  rays: { zh: '立於光隙之間', en: 'Stand between the spokes' },
  ring: { zh: '貼身即安', en: 'Stay close: inside is safe' },
};
export const UNBLOCK = { zh: '不可擋', en: 'UNBLOCKABLE', hint: { zh: '閃避或離開範圍', en: 'Dodge, or leave the area' } };

/** A weapon class's attack table under a boss's own names: names = { attackId: [zh, en] }; then his extra attacks. */
export const named = (base, names, extra = []) => [...base.map((a) => (names[a.id] ? { ...a, name: { zh: names[a.id][0], en: names[a.id][1] } } : { ...a })), ...extra];

export const DUEL = {
  guardSpeed: 0.4,          // move speed share while guarding
  chip: 0.2, push: 1.2,     // a guarded boss blow: damage share on its first tick, metres pushed back
  gruntPush: 0.35,          // a guarded soldier's blow: metres pushed back
  parryPoise: 0.5,          // a parry takes this share of the boss's max poise
  parryMusou: 0.1,          // … and gives this share of the Musou gauge
  parryStop: 6,             // hitstop sf
  counter: 40, counterK: 1.3,   // sf after a parry in which hits on that boss deal × counterK
  breakT: 120, breakK: 1.5,     // 崩勢: sf a poise break lasts, damage × while it does
  poiseK: 1.12,                  // × every boss's poise (balance: keeps the time-to-kill without parries where it was, see checks)
  stalk: [6, 9],            // m: the boss without the attack token keeps this far off the hero
  handover: [30, 60],       // sf after one boss's recovery before the other may take the token
  pincer: 20 * 60, pincerWind: 10, pincerTiers: ['hard', 'chaos'],   // 上級 / 修羅 only: sf between pincers, extra wind-up sf
};
