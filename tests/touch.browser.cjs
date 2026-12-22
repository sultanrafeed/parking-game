// Drives the real page with real touch and keyboard events. Needs Playwright and a running server.
// Usage: node tests/touch.browser.cjs [url]
const { chromium } = require('playwright'); const assert = require('assert');
const url = process.argv[2] || 'http://localhost:8080/', args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const boot = async (b, o) => { const c = await b.newContext(o), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('gfx', '"low"')); await p.goto(url); await p.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: 40000 }); await p.click('#go'); await p.waitForFunction(() => window.__game.state === 'drive', null, { timeout: 40000 }); return { p, c, errs }; };
const car = p => p.evaluate(() => { const c = __game.W.ses.car, a = __game.W.ses.assess; return { x: c.x, z: c.z, yaw: c.yaw, v: c.v, kmh: c.kmh, gear: c.gear, hb: c.handbrake, ind: c.ind, looks: a.looks }; });
const until = (p, f, ms = 25000) => p.waitForFunction(f, null, { timeout: ms });
(async () => {
  const b = await chromium.launch({ args });
  const touch = async () => {
    const { p, c, errs } = await boot(b, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), cdp = await c.newCDPSession(p);
    const mid = async s => { const r = await p.locator(s).boundingBox(); assert(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 844 && r.y + r.height <= 390, s + ' off screen'); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r }; };
    const pts = {}, send = (type, id) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? Object.values(pts) : Object.values(pts).filter(q => type !== 'touchMove' || true) });
    const down = async (id, x, y) => { pts[id] = { x, y, id }; await send('touchStart'); }, move = async (id, x, y) => { pts[id] = { x, y, id }; await send('touchMove'); }, up = async id => { delete pts[id]; await send('touchEnd'); };
    const tap = async s => { const m = await mid(s); await down(9, m.x, m.y); await p.waitForTimeout(60); await up(9); };
    const s0 = await car(p); await tap('[data-g=D]'); await tap('#hb'); await tap('#indR'); await until(p, () => { const c = __game.W.ses.car; return c.gear === 'D' && !c.handbrake && c.ind === 'right'; });
    const sh = await mid('[data-look=SR]'); await down(3, sh.x, sh.y); await until(p, () => __game.W.ses.assess.looks.shoulderR >= 1); await up(3);
    const g = await mid('#gas'), w = await mid('#wheel'), r = w.r.width * 0.42; await down(1, g.x, g.r.y + g.r.height * 0.3); await down(2, w.x, w.y - r);
    for (let i = 1; i <= 6; i++) { const a = -Math.PI / 2 + i * 0.12; await move(2, w.x + Math.cos(a) * r, w.y + Math.sin(a) * r); }
    await until(p, () => __game.W.ses.car.kmh > 14); const h = await p.evaluate(() => __game.W.ses.hand); assert(h < -0.1, 'wheel drag registered: ' + h); await p.evaluate(y => { window.y0 = y; }, s0.yaw); await until(p, () => __game.W.ses.car.yaw < y0 - 0.03); await up(2); await up(1);
    const k = await mid('#brake'); await down(4, k.x, k.r.y + 12); await until(p, () => Math.abs(__game.W.ses.car.v) < 0.05); const s2 = await car(p); await up(4); assert(Math.hypot(s2.x - s0.x, s2.z - s0.z) > 5, 'the car physically moved');
    await tap('[data-g=R]'); const g2 = await mid('#gas'); await down(1, g2.x, g2.r.y + g2.r.height * 0.6); await until(p, () => __game.W.ses.car.v < -0.8); await up(1);
    await p.click('#pause'); await until(p, () => __game.state === 'pause'); await p.click('#end'); await until(p, () => __game.state === 'report'); assert(await p.locator('#report h3').count() >= 5); assert.deepEqual(errs, []); console.log('ok   touch: gears, handbrake, indicator, shoulder check, two-thumb steer + accelerate, brake, reverse, report'); await c.close();
  };
  const keys = async () => {
    const { p, c, errs } = await boot(b, { viewport: { width: 1000, height: 600 } }); await p.keyboard.press('4'); await p.keyboard.press(' '); await p.keyboard.down('w'); await until(p, () => __game.W.ses.car.kmh > 12); await p.keyboard.down('d'); const y = (await car(p)).yaw; await until(p, () => __game.W.ses.instructor.t > 0 && __game.W.ses.car.steer < -0.05); await p.waitForTimeout(500); assert((await car(p)).yaw < y, 'D key steers right'); await p.keyboard.up('d'); await p.keyboard.up('w'); await p.keyboard.down('s'); await until(p, () => Math.abs(__game.W.ses.car.v) < 0.05); await p.keyboard.up('s'); await p.keyboard.press('e'); await until(p, () => __game.W.ses.assess.looks.mirrorR >= 1); assert.deepEqual(errs, []); console.log('ok   keyboard: gear, handbrake, accelerate, steer, brake, mirror'); await c.close();
  };
  await Promise.all([touch(), keys()]); await b.close();
})().catch(e => { console.log('FAIL', e.message.slice(0, 400)); process.exit(1); });
