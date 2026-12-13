// Headless battle for the checks: the real 60 Hz sim modules (hero, combat, crowd, actors, pickups, musou, story), no
// renderer. boot() mirrors main.js startBattle; step() mirrors its step() (camera yaw is the caller's: game.cam.yaw).
import { registerHooks } from 'node:module';
registerHooks({ resolve(id, context, next) {
  return id === 'three' ? { url: new URL('../../vendor/three/three.module.js', import.meta.url).href, shortCircuit: true } : next(id, context);
} });
const [world, { MAPS, HOME }, { CHAPTERS, chapter }, { TRIALS }, { CHARS }, { createHero }, { createCrowd, ST }, { createActors, ACTOR }, { createPickups },
  { createCombat }, { createStory }, { armyPair }, { DIFFS }, { rng }, events] = await Promise.all([
  import('../../src/world/map.js'), import('../../src/world/maps/index.js'), import('../../src/story/chapters.js'), import('../../src/story/trials.js'),
  import('../../src/chars/index.js'), import('../../src/hero/hero.js'), import('../../src/crowd/crowd.js'), import('../../src/actors/actors.js'),
  import('../../src/actors/pickups.js'), import('../../src/combat/combat.js'), import('../../src/story/index.js'), import('../../src/crowd/armies.js'),
  import('../../src/core/difficulty.js'), import('../../src/core/rng.js'), import('../../src/core/events.js'),
]);
export { world, MAPS, CHAPTERS, TRIALS, CHARS, ST, ACTOR, DIFFS, rng, events, chapter };

export const NO_INPUT = () => ({ mx: 0, my: 0, held: {}, pressed: {} });

/** { mode: 'story' | 'trial' | 'free', ch, map (free), char, diff (id), seed, enemies, story (false: no director, an
 *  empty field), duo (free) } → { game, off, end() } — off() drops the event subscriptions the battle made. */
export function boot({ mode = 'free', ch, map, char = 'zhaoyun', diff = 'normal', seed = 1, enemies = 300, story = true, duo } = {}) {
  const C = mode === 'free' ? null : chapter(ch);
  const mapId = C ? C.CH.map : map || HOME;
  world.loadMap(MAPS[mapId]); rng.seed(seed);
  const start = { ...world.spawnPoint(mode), ...C?.CH.start };
  const game = { mode, frame: 0, freeze: 0, hitstop: 0, cam: { yaw: start.yaw || 0 }, diff: DIFFS.find((d) => d.id === diff),
    army: armyPair(C ? C.CH.army : CHAPTERS.find((m) => m.CH.map === mapId)?.CH.army) };
  let end = null;
  const [, off] = events.collect(() => {
    game.hero = createHero(game); game.hero.reset({ ...start, char: CHARS[char] });
    game.crowd = createCrowd(game, enemies); game.crowd.reset();
    game.actors = createActors(game); game.combat = createCombat(game); game.combat.reset();
    game.pickups = createPickups(game); game.pickups.reset();
    game.musou = game.hero.kit.createMusou(game); game.musou.reset();
    game.story = createStory(game);
    if (story) game.story.reset({ mode, char, ch: C?.CH.id, duo });
    else { game.hero.atkK = game.hero.defK = 1; game.story.step = () => {}; }
    events.on('story:end', (e) => { end = e; });
  });
  return { game, off, C, end: () => end };
}

export function step(game, inp) {
  game.hero.step(inp);
  game.combat.step(); game.crowd.step(); game.actors.step(); game.pickups.step(); game.musou.step(); game.story.step();
  game.frame++;
}

/** FNV-1a over the sim state that matters: hero, every live crowd slot, every actor, the sim rng's next draw. */
export function stateHash(game) {
  let h = 0x811c9dc5;
  const buf = new Float64Array(1), u8 = new Uint8Array(buf.buffer);
  const put = (v) => { buf[0] = +v || 0; for (let i = 0; i < 8; i++) { h ^= u8[i]; h = Math.imul(h, 0x01000193) >>> 0; } };
  const H = game.hero, c = game.crowd;
  for (const k of ['x', 'y', 'z', 'yaw', 'hp', 'musou', 'kos', 'combo', 'stateT', 'moveT', 'iframes']) put(H[k]);
  for (const ch of String(H.state) + String(H.move)) put(ch.charCodeAt(0));
  for (let i = 0; i < c.T; i++) { put(c.st[i]); if (c.st[i] !== ST.OFF) { put(c.x[i]); put(c.z[i]); put(c.y[i]); put(c.hp[i]); put(c.stT[i]); } }
  for (const a of game.actors.list) { for (const k of ['x', 'y', 'z', 'yaw', 'hp', 'poise', 'stT', 'pause', 'cd']) put(a[k]); for (const ch of a.state) put(ch.charCodeAt(0)); }
  const s = rng.next(); put(s);
  return h.toString(16).padStart(8, '0');
}
