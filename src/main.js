import * as T from '../vendor/three.module.min.js';
import { Session } from './session.js';
import { buildWorld } from './render/world.js';
import { buildActors } from './render/actors.js';
import { buildCockpit, EYE } from './render/cockpit.js';
import { skyCanvas, tex } from './render/textures.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { showReport } from './report.js';
import { clamp, lerp } from './util.js';

const $ = id => document.getElementById(id), store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const mobile = matchMedia('(pointer:coarse)').matches, view = $('view');
const LEVELS = { low: { dpr: 1, shadow: false, mirror: 0.6, msaa: 0, trees: 1 }, medium: { dpr: 1.5, shadow: false, mirror: 1, msaa: 2, trees: 1 }, high: { dpr: 2, shadow: true, mirror: 1.5, msaa: 4, trees: 1 } };
let gfx = store.get('gfx', 'auto'), Q = LEVELS[gfx] || LEVELS[mobile ? 'medium' : 'high'];

let R;
try { R = new T.WebGLRenderer({ canvas: view, antialias: true, powerPreference: 'high-performance' }); }
catch { $('load').innerHTML = '<b>This browser cannot show real-time 3D</b><p>Turn on hardware acceleration or try a recent version of Chrome, Safari, Edge or Firefox.</p>'; throw new Error('WebGL unavailable'); }
R.autoClear = false; R.shadowMap.autoUpdate = false; R.shadowMap.type = T.PCFShadowMap;
const cam = new T.PerspectiveCamera(52, 1, 0.35, 900), inner = new T.PerspectiveCamera(52, 1, 0.02, 12), audio = new Audio();
let W = null, state = 'load', time = 0, chase = false, blinkOn = false, frameN = 0, dpr = 1;

function size() { const w = innerWidth, h = innerHeight; dpr = Math.min(devicePixelRatio || 1, Q.dpr); R.setPixelRatio(dpr); R.setSize(w, h, false); const a = w / h; for (const c of [cam, inner]) { c.aspect = a; c.fov = a < 1 ? 74 : a > 1.9 ? 50 : 54; c.updateProjectionMatrix(); } }
addEventListener('resize', size); addEventListener('orientationchange', () => setTimeout(size, 250));

function build(opt) {
  if (W) { W.scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } o.dispose?.(); }); for (const m of Object.values(W.pit.mirrors)) m.rt.dispose(); W.env.dispose(); }
  const ses = new Session(opt), scene = new T.Scene(), rain = ses.rain, sky = tex(skyCanvas(rain), false); sky.mapping = T.EquirectangularReflectionMapping;
  const pm = new T.PMREMGenerator(R), rt = pm.fromEquirectangular(sky), env = rt.texture; pm.dispose(); scene.background = sky; scene.environment = null;
  scene.fog = new T.Fog(rain ? 0xaab2b6 : 0xc6d8e0, rain ? 60 : 160, rain ? 420 : 820);
  scene.add(new T.HemisphereLight(rain ? 0xcfd6da : 0xd4e6f5, rain ? 0x6e6f68 : 0x8a8466, rain ? 2.1 : 1.75)); const sun = new T.DirectionalLight(0xfff0d6, rain ? 0.45 : 2.1); sun.position.set(60, 90, 35); scene.add(sun, sun.target);
  R.shadowMap.enabled = Q.shadow && !rain; if (R.shadowMap.enabled) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const s = sun.shadow.camera; s.left = s.bottom = -62; s.right = s.top = 62; s.near = 10; s.far = 260; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; }
  const world = buildWorld(ses, scene, Q); if (rain) scene.traverse(o => { if (o.material?.isMeshStandardMaterial && !o.material.envMap) o.material.envMap = env; });
  const actors = buildActors(ses, scene, env), pit = buildCockpit(ses, env, Q); let drops = null;
  if (rain) { const n = 900, p = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 36, y = Math.random() * 14, z = (Math.random() - 0.5) * 36; p.set([x, y, z, x + 0.03, y + 0.5, z], i * 6); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); drops = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xdfe7ec, transparent: true, opacity: 0.35, fog: false })); drops.frustumCulled = false; scene.add(drops); }
  W = { ses, scene, sun, world, actors, pit, env: rt, drops, opt }; size(); return W;
}

const mat = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), hq = new T.Quaternion();
function draw(dt, head) {
  const { ses, scene, sun, pit } = W, c = ses.car; frameN++;
  W.world.update(time); W.actors.update(time, chase || state === 'menu');
  sun.position.set(c.x + 60, c.y + 90, c.z + 35); sun.target.position.set(c.x, c.y, c.z); R.shadowMap.needsUpdate = true;
  if (W.drops) { W.drops.position.set(c.x, c.y - (time * 13 % 3), c.z); }
  if (state === 'menu') { const a = time * 0.05, d = 17; cam.position.set(c.x + Math.cos(a) * d, c.y + 6.5, c.z + Math.sin(a) * d); if (innerWidth > 900) cam.setViewOffset(innerWidth, innerHeight, -280, 0, innerWidth, innerHeight); cam.lookAt(c.x, c.y + 1, c.z); R.setRenderTarget(null); R.clear(); R.render(scene, cam); cam.clearViewOffset(); return; }
  e.set(c.gradP + c.pitch, c.yaw, c.gradR + c.roll * 0.6); q.setFromEuler(e); v.set(c.x, c.y, c.z); mat.compose(v, q, one);
  if (chase) { const s = Math.sin(c.yaw + head.yaw), k = Math.cos(c.yaw + head.yaw); cam.position.set(c.x + s * 7.2, c.y + 2.9, c.z + k * 7.2); cam.lookAt(c.x - s * 4, c.y + 0.9, c.z - k * 4); }
  else {
    cam.position.copy(EYE).applyMatrix4(mat); const lean = Math.abs(head.yaw) > 1.4 ? 0.06 : 0; e.set(head.pitch - 0.035, head.yaw, 0); hq.setFromEuler(e); inner.position.copy(EYE); inner.position.y += lean; inner.quaternion.copy(hq); cam.quaternion.copy(q).multiply(hq);
    const list = Object.entries(pit.mirrors), vis = list.filter(([n]) => n === 'C' || Math.abs(head.yaw) < 1.5), pick = vis[frameN % vis.length]; // one mirror per frame keeps phones smooth
    if (pick && (Q !== LEVELS.low || frameN % 2)) { const m = pick[1]; pit.aimMirror(m, mat); R.setRenderTarget(m.rt); R.clear(); const need = R.shadowMap.needsUpdate; R.shadowMap.needsUpdate = false; R.render(scene, m.cam); R.shadowMap.needsUpdate = need; }
  }
  R.setRenderTarget(null); R.clear(); R.render(scene, cam);
  if (!chase) { pit.update(time, blinkOn); R.clearDepth(); R.render(pit.scene, inner); }
}

// ---- HUD
let capT = 0, toastT = 0;
const caption = t => { $('caption').textContent = t; $('caption').classList.add('on'); capT = 5.5; };
const toast = it => { if (W.ses.mode !== 'lesson') return; $('toast').textContent = it.text; $('toast').classList.add('on'); toastT = 3.8; };
const input = new Input((k, a) => {
  if (state !== 'drive' && k !== 'pause') return; const c = W?.ses.car;
  if (k === 'gear') { if (Math.abs(c.v) > 0.9 && a !== 'N' && a !== c.gear) { caption('Stop the car before changing gear.'); return; } c.gear = a; if (a !== 'P' && c.handbrake && a !== 'N') hint('Release the handbrake to drive.'); }
  if (k === 'ind') { c.ind = c.ind === a ? null : a; blinkT = 0; turned = 0; }
  if (k === 'handbrake') c.handbrake = !c.handbrake; if (k === 'horn') audio.horn(a && state === 'drive'); if (k === 'camera') { chase = !chase; }
  if (k === 'pause') pause(state === 'drive');
});
let hinted = false; const hint = t => { if (!hinted && W.ses.mode === 'lesson') { hinted = true; caption(t); } };
let blinkT = 0, turned = 0, hudSig = '';
function hud(dt) {
  const c = W.ses.car; if ((capT -= dt) < 0) $('caption').classList.remove('on'); if ((toastT -= dt) < 0) $('toast').classList.remove('on');
  if (c.ind) { blinkT += dt; const b = blinkT % 0.72 < 0.38; if (b !== blinkOn) { blinkOn = b; audio.tick(b); } } else blinkOn = false;
  // Self-cancelling indicator, as on a real column stalk.
  const h = input.hand * (c.ind === 'left' ? 1 : -1); if (c.ind && c.v > 1) { if (h > 0.3) turned = 1; else if (turned && h < 0.07) { c.ind = null; turned = 0; } }
  $('wheel').firstChild.style.setProperty('--a', `${-input.hand * 206}deg`); $('gas').style.setProperty('--p', c.throttle.toFixed(2)); $('brake').style.setProperty('--p', c.brake.toFixed(2));
  const s = [Math.round(c.kmh), c.gear, c.handbrake, c.ind, blinkOn].join(); if (s === hudSig) return; hudSig = s;
  $('speed').textContent = Math.round(c.kmh); document.querySelectorAll('[data-g]').forEach(b => b.classList.toggle('on', b.dataset.g === c.gear)); $('hb').setAttribute('aria-pressed', c.handbrake); $('indL').classList.toggle('blink', c.ind === 'left' && blinkOn); $('indR').classList.toggle('blink', c.ind === 'right' && blinkOn);
}

// ---- Flow
const later = fn => { $('load').hidden = false; setTimeout(() => { fn(); $('load').hidden = true; }, 60); };
function options() { const f = new FormData($('opts')); return { map: f.get('map'), route: f.get('route'), density: +f.get('density'), rain: !!f.get('rain'), school: !!f.get('school'), mode: f.get('mode'), seed: Math.floor(Math.random() * 1e6) }; }
function menu() { state = 'menu'; input.live = false; chase = false; audio.hush(); $('hud').hidden = $('paused').hidden = $('report').hidden = true; $('menu').hidden = false; const l = store.get('drives', [])[0]; $('last').hidden = !l; if (l) $('last').textContent = `Last drive: ${l.title} style, ${l.score}%${l.fails ? `, ${l.fails} fail item${l.fails > 1 ? 's' : ''}` : ''}.`; }
function start(opt) {
  audio.start(); if (mobile) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  later(() => {
    build(opt); const s = W.ses; s.onSay = t => { caption(t); audio.say(t); }; s.onError = toast; s.onBump = (f, cr) => { audio.bump(f, cr); if (mobile) navigator.vibrate?.(cr ? 200 : 40); }; s.onEnd = finish;
    input.reset(); input.hand = 0; hudSig = ''; hinted = false; chase = false; $('menu').hidden = $('report').hidden = true; $('hud').hidden = false; state = 'drive'; input.live = true; hold = 0;
  });
}
function pause(on) { if (on) { if (state !== 'drive') return; state = 'pause'; input.live = false; input.reset(); audio.hush(); $('paused').hidden = false; $('resume').focus({ preventScroll: true }); } else if (state === 'pause') { state = 'drive'; input.live = true; $('paused').hidden = true; } }
function finish(r) {
  state = 'report'; input.live = false; input.reset(); $('hud').hidden = $('paused').hidden = true; const s = W.ses;
  if (r.enough) store.set('drives', [{ title: s.map.title, route: s.route, score: r.score, fails: r.fails.length, km: +r.km.toFixed(1) }, ...store.get('drives', [])].slice(0, 20));
  showReport($('report'), r, s, { again: () => start({ ...W.opt, seed: Math.floor(Math.random() * 1e6) }), home: menu });
}
$('opts').addEventListener('submit', ev => { ev.preventDefault(); start(options()); });
$('opts').addEventListener('change', ev => { store.set('opts', [...$('opts').querySelectorAll('input:checked')].map(i => i.id)); if (['map', 'rain'].includes(ev.target.name)) later(() => build(options())); });
$('resume').onclick = () => pause(false); $('quit').onclick = menu; $('end').onclick = () => { audio.hush(); finish(W.ses.assess.report('ended')); };
$('snd').onchange = ev => { audio.on = ev.target.checked; }; $('vox').onchange = ev => { audio.voiceOn = ev.target.checked; };
$('gfx').value = gfx; $('gfx').onchange = ev => { store.set('gfx', ev.target.value); Q = LEVELS[ev.target.value] || LEVELS[mobile ? 'medium' : 'high']; size(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, ev => ev.preventDefault());

let last = performance.now(), slow = 0, hold = 0;
function loop(now) {
  requestAnimationFrame(loop); const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.05); last = now; if (!W) return;
  if (state === 'drive') {
    time += dt; const s = W.ses, ctl = window.__pilot ? window.__pilot(dt, s) : input.frame(dt, s.car.v); s.hand = window.__pilot ? ctl.steer / 0.62 : input.hand;
    const g = window.__pilot ? ctl.gaze : input.head; s.step(dt, ctl, g); if (state !== 'drive') return; hud(dt); audio.frame(s.car, s.rain, true); draw(dt, g);
    // Lower the resolution if the phone cannot keep up.
    if (gfx === 'auto') { slow = lerp(slow, raw > 0.03 && raw < 0.4 ? 1 : 0, 0.02); if (slow > 0.6 && dpr > 0.75 && (hold -= 1) < 0) { hold = 120; dpr = Math.max(0.75, dpr * 0.82); R.setPixelRatio(dpr); R.setSize(innerWidth, innerHeight, false); } }
  } else if (state === 'menu') { time += dt; W.ses.traffic.step(dt, W.ses.car); W.ses.car.wheelRot = 0; draw(dt, { yaw: 0, pitch: 0 }); audio.frame(W.ses.car, false, false); }
  else { audio.frame(W.ses.car, false, false); }
}
const saved = store.get('opts', null); if (Array.isArray(saved)) { for (const i of $('opts').querySelectorAll('input[type=checkbox]')) i.checked = saved.includes(i.id); for (const id of saved) if ($(id)) $(id).checked = true; }
Promise.race([document.fonts?.load('700 40px Overpass') ?? 0, new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(() => later(() => { build(options()); menu(); requestAnimationFrame(loop); }));
window.__game = { R, get W() { return W; }, get state() { return state; }, info: () => R.info.render, T };
