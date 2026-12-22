// Synthesised car audio and the instructor's spoken directions.
export class Audio {
  constructor() { this.on = true; this.voiceOn = true; }
  start() { // must be called from a tap
    try {
      if (!this.ctx) this._build(); this.ctx.resume?.();
      if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); this._pick(); speechSynthesis.onvoiceschanged = () => this._pick(); }
    } catch { this.ctx = null; }
  }
  _pick() { const v = speechSynthesis.getVoices(), by = f => v.find(f); this.voice = by(q => /en[-_]AU/i.test(q.lang) && /natural|premium|enhanced|karen|catherine|google/i.test(q.name)) || by(q => /en[-_]AU/i.test(q.lang)) || by(q => /en[-_](GB|NZ)/i.test(q.lang)) || by(q => /^en/i.test(q.lang)) || null; }
  _build() {
    const A = window.AudioContext || window.webkitAudioContext, c = this.ctx = new A(), out = this.out = c.createGain(); out.gain.value = 0.55; out.connect(c.destination);
    const osc = (t, g) => { const o = c.createOscillator(), a = c.createGain(); o.type = t; a.gain.value = g; o.connect(a); o.start(); return [o, a]; };
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 300; this.eg = c.createGain(); this.eg.gain.value = 0; this.lp.connect(this.eg); this.eg.connect(out);
    [this.o1, this.a1] = osc('sawtooth', 0.35); [this.o2, this.a2] = osc('triangle', 0.6); [this.o3, this.a3] = osc('square', 0.08); for (const a of [this.a1, this.a2, this.a3]) a.connect(this.lp);
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * 0.92 + (Math.random() * 2 - 1) * 0.08; d[i] = l * 5; }
    this.buf = buf; const n = c.createBufferSource(); n.buffer = buf; n.loop = true; this.nf = c.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.Q.value = 0.5; this.ng = c.createGain(); this.ng.gain.value = 0; n.connect(this.nf); this.nf.connect(this.ng); this.ng.connect(out); n.start();
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const sf = c.createBiquadFilter(); sf.type = 'highpass'; sf.frequency.value = 1500; this.sg = c.createGain(); this.sg.gain.value = 0; s.connect(sf); sf.connect(this.sg); this.sg.connect(out); s.start();
  }
  _blip(f, t, g, type = 'square') { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(g, c.currentTime); a.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t); o.connect(a); a.connect(this.out); o.start(); o.stop(c.currentTime + t); }
  tick(up) { this._blip(up ? 1250 : 900, 0.025, 0.16); }
  bump(v, crash) { this._blip(crash ? 60 : 85, crash ? 0.5 : 0.18, Math.min(0.9, 0.2 + v * 0.07), 'sine'); if (crash && this.ctx) { const c = this.ctx, s = c.createBufferSource(), a = c.createGain(); s.buffer = this.buf; a.gain.setValueAtTime(0.9, c.currentTime); a.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.6); s.connect(a); a.connect(this.out); s.start(0, Math.random()); s.stop(c.currentTime + 0.6); } }
  horn(on) { if (!this.ctx) return; if (on && !this.hn) { const c = this.ctx, g = c.createGain(); g.gain.value = 0.2; g.connect(this.out); this.hn = [420, 510].map(f => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(); return o; }); } else if (!on && this.hn) { this.hn.forEach(o => o.stop()); this.hn = null; } }
  frame(car, rain, live) {
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.05), f = car.rpm / 60 * 2, m = live && this.on ? 1 : 0;
    set(this.o1.frequency, f); set(this.o2.frequency, f / 2); set(this.o3.frequency, f * 1.5); set(this.lp.frequency, 220 + car.rpm * 0.16 + car.throttle * 500); set(this.eg.gain, m * (0.07 + car.throttle * 0.11)); set(this.nf.frequency, 260 + car.kmh * 9); set(this.ng.gain, m * Math.min(0.32, car.kmh * 0.0042) * (rain ? 1.4 : 1)); set(this.sg.gain, m * ((rain ? 0.05 : 0) + (car.slip > 0.12 && car.kmh > 12 ? 0.18 : 0)));
  }
  say(text) {
    if (!this.voiceOn || !('speechSynthesis' in window)) return;
    try { const u = new SpeechSynthesisUtterance(text); if (this.voice) u.voice = this.voice; u.lang = this.voice?.lang || 'en-AU'; u.rate = 0.98; u.pitch = 1; this.u = u; speechSynthesis.speak(u); } catch { /* captions still show the direction */ }
  }
  hush() { try { speechSynthesis.cancel(); } catch { /* not available */ } this.horn(false); }
}
