'use strict';
/* =========================================================
   core.js — ортақ құралдар (index.html мен ar.html екеуі де қолданады)
   Математика, дыбыс (WebAudio), спрайттар, бөлшектер, найзағай, көздер.
   Сурет салу құралдары жаһандық `c` контекстіне салады: оны бет өзі орнатады.
   ========================================================= */
let c = null;
const $ = s => document.querySelector(s);
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = t => Math.pow(clamp(t, 0, 1), 3);
const pick = a => a[(Math.random() * a.length) | 0];
const once = (st, k) => (st[k] ? false : (st[k] = true));

/* ---------------- ДЫБЫС (WebAudio) ---------------- */
const Snd = {
  ctx: null, on: true, master: null,
  get a() {
    if (!this.ctx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      this.ctx = new A();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
};
let noiseBuf = null;
function getNoise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function env(g, t, vol, dur, att) {
  att = Math.min(att, dur * 0.5);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function noise(dur, o = {}) {
  if (!Snd.on) return;
  const a = Snd.a; if (!a) return;
  const { f0 = 800, f1 = f0, q = 1, type = 'lowpass', vol = 0.3, delay = 0, att = 0.03 } = o;
  const t = a.currentTime + delay;
  const s = a.createBufferSource(); s.buffer = getNoise(a); s.loop = true;
  const f = a.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.createGain(); env(g, t, vol, dur, att);
  s.connect(f).connect(g).connect(Snd.master);
  s.start(t); s.stop(t + dur + 0.05);
}
function tone(dur, o = {}) {
  if (!Snd.on) return;
  const a = Snd.a; if (!a) return;
  const { f0 = 440, f1 = f0, type = 'sine', vol = 0.2, delay = 0, att = 0.01 } = o;
  const t = a.currentTime + delay;
  const os = a.createOscillator(); os.type = type;
  os.frequency.setValueAtTime(f0, t);
  os.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.createGain(); env(g, t, vol, dur, att);
  os.connect(g).connect(Snd.master);
  os.start(t); os.stop(t + dur + 0.05);
}
const sfx = {
  tick() { tone(0.08, { f0: 900, f1: 500, type: 'triangle', vol: 0.15 }); noise(0.06, { f0: 3000, type: 'highpass', vol: 0.08 }); },
  boom(v = 0.6) { tone(1.2, { f0: 120, f1: 30, vol: v }); noise(1, { f0: 700, f1: 60, vol: v * 0.8 }); },
  poof(d = 0) { noise(0.35, { f0: 1800, f1: 300, type: 'bandpass', q: 0.8, vol: 0.22, delay: d }); },
  whoosh(dur = 0.6, d = 0, v = 0.3) { noise(dur, { f0: 300, f1: 2500, type: 'bandpass', q: 1.5, vol: v, delay: d }); },
  chirp(dur) {
    for (let i = 0; i < dur / 0.035; i++)
      tone(0.05, { f0: rand(2200, 4800), f1: rand(1200, 2600), type: 'square', vol: 0.03, delay: i * 0.035 });
    noise(dur, { f0: 5000, type: 'highpass', vol: 0.12 });
  },
  gong() { tone(2, { f0: 220, f1: 180, type: 'triangle', vol: 0.25 }); tone(2, { f0: 331, f1: 300, vol: 0.1 }); }
};

function glow(x, y, r, stops, ctx = c) {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

// Жұмсақ дөңгелек спрайттар (жылдам сурет салу үшін)
const spriteCache = {};
function sprite(key, stops) {
  if (spriteCache[key]) return spriteCache[key];
  const s = document.createElement('canvas'); s.width = s.height = 64;
  const g = s.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (spriteCache[key] = s);
}
const SPR = {
  fireW: sprite('fw', [[0, 'rgba(255,255,230,1)'], [.4, 'rgba(255,240,170,.6)'], [1, 'rgba(255,200,80,0)']]),
  fireY: sprite('fy', [[0, 'rgba(255,220,90,1)'], [.45, 'rgba(255,170,30,.55)'], [1, 'rgba(255,120,0,0)']]),
  fireO: sprite('fo', [[0, 'rgba(255,130,20,1)'], [.45, 'rgba(255,80,0,.5)'], [1, 'rgba(200,30,0,0)']]),
  fireR: sprite('fr', [[0, 'rgba(220,50,10,.9)'], [.5, 'rgba(150,20,0,.4)'], [1, 'rgba(80,0,0,0)']]),
  smoke: sprite('sm', [[0, 'rgba(90,80,80,.55)'], [.6, 'rgba(60,55,55,.25)'], [1, 'rgba(40,40,40,0)']]),
  puff: sprite('pf', [[0, 'rgba(245,245,245,.95)'], [.55, 'rgba(220,220,225,.55)'], [1, 'rgba(200,200,210,0)']]),
  black: sprite('bk', [[0, 'rgba(0,0,0,1)'], [.55, 'rgba(12,0,10,.85)'], [.8, 'rgba(70,0,30,.35)'], [1, 'rgba(120,0,40,0)']]),
  chakraO: sprite('co', [[0, 'rgba(255,230,140,1)'], [.4, 'rgba(255,150,20,.6)'], [1, 'rgba(255,90,0,0)']]),
  blue: sprite('bl', [[0, 'rgba(200,240,255,1)'], [.4, 'rgba(90,170,255,.5)'], [1, 'rgba(30,90,255,0)']]),
  purple: sprite('pu', [[0, 'rgba(240,230,255,1)'], [.4, 'rgba(170,140,255,.5)'], [1, 'rgba(90,60,200,0)']])
};
function blob(spr, x, y, r, a, ctx = c) {
  if (r <= 0 || a <= 0) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

// Бөлшектер жүйесі
function Parts() {
  const a = [];
  return {
    a,
    add(p) { a.push(p); },
    step(dt, draw) {
      for (let i = a.length - 1; i >= 0; i--) {
        const p = a[i];
        p.l -= dt / p.ml;
        if (p.l <= 0) { a[i] = a[a.length - 1]; a.pop(); continue; }
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
        if (p.g) p.vy += p.g * dt;
        if (p.grow) p.s += p.grow * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        draw(p);
      }
    }
  };
}
function burst(ps, x, y, n, o) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), sp = rand(o.spd[0], o.spd[1]);
    ps.add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, ml: rand(o.ml[0], o.ml[1]),
      s: rand(o.s[0], o.s[1]), drag: o.drag || 0, g: o.g || 0, grow: o.grow || 0, col: o.col ? pick(o.col) : null });
  }
}

// Найзағай (ортаңғы нүктені ығыстыру әдісі)
function subdiv(x1, y1, x2, y2, d, out) {
  if (d < 3) { out.push([x2, y2]); return; }
  const mx = (x1 + x2) / 2 + rand(-d, d) * 0.5, my = (y1 + y2) / 2 + rand(-d, d) * 0.5;
  subdiv(x1, y1, mx, my, d / 2, out);
  subdiv(mx, my, x2, y2, d / 2, out);
}
function lightning(x1, y1, x2, y2, disp, w, col = '200,235,255', halo = '80,160,255') {
  const pts = [];
  subdiv(x1, y1, x2, y2, disp, pts);
  c.beginPath(); c.moveTo(x1, y1);
  for (const p of pts) c.lineTo(p[0], p[1]);
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = `rgba(${halo},.3)`; c.lineWidth = w * 5; c.stroke();
  c.strokeStyle = `rgba(${col},.95)`; c.lineWidth = w; c.stroke();
}

/* ---------------- КӨЗДЕР ---------------- */
function drawEye(cx, cy, R, open, irisFn) {
  if (open <= 0.01) return;
  c.save();
  c.translate(cx, cy); c.scale(1, open); c.translate(-cx, -cy);
  c.beginPath();
  c.moveTo(cx - R * 2.1, cy);
  c.quadraticCurveTo(cx, cy - R * 1.75, cx + R * 2.1, cy);
  c.quadraticCurveTo(cx, cy + R * 1.75, cx - R * 2.1, cy);
  c.closePath();
  c.fillStyle = '#f1ece4'; c.fill();
  c.save(); c.clip(); irisFn(); c.restore();
  c.lineWidth = R * 0.09; c.strokeStyle = '#0c0606'; c.stroke();
  c.restore();
}
function irisRed(cx, cy, R) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, '#ff3b30'); g.addColorStop(0.6, '#c40000'); g.addColorStop(1, '#4d0000');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.lineWidth = R * 0.07; c.strokeStyle = '#120000'; c.stroke();
}
function drawTomoe(x, y, r, rot) {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = '#0b0000';
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(0, -r);
  c.quadraticCurveTo(-r * 1.9, -r * 1.3, -r * 2.7, r * 0.7);
  c.quadraticCurveTo(-r * 1.4, -r * 0.1, 0, r * 0.3);
  c.closePath(); c.fill(); c.restore();
}
function drawSharingan(cx, cy, R, spin) {
  irisRed(cx, cy, R);
  c.lineWidth = R * 0.035; c.strokeStyle = 'rgba(20,0,0,.7)';
  c.beginPath(); c.arc(cx, cy, R * 0.58, 0, TAU); c.stroke();
  c.fillStyle = '#0b0000'; c.beginPath(); c.arc(cx, cy, R * 0.17, 0, TAU); c.fill();
  for (let k = 0; k < 3; k++) {
    const a = spin + k * TAU / 3;
    drawTomoe(cx + Math.cos(a) * R * 0.58, cy + Math.sin(a) * R * 0.58, R * 0.11, a + Math.PI / 2);
  }
}
function drawMangekyo(cx, cy, R, spin) {
  irisRed(cx, cy, R);
  c.save(); c.translate(cx, cy); c.rotate(spin); c.fillStyle = '#0b0000';
  for (let k = 0; k < 3; k++) {
    c.save(); c.rotate(k * TAU / 3);
    c.beginPath(); c.moveTo(0, -R * 0.18);
    c.quadraticCurveTo(R * 0.55, -R * 0.5, R * 0.97, -R * 0.08);
    c.quadraticCurveTo(R * 0.55, -R * 0.05, R * 0.12, R * 0.12);
    c.closePath(); c.fill(); c.restore();
  }
  c.beginPath(); c.arc(0, 0, R * 0.26, 0, TAU); c.fill();
  c.fillStyle = '#d10000'; c.beginPath(); c.arc(0, 0, R * 0.08, 0, TAU); c.fill();
  c.restore();
}
function drawRinnegan(cx, cy, R) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, '#e2d8f7'); g.addColorStop(1, '#8f78c4');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.strokeStyle = '#1a1028';
  for (let i = 1; i <= 5; i++) {
    c.lineWidth = R * 0.035; c.beginPath(); c.arc(cx, cy, R * (i / 5.4), 0, TAU); c.stroke();
  }
  c.fillStyle = '#1a1028'; c.beginPath(); c.arc(cx, cy, R * 0.08, 0, TAU); c.fill();
}
function drawByakugan(cx, cy, R) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, '#fbfaff'); g.addColorStop(0.7, '#dcd6ef'); g.addColorStop(1, '#a9a1c8');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(150,140,190,.5)'; c.lineWidth = R * 0.03;
  c.beginPath(); c.arc(cx, cy, R * 0.45, 0, TAU); c.stroke();
}

/* ---------------- НИНДЗЯ ФИГУРАСЫ ---------------- */
function drawNinja(x, y, s, a = 1) {
  c.save(); c.globalAlpha = a; c.translate(x, y); c.scale(s, s);
  c.fillStyle = '#1d2a4a'; c.fillRect(-14, 40, 11, 26); c.fillRect(3, 40, 11, 26);
  c.fillStyle = '#ff7a12';
  c.beginPath(); c.roundRect ? c.roundRect(-20, 0, 40, 46, 10) : c.rect(-20, 0, 40, 46); c.fill();
  c.fillRect(-28, 6, 9, 30); c.fillRect(19, 6, 9, 30);
  c.fillStyle = '#1d2a4a'; c.fillRect(-20, 0, 40, 9);
  c.fillStyle = '#fff'; c.fillRect(-1, 9, 2, 34);
  // шаш
  c.fillStyle = '#ffd21f'; c.beginPath();
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * TAU, r = i % 2 ? 15 : 26;
    c.lineTo(Math.cos(ang) * r, -20 + Math.sin(ang) * r);
  }
  c.closePath(); c.fill();
  // бет
  c.fillStyle = '#ffd9b0'; c.beginPath(); c.arc(0, -13, 15, 0, TAU); c.fill();
  // маңдайша
  c.fillStyle = '#2b3a67'; c.fillRect(-17, -25, 34, 7);
  c.fillStyle = '#c9d2de'; c.fillRect(-8, -26, 16, 9);
  // көз
  c.fillStyle = '#1b5cff';
  c.beginPath(); c.arc(-6, -12, 2.3, 0, TAU); c.arc(6, -12, 2.3, 0, TAU); c.fill();
  // мұрт сызықтары
  c.strokeStyle = '#7a4a2a'; c.lineWidth = 1; c.beginPath();
  for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) {
    c.moveTo(sd * 7, -7 + k * 2.5); c.lineTo(sd * 13, -8 + k * 3);
  }
  c.stroke();
  c.restore();
}
