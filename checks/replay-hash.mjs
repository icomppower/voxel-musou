// Run: node checks/replay-hash.mjs [--record]
// Seam gate: the state hash at frame 3600 of recorded input logs (checks/replay/*.json) must not move when a frozen
// engine file is touched. --record plays the scripted bot, writes the logs and the hashes; without it the logs are
// replayed and compared with the recorded hashes.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { boot, step, stateHash, ST } from './lib/sim.mjs';

const DIR = new URL('./replay/', import.meta.url);
const CASES = [
  { id: 'story-dingjun-zhaoyun', mode: 'story', ch: 'dingjun', char: 'zhaoyun' },
  { id: 'story-dingjun-huangzhong', mode: 'story', ch: 'dingjun', char: 'huangzhong' },
  { id: 'trial-gauntlet-zhangfei', mode: 'trial', ch: 'gauntlet', char: 'zhangfei' },
  { id: 'free-hulao-lubu-chaos', mode: 'free', map: 'hulao', char: 'lubu', diff: 'chaos' },
];
const FRAMES = 3600;

/** Scripted input: run at the nearest foe, mash N-N-N-C, a dodge and a jump now and then, Musou when ready. */
function bot(game) {
  const h = game.hero, c = game.crowd, f = game.frame;
  let tx = h.x, tz = h.z + 30, best = 1e9;
  for (let j = 0; j < c.N; j++) if (c.st[j] !== ST.OFF && c.st[j] !== ST.DEAD) {
    const d = (c.x[j] - h.x) ** 2 + (c.z[j] - h.z) ** 2;
    if (d < best) { best = d; tx = c.x[j]; tz = c.z[j]; }
  }
  const a = game.actors.nearestFoe(h.x, h.z, 60);
  if (a) { tx = a.x; tz = a.z; best = (a.x - h.x) ** 2 + (a.z - h.z) ** 2; }
  game.cam.yaw = Math.atan2(tx - h.x, tz - h.z);
  const near = best < 16, press = near && f % 5 === 0;
  return { mx: f % 240 < 12 ? 1 : 0, my: near ? 0 : 1, held: {}, pressed: { attack: press && h.move !== 'n3', charge: press && h.move === 'n3',
    dodge: f % 173 === 0, jump: f % 311 === 0, musou: f % 5 === 0 && near && game.musou.ready() } };
}
const pack = (i) => [+i.mx.toFixed(3), +i.my.toFixed(3), +game_yaw.toFixed(6), Object.keys(i.pressed).filter((k) => i.pressed[k]).join(',')];
let game_yaw = 0;

const record = process.argv.includes('--record');
if (record) mkdirSync(DIR, { recursive: true });
const hashes = record ? {} : JSON.parse(readFileSync(new URL('hashes.json', DIR)));
for (const K of CASES) {
  const B = boot(K), game = B.game, file = new URL(`${K.id}.json`, DIR);
  const log = record ? [] : JSON.parse(readFileSync(file));
  for (let f = 0; f < FRAMES; f++) {
    let inp;
    if (record) { inp = bot(game); game_yaw = game.cam.yaw; const p = pack(inp); log.push(p); }
    const [mx, my, yaw, pr] = log[f];
    game.cam.yaw = yaw;
    inp = { mx, my, held: {}, pressed: Object.fromEntries(pr ? pr.split(',').map((k) => [k, true]) : []) };
    step(game, inp);
  }
  const hash = stateHash(game);
  B.off();
  if (record) { writeFileSync(file, JSON.stringify(log)); hashes[K.id] = hash; console.log(`recorded ${K.id}: ${hash} (kos ${game.hero.kos}, hp ${game.hero.hp})`); }
  else { assert.equal(hash, hashes[K.id], `${K.id}: state hash at frame ${FRAMES} moved`); console.log(`${K.id}: ${hash} == recorded`); }
}
if (record) writeFileSync(new URL('hashes.json', DIR), JSON.stringify(hashes, null, 1));
console.log(record ? 'Replay logs recorded' : `Replay: ${CASES.length} logs, state hash at frame ${FRAMES} unchanged — passed`);
