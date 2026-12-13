// 張郃 儁乂 (NPC, polearm class ./polearm.js): the 定軍山 duo partner — he rides back in from the eastern lines while
// 夏侯淵 fights on the summit. Built on 張遼's model def (./zhangliao.js) in his own colours — violet-black lacquer, a
// plum robe and cape, a lilac-white plume (his 長坂 look, story/changban.js OFF.zhanghe) — and his own boss profile.
import { DEF as BASE, C } from './zhangliao.js';
import { attacks as POLEARM } from './polearm.js';
import { named } from '../../actors/duel.js';

export const PAL = { iron: 0x28283a, ironD: 0x15151f, ironL: 0x40405c, lipB: 0x6a6680, navy: 0x4a2050, navyD: 0x2c1230, navyL: 0x6a2a6a,
  slate: 0x7a4a8a, slateL: 0x9a6aa8, plume: 0x2a1a34, plumeM: 0x8a78a8, plumeW: 0xd8d0f0 };
/** Run fn with 張遼's palette (his def's colour functions read C as they run) swapped for 張郃's. */
export const dressed = (fn) => (...args) => {
  const old = { ...C };
  Object.assign(C, PAL);
  try { return fn(...args); } finally { Object.assign(C, old); }
};
export const DEF = { ...BASE, build: dressed(BASE.build) };

export const BOSS = {
  tint: 0xe3a8ff,                                  // lilac
  attacks: named(POLEARM, { sweep: ['巧變迴槍', 'Shifting Sweep'], chop: ['伏嶺斷擊', 'Ridge Ambush'], charge: ['穿營直進', 'Camp Breaker'], leap: ['臨陣飛擊', 'Flying Strike'] }, [
    // four lines crossing on him, unblockable, his longest tell — stand on a diagonal
    { id: 'cross', clip: 'charge', windup: 52, active: 14, recover: 30, every: 7, dmg: 40, shape: 'rays', n: 4, w: 2.2, len: 9, range: [0, 8], weight: 1.5,
      unblockable: true, name: { zh: '十字連營', en: 'Crossed Lines' } },
  ]),
};
