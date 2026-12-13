// Run: PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core/index.mjs node bench/duel-shots.mjs [scene ...]
// Officer-duel bench: boots the real page headless (?debug: the sim is stepped by hand, so every shot is the same sim
// frame on every run), stages each scene and writes bench/duel/<scene>.png, plus <scene>.json with the numbers read
// off the sim and the DOM (asserts below). Scenes: see SCENES.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = fileURLToPath(new URL('./duel/', import.meta.url)), PORT = 8791;
mkdirSync(OUT, { recursive: true });
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp',
  svg: 'image/svg+xml', css: 'text/css', woff2: 'font/woff2', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\]|\.\.)+/, '');
    const body = await readFile(join(ROOT, path || 'index.html'));
    res.writeHead(200, { 'content-type': MIME[extname(path).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(PORT, '127.0.0.1');
server.kill = () => server.close();

// page-side helpers (run inside the page)
const lib = () => {
  const D = window.__duel, g = D.game;
  window.B = {
    idle: { mx: 0, my: 0, orbit: 0, tilt: 0, pressed: {}, held: {} },
    next: null,
    steps(n, inp) { for (let i = 0; i < n; i++) { D.inp = () => ({ ...B.idle, pressed: {}, held: {}, ...(typeof inp === 'function' ? inp(i) : inp || {}) }); D.step(); } D.inp = () => B.idle; },
    /** Put boss `key` d metres ahead of the hero (side: metres to his left), both squared up, crowd cleared off the spot. */
    place(key, d = 5, side = 0) { const a = g.actors.get(key), h = g.hero; a.x = h.x + side; a.z = h.z + d; a.yaw = Math.atan2(h.x - a.x, h.z - a.z); a.taunt = 0; a.cd = 9999; a.pause = 0; h.yaw = 0; return a; },
    clear() { const c = g.crowd; for (let i = 0; i < c.T; i++) c.st[i] = 0; },
    cam(yaw = 0, tilt = 0.5) { g.cam.reset(yaw); g.cam.tilt = tilt; },
    info() { return { frame: g.frame, hero: { hp: g.hero.hp, state: g.hero.state, musou: +g.hero.musou.toFixed(1) },
      bosses: g.actors.list.filter((a) => a.isFoe).map((a) => ({ key: a.key, hp: a.hp, poise: +a.poise.toFixed(0), state: a.state, atk: a.atk && { id: a.atk.A.id, t: a.atk.t, w: a.atk.w } })),
      warn: [...document.querySelectorAll('#hud .h-warn .w')].filter((e) => e.style.display !== 'none').map((e) => e.innerText.replace(/\s+/g, ' ')),
      warnOn: getComputedStyle(document.querySelector('#hud .h-warn')).opacity, bars: [...document.querySelectorAll('#hud .h-boss')].filter((e) => e.style.display !== 'none').map((e) => ({ name: e.querySelector('b').textContent, tint: e.style.getPropertyValue('--tint'), broken: e.classList.contains('broken'), rage: e.classList.contains('rage') })),
      parry: document.querySelector('#hud .h-parry')?.style.opacity, dmg: [...document.querySelectorAll('#hud .h-dmg i')].filter((e) => e.style.opacity > 0.05).map((e) => e.textContent) }; },
  };
};

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
const errors = [];
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/index.html?debug&${query}`);
  await page.waitForFunction(() => window.__duel?.state?.() === 'battle', null, { timeout: 25000, polling: 250 });
  await page.waitForTimeout(2500);                            // the ink sweeps off, first frames compile
  await page.evaluate(() => { window.__duel.manual = true; });
  await page.evaluate(lib);
  await page.evaluate(() => { B.steps(200); });                // past the intro card
  return page;
}
const shot = async (page, name, extra = {}) => {
  await page.evaluate(() => new Promise((r) => { window.__duel.render(); requestAnimationFrame(() => { window.__duel.render(); requestAnimationFrame(r); }); }));
  await page.waitForTimeout(350);                             // a new actor's programs compile off-thread before he is shown
  await page.evaluate(() => { window.__duel.render(); });
  await page.screenshot({ path: `${OUT}${name}.png` });
  const info = { ...(await page.evaluate(() => B.info())), ...extra };
  writeFileSync(`${OUT}${name}.json`, JSON.stringify(info, null, 1));
  console.log(name, JSON.stringify(info));
  return info;
};
const free = (duo, more = '') => `go=free&map=dingjun&char=zhaoyun&enemies=40&diff=normal&duo=${duo}${more}`;

/** A boss's new shape late in its wind-up, hero inside the pattern. */
async function shape(name, kit, id, d = 4) {
  const page = await open(free(kit));
  await page.evaluate(([id, d]) => { B.clear(); B.place('duo0', d); B.cam(0, 0.55); B.steps(30); window.__duel.game.actors.force('duo0', id); const k = window.__duel.game.actors.get('duo0').atk; B.steps(k.w - 8); }, [id, d]);
  const info = await shot(page, name);
  assert(info.warn.length === 1 && info.warnOn === '1', `${name}: one warning line`);
  await page.close();
  return info;
}

const SCENES = {
  'shape-rays-lubu': () => shape('shape-rays-lubu', 'lubu', 'spokes'),
  'shape-rays-zhangliao': async () => { const i = await shape('shape-rays-zhangliao', 'zhangliao', 'six'); assert(/不可擋/.test(i.warn[0])); },
  'shape-rays-zhanghe': () => shape('shape-rays-zhanghe', 'zhanghe', 'cross'),
  'shape-ring-xiahouyuan': async () => { const i = await shape('shape-ring-xiahouyuan', 'xiahouyuan', 'moon', 4.5); assert(/不可擋/.test(i.warn[0])); },
  'shape-ring-caocao': () => shape('shape-ring-caocao', 'caocao', 'ring', 4),
  // the banner: first time (name · seconds · hint) vs the third time (name · seconds)
  banner: async () => {
    const page = await open(free('lubu'));
    const run = () => page.evaluate(() => { B.clear(); B.place('duo0', 3.5); B.cam(0, 0.6); const A = window.__duel.game.actors, a = A.get('duo0'); a.atk = null; a.state = 'idle'; A.force('duo0', 'sweep'); B.steps(12); window.__duel.render(); });
    await run(); const first = await shot(page, 'banner-first');
    await page.evaluate(() => { window.__duel.game.hero.iframes = 9999; B.steps(140); });
    await run(); await page.evaluate(() => { B.steps(140); window.__duel.render(); }); await run();
    const third = await shot(page, 'banner-repeat');
    assert(/退出圈外/.test(first.warn[0]) && !/退出圈外/.test(third.warn[0]) && /旋戟掃陣/.test(third.warn[0]), 'hint the first 2 times only');
    await page.close();
  },
  // a parry: guard pressed 3 sf before 呂布's sweep comes out → 「格開」, the attack cancelled, poise − half
  parry: async () => {
    const page = await open(free('lubu'));
    const r = await page.evaluate(() => {
      B.clear(); B.place('duo0', 3.2); B.cam(0, 0.45);
      const g = window.__duel.game, A = g.actors, a = A.get('duo0'), hp = g.hero.hp;
      A.force('duo0', 'sweep'); const k = a.atk, strike = k.w + 1;
      B.steps(strike - 3 - k.t);
      B.steps(1, { pressed: { guard: true }, held: { guard: true } }); B.steps(14, { held: { guard: true } });
      return { parried: !!k.parried, hpLost: hp - g.hero.hp, poise: a.poise / a.poiseMax, parries: g.hero.parries };
    });
    const info = await shot(page, 'parry', r);
    assert(r.parried && r.hpLost === 0 && r.parries === 1 && Math.abs(r.poise - 0.5) < 1e-9, 'parry in the page');
    assert(+info.parry > 0.5, '「格開」 shows');
    await page.close();
  },
  // an unblockable: 呂布's storm against a held guard — red edge, 「不可擋」, the blow goes through
  unblockable: async () => {
    const page = await open(free('lubu'));
    await page.evaluate(() => { B.clear(); B.place('duo0', 3.5); B.cam(0, 0.6); const A = window.__duel.game.actors; A.force('duo0', 'storm'); B.steps(A.get('duo0').atk.w - 10, { held: { guard: true }, pressed: {} }); });
    const info = await shot(page, 'unblockable');
    assert(/不可擋/.test(info.warn[0]) && info.hero.state === 'guard');
    const r = await page.evaluate(() => { const g = window.__duel.game, hp = g.hero.hp; B.steps(14, { held: { guard: true } }); return { hpLost: hp - g.hero.hp, guards: g.hero.guards }; });
    await shot(page, 'unblockable-hit', r);
    assert(r.hpLost >= 30 && r.guards === 0, 'the unblockable goes through the guard');
    await page.close();
  },
  // 崩勢: 呂布's poise broken → the bar tag 「崩勢 ×1.5」 with its draining sweep
  break: async () => {
    const page = await open(free('lubu'));
    const r = await page.evaluate(() => {
      B.clear(); B.place('duo0', 3.5); B.cam(0, 0.45);
      const g = window.__duel.game, a = g.actors.get('duo0');
      g.actors.hurt(a, a.poise, false, false); B.steps(30);
      const hp = a.hp; g.actors.hurt(a, 100, false, false);
      return { state: a.state, mult: (hp - a.hp) / 100, breakT: a.breakT, stT: a.stT };
    });
    const info = await shot(page, 'break', r);
    assert(r.state === 'stagger' && r.mult === 1.5 && info.bars[0].broken, '崩勢 in the page');
    await page.close();
  },
  // two officers: two bars, one swinging while the other stalks
  duo: async () => {
    const page = await open(free('xiahouyuan,zhanghe'));
    await page.evaluate(() => {
      B.clear(); B.place('duo0', 3.5, -1); B.place('duo1', 7.5, 4); B.cam(0, 0.6);
      const A = window.__duel.game.actors; A.tok.who = A.get('duo0'); A.tok.wait = 0; A.force('duo0', A.get('duo0').attacks[0].id); B.steps(14);
    });
    const info = await shot(page, 'duo');
    assert(info.bars.length === 2 && info.bars[0].tint !== info.bars[1].tint, 'two boss bars, two tints');
    assert(info.bosses.filter((b) => b.state === 'attack').length === 1 && info.warn.length === 1, 'one attacker, one warning');
    await page.close();
  },
  // a pincer on 上級: both telegraph together, one combined banner
  pincer: async () => {
    const page = await open('go=free&map=dingjun&char=zhaoyun&enemies=40&diff=hard&duo=xiahouyuan,zhanghe');
    const r = await page.evaluate(() => {
      B.clear(); B.place('duo0', 3.5, -1); B.place('duo1', 7, 3); B.cam(0, 0.7);
      const A = window.__duel.game.actors; for (const k of ['duo0', 'duo1']) { const a = A.get(k); a.cd = 0; a.pause = 0; a.taunt = 0; }
      A.tok.pincerT = 1; B.steps(22);
      return { pincers: A.tok.pincers, diff: window.__duel.game.diff.id };
    });
    const info = await shot(page, 'pincer', r);
    assert(r.diff === 'hard' && r.pincers === 1 && info.bosses.filter((b) => b.state === 'attack').length === 2, 'both wind up in a pincer');
    assert(info.warnOn === '1' && info.warn.length === 1, 'one combined pincer banner');
    await page.close();
  },
  // damage numbers: white, the boss tint in a counter, gold in 崩勢; ?nodmg hides them
  dmg: async () => {
    for (const [name, more] of [['dmg', ''], ['dmg-off', '&nodmg']]) {
      const page = await open(free('lubu', more));
      await page.evaluate(() => {
        B.clear(); B.place('duo0', 4); B.cam(0, 0.45);
        const g = window.__duel.game, a = g.actors.get('duo0');
        g.actors.hurt(a, 42, false, false); B.steps(3); g.actors.hurt(a, 31, false, false); B.steps(12);
        a.counterT = 30; g.actors.hurt(a, 60, false, false); B.steps(10); a.counterT = 0;
        g.actors.hurt(a, a.poise, false, false); B.steps(8); g.actors.hurt(a, 80, false, false); B.steps(6);
      });
      const info = await shot(page, name);
      if (more) assert(info.dmg.length === 0, '?nodmg hides the numbers');
      else assert(info.dmg.includes('73') && info.dmg.includes('78') && info.dmg.length >= 3, `merged white 73, counter 78, gold in 崩勢 (${info.dmg})`);
      await page.close();
    }
  },
};
const want = process.argv.slice(2);
try {
  for (const [name, run] of Object.entries(SCENES)) if (!want.length || want.some((w) => name.startsWith(w))) await run();
  assert.deepEqual(errors, [], 'page errors');
  console.log('duel-shots: done, 0 page errors');
} catch (e) { console.error(errors.join('\n')); throw e; } finally { await browser.close(); server.kill(); server.closeAllConnections?.(); }
