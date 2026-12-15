'use strict';
/* =========================================================
   Шиноби жолы — Наруто техникаларының эффекттері
   Барлығы Canvas 2D + WebAudio арқылы салынған.
   ========================================================= */

const bg = $('#bg'), b = bg.getContext('2d');
const fx = $('#fx');
c = fx.getContext('2d');
const app = $('#app');
let W = 0, H = 0;

function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  for (const [cv, cx] of [[bg, b], [fx, c]]) {
    cv.width = W * d; cv.height = H * d;
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    cx.setTransform(d, 0, 0, d, 0, 0);
  }
}
addEventListener('resize', resize);
resize();

/* ---------------- ҚҰРАЛДАР ---------------- */
const flashEl = $('#flash');
function flash(color = '#fff', dur = 400, op = 0.9) {
  flashEl.style.transition = 'none';
  flashEl.style.background = color;
  flashEl.style.opacity = op;
  void flashEl.offsetWidth;
  flashEl.style.transition = `opacity ${dur}ms ease-out`;
  flashEl.style.opacity = 0;
}
let shakeAmt = 0;
const shake = a => { shakeAmt = Math.max(shakeAmt, a); };
function shakeStep() {
  if (shakeAmt > 0.4) {
    app.style.transform = `translate(${rand(-1, 1) * shakeAmt}px, ${rand(-1, 1) * shakeAmt}px)`;
    fx.style.transform = `translate(${rand(-1, 1) * shakeAmt * 0.5}px, ${rand(-1, 1) * shakeAmt * 0.5}px)`;
    shakeAmt *= 0.9;
  } else if (shakeAmt) {
    shakeAmt = 0; app.style.transform = ''; fx.style.transform = '';
  }
}
function veil(col) { c.fillStyle = col; c.fillRect(0, 0, W, H); }

/* =========================================================
   ЭФФЕКТТЕР
   ========================================================= */

// 1. РАСЕНГАН
function fxRasengan() {
  const cx = W / 2, cy = H / 2, st = {}, base = Math.min(W, H) * 0.14;
  const ps = [], debris = Parts();
  sfx.whoosh(1.2);
  noise(2.9, { f0: 400, f1: 1800, type: 'bandpass', q: 3, vol: 0.35 });
  tone(2.9, { f0: 90, f1: 180, type: 'sawtooth', vol: 0.05 });
  const hit = 2.9;
  return { dur: 3.7, frame(t, dt) {
    const k = easeOut(t / 1.3);
    const fade = t > hit ? Math.max(0, 1 - (t - hit) / 0.8) : 1;
    veil(`rgba(0,10,30,${Math.min(0.75, t * 0.8) * fade})`);
    c.globalCompositeOperation = 'lighter';
    const R = base * (0.25 + 0.75 * k) * (1 + Math.sin(t * 40) * 0.03);
    if (t < hit) for (let i = 0; i < 10; i++) ps.push({ a: rand(0, TAU), r: rand(R * 1.5, R * 4), l: 1, s: rand(1, 2.6) });
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.r -= dt * (160 + R * 2); p.a += dt * (4 + 200 / Math.max(p.r, 20)); p.l -= dt * 1.2;
      if (p.r < R * 0.4 || p.l <= 0) { ps.splice(i, 1); continue; }
      c.fillStyle = `rgba(140,210,255,${p.l})`;
      c.beginPath(); c.arc(cx + Math.cos(p.a) * p.r, cy + Math.sin(p.a) * p.r, p.s, 0, TAU); c.fill();
    }
    if (t < hit + 0.1) {
      glow(cx, cy, R * 2.6, [[0, 'rgba(120,200,255,.35)'], [1, 'rgba(0,80,255,0)']]);
      glow(cx, cy, R * 1.05, [[0, 'rgba(255,255,255,1)'], [.35, 'rgba(170,225,255,.9)'], [.8, 'rgba(60,150,255,.5)'], [1, 'rgba(30,90,255,0)']]);
      c.lineCap = 'round';
      for (let i = 0; i < 24; i++) {
        const rr = R * (0.3 + ((i * 37) % 10) / 10 * 0.75), ratio = 0.25 + ((i * 53) % 10) / 10 * 0.75;
        const rot = i * 0.9 + t * (i % 2 ? 1.3 : -1.1), sp = (8 + (i % 5) * 3) * (i % 3 ? 1 : -1), a0 = t * sp + i;
        c.strokeStyle = `rgba(${190 + (i % 3) * 20},235,255,${0.35 + Math.random() * 0.55})`;
        c.lineWidth = 1 + (i % 3) * 0.8;
        c.beginPath(); c.ellipse(cx, cy, rr, rr * ratio, rot, a0, a0 + 1.4 + (i % 4) * 0.5); c.stroke();
      }
    }
    if (t >= hit) {
      if (once(st, 'hit')) {
        sfx.boom(0.7); shake(24); flash('#bfe6ff', 500, 0.8);
        burst(debris, cx, cy, 220, { spd: [300, 1200], ml: [0.4, 0.9], s: [4, 12], drag: 2.5 });
      }
      const e = (t - hit) / 0.8;
      if (e < 1) {
        c.strokeStyle = `rgba(160,220,255,${1 - e})`; c.lineWidth = 40 * (1 - e);
        c.beginPath(); c.arc(cx, cy, base + e * Math.hypot(W, H) * 0.7, 0, TAU); c.stroke();
      }
    }
    debris.step(dt, p => blob(SPR.blue, p.x, p.y, p.s, p.l));
    c.globalCompositeOperation = 'source-over';
  } };
}

// 2. КАГЭ БУНСИН — көлеңке клондары
function fxBunshin() {
  const st = {}, smoke = Parts();
  const n = clamp(Math.floor(W * H / 70000), 7, 16);
  const s0 = Math.min(W, H) / 560;
  const clones = [];
  const cols = Math.ceil(Math.sqrt(n * W / H)), rows = Math.ceil(n / cols);
  const cells = [];
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) cells.push([q, r]);
  cells.sort(() => Math.random() - 0.5);
  for (let i = 0; i < n; i++) {
    const [q, r] = cells[i];
    clones.push({
      x: (q + 0.5 + rand(-0.25, 0.25)) / cols * W,
      y: (r + 0.5 + rand(-0.2, 0.2)) / rows * H - 20 * s0,
      s: s0 * rand(0.85, 1.15), d: i * 0.1, ph: rand(0, TAU)
    });
  }
  clones.sort((a, b2) => a.y - b2.y);
  return { dur: 3.9, frame(t, dt) {
    const fade = t > 3.4 ? Math.max(0, 1 - (t - 3.4) / 0.5) : 1;
    veil(`rgba(5,5,15,${Math.min(0.45, t) * fade})`);
    clones.forEach((cl, i) => {
      const end = 3.0 + i * 0.02;
      if (t >= cl.d && once(st, 'in' + i)) {
        if (i < 9) sfx.poof(0);
        burst(smoke, cl.x, cl.y + 20 * cl.s, 16, { spd: [60, 180], ml: [0.6, 0.9], s: [18 * cl.s, 34 * cl.s], drag: 3, grow: 40 * cl.s });
      }
      if (t >= end && once(st, 'out' + i)) {
        if (i % 3 === 0) sfx.poof(0);
        burst(smoke, cl.x, cl.y + 20 * cl.s, 14, { spd: [60, 160], ml: [0.5, 0.8], s: [18 * cl.s, 30 * cl.s], drag: 3, grow: 40 * cl.s });
      }
      const ap = clamp((t - cl.d - 0.12) / 0.15, 0, 1);
      if (ap > 0 && t < end) {
        const pop = 1 + 0.25 * Math.sin(Math.min(1, (t - cl.d - 0.12) / 0.3) * Math.PI);
        drawNinja(cl.x, cl.y + Math.sin(t * 6 + cl.ph) * 3, cl.s * pop, ap);
      }
    });
    smoke.step(dt, p => blob(SPR.puff, p.x, p.y, p.s, p.l * 0.9));
  } };
}

// 3. ЧИДОРИ
function fxChidori() {
  const cx = W / 2, cy = H * 0.55, st = {}, sparks = Parts(), hit = 2.8;
  sfx.chirp(2.85);
  return { dur: 3.5, frame(t, dt) {
    const k = easeOut(t / 0.8);
    const fade = t > hit ? Math.max(0, 1 - (t - hit) / 0.7) : 1;
    veil(`rgba(0,5,25,${Math.min(0.8, t * 1.2) * fade})`);
    c.globalCompositeOperation = 'lighter';
    const M = Math.min(W, H);
    if (t < hit) {
      const fl = 0.8 + Math.random() * 0.4, R = M * 0.07 * k * fl;
      glow(cx, cy, R * 5, [[0, 'rgba(120,190,255,.45)'], [1, 'rgba(40,80,255,0)']]);
      const n = 5 + ((t * 3) | 0);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), L = rand(0.5, 1) * M * 0.3 * k;
        lightning(cx, cy, cx + Math.cos(a) * L, cy + Math.sin(a) * L * 0.8, L * 0.25, rand(1, 2.5));
      }
      if (Math.random() < 0.08) {
        const a = rand(0, TAU);
        lightning(cx, cy, cx + Math.cos(a) * W, cy + Math.sin(a) * H, 200, 3);
        flash('#9cf', 120, 0.25);
      }
      glow(cx, cy, Math.max(1, R * 1.3), [[0, '#fff'], [.4, 'rgba(200,235,255,.9)'], [1, 'rgba(80,160,255,0)']]);
      for (let i = 0; i < 4; i++)
        sparks.add({ x: cx, y: cy, vx: rand(-450, 450), vy: rand(-450, 300), l: 1, ml: rand(0.2, 0.5), s: rand(1, 2.5), g: 600 });
    } else {
      if (once(st, 'hit')) { sfx.boom(0.6); shake(26); flash('#cfe9ff', 500, 0.9); }
      if (fade > 0) for (let i = 0; i < 4; i++)
        lightning(0, cy + rand(-60, 60), W, cy + rand(-60, 60), 140, 5 * fade);
    }
    sparks.step(dt, p => { c.fillStyle = `rgba(190,230,255,${p.l})`; c.fillRect(p.x, p.y, p.s, p.s); });
    c.globalCompositeOperation = 'source-over';
  } };
}

// 4. КАТОН: ГОКАКЮ — от шары
function fxKaton() {
  const st = {}, fire = Parts();
  const wide = W > H;
  const ex = wide ? W * 0.1 : W / 2, ey = wide ? H * 0.58 : H * 0.92;
  const dir = wide ? -0.05 : -Math.PI / 2;
  const scale = Math.max(W, H) / 1200;
  noise(2.6, { f0: 300, f1: 1400, vol: 0.6, att: 0.2 });
  tone(2.6, { f0: 70, f1: 45, type: 'sawtooth', vol: 0.08 });
  return { dur: 3.6, frame(t, dt) {
    const fade = t > 3 ? Math.max(0, 1 - (t - 3) / 0.6) : 1;
    veil(`rgba(25,5,0,${Math.min(0.6, t) * fade})`);
    if (t > 0.15 && t < 2.4) {
      shake(6);
      const n = Math.round(260 * dt * 3);
      for (let i = 0; i < n; i++) {
        const a = dir + rand(-0.3, 0.3), sp = rand(520, 950) * scale;
        fire.add({ x: ex, y: ey, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, ml: rand(0.9, 1.4),
          s: rand(10, 18) * scale, grow: rand(90, 170) * scale, drag: 1.3 });
      }
    }
    if (t > 2.4 && once(st, 'end')) sfx.boom(0.5);
    // түтін (кәдімгі), сосын от ('lighter')
    fire.step(dt, p => {
      const age = 1 - p.l;
      if (age > 0.6) blob(SPR.smoke, p.x, p.y - age * 40, p.s * 1.1, p.l * 1.4);
    });
    c.globalCompositeOperation = 'lighter';
    for (const p of fire.a) {
      const age = 1 - p.l;
      const spr = age < 0.12 ? SPR.fireW : age < 0.35 ? SPR.fireY : age < 0.6 ? SPR.fireO : SPR.fireR;
      if (age < 0.8) blob(spr, p.x, p.y, p.s, p.l * 0.55);
    }
    if (t < 2.4) glow(ex, ey, 90 * scale, [[0, 'rgba(255,240,180,.9)'], [1, 'rgba(255,120,0,0)']]);
    c.globalCompositeOperation = 'source-over';
  } };
}

// 5. ШАРИНГАН → МАНГЕКЁ
function fxSharingan() {
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.2, st = {};
  let spin = 0;
  const ripples = [];
  sfx.whoosh(0.8, 0, 0.2);
  tone(4, { f0: 55, f1: 50, type: 'sine', vol: 0.15, att: 0.5 });
  return { dur: 4.2, frame(t, dt) {
    const fade = t > 3.7 ? Math.max(0, 1 - (t - 3.7) / 0.5) : 1;
    veil(`rgba(25,0,0,${Math.min(0.88, t * 1.5) * fade})`);
    // гендзюцу толқындары
    if (t > 0.5 && t < 3.6 && t - (st.lastR || 0) > 0.45) { st.lastR = t; ripples.push(t); }
    for (const r0 of ripples) {
      const e = (t - r0) / 1.6; if (e > 1) continue;
      c.strokeStyle = `rgba(220,20,20,${(1 - e) * 0.6 * fade})`; c.lineWidth = 3;
      c.beginPath(); c.arc(cx, cy, R * 1.2 + e * Math.hypot(W, H) * 0.6, 0, TAU); c.stroke();
    }
    const ms = t > 2.2;
    if (ms && once(st, 'ms')) { flash('#ff1a1a', 600, 0.7); sfx.gong(); shake(10); }
    spin += dt * (ms ? 1.2 : 1.5 + t * 5);
    const open = t < 0.6 ? easeOut((t - 0.15) / 0.45) : t > 3.6 ? Math.max(0, 1 - (t - 3.6) / 0.35) : 1;
    glow(cx, cy, R * 2.8, [[0, `rgba(255,0,0,${0.3 * fade})`], [1, 'rgba(255,0,0,0)']]);
    drawEye(cx, cy, R, open, () => (ms ? drawMangekyo : drawSharingan)(cx, cy, R, spin));
  } };
}

// 6. АМАТЭРАСУ — қара жалын
function fxAmaterasu() {
  const cx = W / 2, cy = H * 0.42, R = Math.min(W, H) * 0.12, st = {}, fl = Parts();
  tone(0.8, { f0: 300, f1: 120, type: 'triangle', vol: 0.15 });
  return { dur: 4.1, frame(t, dt) {
    const fade = t > 3.6 ? Math.max(0, 1 - (t - 3.6) / 0.5) : 1;
    veil(`rgba(90,6,10,${Math.min(0.6, t * 1.2) * fade})`);
    if (t < 1.1) {
      const open = t < 0.4 ? easeOut(t / 0.4) : 1 - easeIn((t - 0.85) / 0.25);
      drawEye(cx, cy, R, open, () => drawMangekyo(cx, cy, R, t * 0.8));
    }
    if (t > 0.8 && once(st, 'go')) {
      flash('#000', 500, 0.9); shake(12);
      noise(3, { f0: 180, f1: 420, vol: 0.55, att: 0.3 });
      tone(3, { f0: 48, f1: 40, type: 'sawtooth', vol: 0.08 });
    }
    if (t > 0.85 && t < 3.4) {
      for (let i = 0; i < 9; i++)
        fl.add({ x: rand(-40, W + 40), y: H + rand(0, 40), vx: rand(-20, 20), vy: rand(-260, -110), l: 1, ml: rand(0.9, 1.7), s: rand(30, 70) });
      for (let i = 0; i < 5; i++)
        fl.add({ x: cx + rand(-1, 1) * rand(0, W * 0.3), y: H * 0.7 + rand(-40, 60), vx: rand(-15, 15), vy: rand(-220, -90), l: 1, ml: rand(0.8, 1.4), s: rand(25, 55) });
    }
    fl.step(dt, p => { p.vx += Math.sin(t * 7 + p.y * 0.02) * 60 * dt; });
    // қызыл-күрең жиек жарығы
    c.globalCompositeOperation = 'lighter';
    for (const p of fl.a) {
      const r = p.s * (0.4 + 0.6 * p.l);
      c.globalAlpha = 0.18 * p.l * fade;
      c.drawImage(SPR.fireR, p.x - r * 0.9, p.y - r * 1.8, r * 1.8, r * 3.2);
    }
    c.globalCompositeOperation = 'source-over';
    // қара жалын тілдері (жоғары созылған)
    for (const p of fl.a) {
      const r = p.s * (0.35 + 0.65 * p.l);
      c.globalAlpha = Math.min(1, p.l * 1.6) * fade;
      c.drawImage(SPR.black, p.x - r * 0.55, p.y - r * 1.5, r * 1.1, r * 3);
    }
    c.globalAlpha = 1;
  } };
}

// 7. ГААРА — құм табыты (Сабаку Сосо)
function fxSand() {
  const cx = W / 2, cy = H / 2, st = {};
  const n = W * H > 900000 ? 1900 : 1200;
  const M = Math.hypot(W, H) * 0.6, shell = Math.min(W, H) * 0.2;
  const cols = ['#d9b77a', '#c49a5a', '#a87c44', '#ecd29c'];
  const ps = [];
  for (let i = 0; i < n; i++) {
    const rot = rand(0, Math.PI);
    ps.push({ a: rand(0, TAU), r0: rand(M * 0.6, M * 1.1), rt: shell * rand(0.8, 1.05), w: rand(0.8, 1.6),
      s: rand(1.2, 2.8), c: cols[i % 4], z: rand(-1, 1), cr: Math.cos(rot), sr: Math.sin(rot) });
  }
  noise(3.2, { f0: 2600, f1: 1200, type: 'bandpass', q: 0.7, vol: 0.28, att: 0.4 });
  return { dur: 4.2, frame(t, dt) {
    const fade = t > 3.4 ? Math.max(0, 1 - (t - 3.4) / 0.8) : 1;
    veil(`rgba(40,25,5,${Math.min(0.75, t * 0.6) * fade})`);
    if (t > 2.7 && once(st, 'crush')) tone(0.4, { f0: 200, f1: 60, type: 'square', vol: 0.12 });
    if (t > 3.0 && once(st, 'boom')) { sfx.boom(0.8); shake(22); flash('#e6c38a', 500, 0.7); }
    const alpha = t > 3 ? Math.max(0, 1 - (t - 3) / 1) : 1;
    c.globalAlpha = alpha;
    for (const p of ps) {
      let r;
      if (t < 1.8) r = lerp(p.r0, p.rt, easeOut(t / 1.8));
      else if (t < 2.7) r = p.rt * (1 + Math.sin(t * 6 + p.a * 3) * 0.03);
      else if (t < 3.0) r = lerp(p.rt, p.rt * 0.12, easeIn((t - 2.7) / 0.3));
      else r = p.rt * 0.12 + (t - 3) * p.r0 * 1.3;
      p.a += dt * p.w * (t < 2.7 ? 2.6 : 1);
      const x0 = Math.cos(p.a) * r, y0 = Math.sin(p.a) * r * p.z;
      c.fillStyle = p.c;
      c.fillRect(cx + x0 * p.cr - y0 * p.sr, cy + x0 * p.sr + y0 * p.cr, p.s, p.s);
    }
    c.globalAlpha = 1;
  } };
}

// 8. БЬЯКУГАН + ХАККЕШО КАЙТЕН
function fxKaiten() {
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.15, st = {}, spray = Parts();
  const veins = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rand(-0.15, 0.15);
    const sx = cx + Math.cos(a) * R * 2.0, sy = cy + Math.sin(a) * R * 0.95;
    const L = rand(50, 140), pts = [];
    subdiv(sx, sy, sx + Math.cos(a) * L, sy + Math.sin(a) * L * 0.8, 30, pts);
    veins.push([sx, sy, pts]);
  }
  tone(1, { f0: 600, f1: 900, type: 'sine', vol: 0.08 });
  return { dur: 4.0, frame(t, dt) {
    const fade = t > 3.5 ? Math.max(0, 1 - (t - 3.5) / 0.5) : 1;
    veil(`rgba(10,8,25,${Math.min(0.8, t * 1.2) * fade})`);
    if (t < 1.3) {
      const open = t < 0.35 ? easeOut(t / 0.35) : 1 - easeIn((t - 1.05) / 0.25);
      c.strokeStyle = `rgba(200,190,235,${0.8 * open})`; c.lineWidth = 2.2;
      for (const [sx, sy, pts] of veins) {
        c.beginPath(); c.moveTo(sx, sy); for (const p of pts) c.lineTo(p[0], p[1]); c.stroke();
      }
      drawEye(cx, cy, R, open, () => drawByakugan(cx, cy, R));
    }
    if (t > 1.2) {
      if (once(st, 'spin')) {
        noise(2.4, { f0: 500, f1: 1600, type: 'bandpass', q: 2, vol: 0.4, att: 0.15 });
        for (let i = 0; i < 6; i++) sfx.whoosh(0.35, i * 0.35, 0.15);
      }
      const e = t - 1.2, Rm = Math.min(W, H) * 0.3;
      const DR = Rm * easeOut(e / 0.45);
      c.globalCompositeOperation = 'lighter';
      glow(cx, cy, DR * 1.5, [[0, `rgba(160,190,255,${0.35 * fade})`], [0.7, `rgba(120,150,255,${0.15 * fade})`], [1, 'rgba(80,100,255,0)']]);
      c.lineCap = 'round';
      for (let i = 0; i < 30; i++) {
        const rr = DR * (0.2 + (i % 10) / 10 * 0.85), ratio = 0.2 + ((i * 7) % 10) / 10 * 0.8;
        const a0 = e * (14 + (i % 4) * 3) + i * 1.3;
        c.strokeStyle = `rgba(${210 + (i % 3) * 15},225,255,${(0.3 + Math.random() * 0.5) * fade})`;
        c.lineWidth = 1.5 + (i % 3);
        c.beginPath(); c.ellipse(cx, cy, Math.max(1, rr), Math.max(1, rr * ratio), (i % 6) * 0.5, a0, a0 + 2.2); c.stroke();
      }
      if (t < 3.4) for (let i = 0; i < 6; i++) {
        const a = rand(0, TAU);
        spray.add({ x: cx + Math.cos(a) * DR, y: cy + Math.sin(a) * DR, vx: -Math.sin(a) * 600 + Math.cos(a) * 150,
          vy: Math.cos(a) * 600 + Math.sin(a) * 150, l: 1, ml: rand(0.3, 0.6), s: rand(3, 8), drag: 2 });
      }
      spray.step(dt, p => blob(SPR.purple, p.x, p.y, p.s, p.l));
      c.globalCompositeOperation = 'source-over';
    }
  } };
}

// 9. ШИНРА ТЭНСЭЙ — бәрін итеретін толқын
function pushPage() {
  const els = document.querySelectorAll('.card, .hero-card, .seal, .combo, .title, .btn, .lead, .kicker, .sec-head h2, .seq-box');
  els.forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > H) return;
    const dx = r.left + r.width / 2 - W / 2, dy = r.top + r.height / 2 - H / 2;
    const d = Math.hypot(dx, dy) || 1, f = Math.max(120, 520 - d * 0.35);
    el.style.transition = 'transform .35s cubic-bezier(.2,.9,.3,1)';
    el.style.transform = `translate(${dx / d * f}px, ${dy / d * f}px) rotate(${rand(-30, 30)}deg)`;
    setTimeout(() => { el.style.transition = 'transform 1.3s cubic-bezier(.5,0,.2,1)'; el.style.transform = ''; }, 1000);
    setTimeout(() => { el.style.transition = ''; }, 2500);
  });
}
function fxShinra() {
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.14, st = {}, debris = Parts(), hit = 1.5;
  tone(1.5, { f0: 80, f1: 160, type: 'sine', vol: 0.15, att: 1 });
  return { dur: 4.0, frame(t, dt) {
    const fade = t > 3.4 ? Math.max(0, 1 - (t - 3.4) / 0.6) : 1;
    veil(`rgba(15,8,30,${Math.min(0.8, t * 1.4) * fade})`);
    if (t < hit + 0.3) {
      const open = t < 0.4 ? easeOut(t / 0.4) : t > hit ? 1 - (t - hit) / 0.3 : 1;
      glow(cx, cy, R * 3, [[0, 'rgba(160,120,255,.35)'], [1, 'rgba(100,60,255,0)']]);
      drawEye(cx, cy, R, open, () => drawRinnegan(cx, cy, R));
    }
    if (t >= hit) {
      if (once(st, 'hit')) {
        sfx.boom(1); shake(36); flash('#fff', 700, 1); pushPage();
        burst(debris, cx, cy, 300, { spd: [400, 1600], ml: [0.6, 1.4], s: [2, 7], drag: 1.6,
          col: ['#8a7f73', '#5d544b', '#b3a89a', '#d8cfc2'] });
      }
      const e = (t - hit) / 1.4, D = Math.hypot(W, H);
      if (e < 1) {
        for (let k = 0; k < 3; k++) {
          const rr = e * D * (1 - k * 0.12);
          if (rr <= 1) continue;
          const g = c.createRadialGradient(cx, cy, rr * 0.75, cx, cy, rr);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.85, `rgba(220,210,255,${(1 - e) * 0.5})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g; c.beginPath(); c.arc(cx, cy, rr, 0, TAU); c.fill();
        }
      }
      debris.step(dt, p => { c.fillStyle = p.col; c.globalAlpha = p.l; c.fillRect(p.x, p.y, p.s, p.s); c.globalAlpha = 1; });
    }
  } };
}

// 10. КУРАМА РЕЖИМІ — тоғыз құйрық
function fxKurama() {
  const cx = W / 2, cy = H * 0.6, st = {}, aura = Parts();
  const s = Math.min(W, H) / 380, Lmax = Math.min(W, H) * 0.45;
  tone(1.2, { f0: 100, f1: 200, type: 'sawtooth', vol: 0.06, att: 0.8 });
  return { dur: 4.3, frame(t, dt) {
    const fade = t > 3.8 ? Math.max(0, 1 - (t - 3.8) / 0.5) : 1;
    veil(`rgba(25,8,0,${Math.min(0.8, t * 1.2) * fade})`);
    if (t > 1.2 && once(st, 'roar')) {
      tone(1.8, { f0: 95, f1: 42, type: 'sawtooth', vol: 0.22 });
      noise(1.8, { f0: 600, f1: 150, vol: 0.5 });
      shake(20); flash('#ffb21f', 600, 0.6);
    }
    const L = Lmax * easeOut((t - 0.3) / 1.1);
    c.globalCompositeOperation = 'lighter';
    glow(cx, cy - 20 * s, 160 * s, [[0, `rgba(255,190,60,${0.6 * fade})`], [1, 'rgba(255,100,0,0)']]);
    // құйрықтар
    if (L > 4) {
      const bx = cx, by = cy + 20 * s;
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i - 4) * 0.33;
        const w1 = Math.sin(t * 3 + i) * 0.35, w2 = Math.sin(t * 2.4 + i * 1.7) * 0.3;
        const p1 = [bx + Math.cos(a + w1) * L * 0.35, by + Math.sin(a + w1) * L * 0.35];
        const p2 = [bx + Math.cos(a - w1 * 0.6) * L * 0.75, by + Math.sin(a - w1 * 0.6) * L * 0.75];
        const p3 = [bx + Math.cos(a + w2) * L, by + Math.sin(a + w2) * L];
        for (const [lw, col] of [[34, `rgba(255,110,0,${0.3 * fade})`], [18, `rgba(255,170,40,${0.6 * fade})`], [6, `rgba(255,240,180,${0.9 * fade})`]]) {
          c.lineWidth = lw * s * 0.6; c.strokeStyle = col; c.lineCap = 'round';
          c.beginPath(); c.moveTo(bx, by); c.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]); c.stroke();
        }
      }
    }
    if (t < 3.7) for (let i = 0; i < 8; i++)
      aura.add({ x: cx + rand(-38, 38) * s, y: cy + rand(-50, 70) * s, vx: rand(-20, 20), vy: rand(-180, -80), l: 1, ml: rand(0.4, 0.8), s: rand(8, 18) * s });
    aura.step(dt, p => blob(SPR.chakraO, p.x, p.y, p.s * p.l, p.l * fade));
    c.globalCompositeOperation = 'source-over';
    drawNinja(cx, cy - 10 * s, s * 1.1, fade);
    c.globalCompositeOperation = 'lighter';
    glow(cx, cy, 70 * s, [[0, `rgba(255,200,80,${0.35 * fade})`], [1, 'rgba(255,120,0,0)']]);
    c.globalCompositeOperation = 'source-over';
  } };
}

/* =========================================================
   ДЕРЕКТЕР
   ========================================================= */
const SEALS = [
  { k: '子', n: 'Тышқан' }, { k: '丑', n: 'Өгіз' }, { k: '寅', n: 'Жолбарыс' }, { k: '卯', n: 'Қоян' },
  { k: '辰', n: 'Айдаһар' }, { k: '巳', n: 'Жылан' }, { k: '午', n: 'Жылқы' }, { k: '未', n: 'Қошқар' },
  { k: '申', n: 'Маймыл' }, { k: '酉', n: 'Әтеш' }, { k: '戌', n: 'Ит' }, { k: '亥', n: 'Қабан' }
];
const sealName = k => (SEALS.find(s => s.k === k) || {}).n || '';

const JUTSU = [
  { id: 'rasengan', key: '1', kanji: '螺旋丸', name: 'Расенган', hero: 'Наруто', el: 'Чакра', color: '#3fa9ff', signs: [],
    desc: 'Алақанда өте жылдам айналатын чакра шары. Қол белгісіз жасалады.', fx: fxRasengan },
  { id: 'bunshin', key: '2', kanji: '影分身', name: 'Кагэ Бунсин', hero: 'Наруто', el: 'Клон', color: '#ff8a1f', signs: ['未', '巳', '寅'],
    desc: 'Көлеңке клондары. Әр клонның нағыз денесі бар, сосын түтінге айналып жоғалады.', fx: fxBunshin },
  { id: 'chidori', key: '3', kanji: '千鳥', name: 'Чидори', hero: 'Саскэ · Какаши', el: 'Найзағай', color: '#7cc6ff', signs: ['丑', '卯', '申'],
    desc: '«Мың құс». Қолға жиналған найзағай чакрасы мың құстай шырылдайды.', fx: fxChidori },
  { id: 'katon', key: '4', kanji: '豪火球', name: 'Гокакю (от шары)', hero: 'Саскэ · Итачи', el: 'От', color: '#ff5a1f', signs: ['巳', '未', '申', '亥', '午', '寅'],
    desc: 'Учиха руының дәстүрлі техникасы: ауыздан үлкен от шары шығады.', fx: fxKaton },
  { id: 'sharingan', key: '5', kanji: '写輪眼', name: 'Шаринган', hero: 'Саскэ · Итачи', el: 'Доджуцу', color: '#e0262b', signs: [],
    desc: 'Қозғалысты көріп, көшіріп алатын қызыл көз. Соңында Мангекё деңгейіне ауысады.', fx: fxSharingan },
  { id: 'amaterasu', key: '6', kanji: '天照', name: 'Аматэрасу', hero: 'Итачи · Саскэ', el: 'Қара от', color: '#b3122d', signs: [],
    desc: 'Мангекё Шаринганның күшімен шығатын, сөнбейтін қара жалын.', fx: fxAmaterasu },
  { id: 'sand', key: '7', kanji: '砂瀑送葬', name: 'Сабаку Сосо', hero: 'Гаара', el: 'Құм', color: '#d9a95a', signs: [],
    desc: 'Құм табыты: жауды құммен орап алып, жаншиды.', fx: fxSand },
  { id: 'kaiten', key: '8', kanji: '回天', name: 'Хаккешо Кайтен', hero: 'Нэджи · Хината', el: 'Бьякуган', color: '#c9c3ff', signs: [],
    desc: 'Бьякуган жан-жақты көреді, ал айналатын чакра күмбезі иесін қорғайды.', fx: fxKaiten },
  { id: 'shinra', key: '9', kanji: '神羅天征', name: 'Шинра Тэнсэй', hero: 'Пэйн', el: 'Ринеган', color: '#9b7bff', signs: [],
    desc: 'Бәрін итеріп тастайтын құдіретті толқын. Беттегі элементтер де ұшып кетеді!', fx: fxShinra },
  { id: 'kurama', key: '0', kanji: '九喇嘛', name: 'Курама режимі', hero: 'Наруто', el: 'Тоғыз құйрық', color: '#ffb21f', signs: [],
    desc: 'Тоғыз құйрықты түлкінің чакрасы: алтын жалын мен тоғыз құйрық.', fx: fxKurama }
];

const HEROES = [
  { name: 'Узумаки Наруто', av: 'ナ', color: '#ff8a1f', role: 'Жетінші Хокаге',
    text: 'Ешқашан берілмейтін, Коноханың ең шулы ниндзясы. Ішінде Тоғыз құйрықты Курама өмір сүреді.', jutsu: ['rasengan', 'bunshin', 'kurama'] },
  { name: 'Учиха Саскэ', av: 'サ', color: '#5b6cff', role: 'Учиха руының мұрагері',
    text: 'Наруто­ның досы әрі басты қарсыласы. Шаринган мен найзағай чакрасының шебері.', jutsu: ['chidori', 'katon', 'sharingan'] },
  { name: 'Учиха Итачи', av: 'イ', color: '#c0182a', role: 'Акацуки',
    text: 'Саскэнің ағасы. Гендзюцудың және Мангекё Шаринганның данышпаны.', jutsu: ['sharingan', 'amaterasu', 'katon'] },
  { name: 'Хатакэ Какаши', av: 'カ', color: '#8fb3c9', role: 'Көшірмеші ниндзя',
    text: '7-команданың ұстазы. Мыңнан астам техниканы көшірген, Чидоридің авторы.', jutsu: ['chidori', 'sharingan'] },
  { name: 'Гаара', av: '我', color: '#d9a95a', role: 'Бесінші Казекагэ',
    text: 'Құм ауылының басшысы. Құм оны өз еркімен қорғайды.', jutsu: ['sand'] },
  { name: 'Хьюга Нэджи', av: 'ネ', color: '#c9c3ff', role: 'Хьюга руы',
    text: 'Бьякуган иесі, «Жұмсақ жұдырық» стилінің данышпаны.', jutsu: ['kaiten'] },
  { name: 'Пэйн', av: 'ペ', color: '#9b7bff', role: 'Акацуки көшбасшысы',
    text: 'Ринеган иесі. Коноханы бір соққымен жермен-жексен еткен.', jutsu: ['shinra'] }
];
const J = id => JUTSU.find(j => j.id === id);

/* =========================================================
   ІСКЕ ҚОСУ
   ========================================================= */
const signsEl = $('#signs'), jnameEl = $('#jname');
let cur = null, busy = false;

function showSigns(list) {
  return new Promise(res => {
    let i = 0;
    signsEl.classList.add('on');
    const step = () => {
      if (i >= list.length) { setTimeout(() => { signsEl.classList.remove('on'); res(); }, 140); return; }
      signsEl.innerHTML = `<div class="sign"><b>${list[i]}</b><span>${sealName(list[i])}</span></div><div class="count">${i + 1} / ${list.length}</div>`;
      sfx.tick(); i++;
      setTimeout(step, 260);
    };
    step();
  });
}
function showName(j) {
  jnameEl.innerHTML = `<div class="jk" style="--c:${j.color}">${j.kanji}</div><div class="jn">${j.name}!</div>`;
  jnameEl.classList.remove('on'); void jnameEl.offsetWidth; jnameEl.classList.add('on');
}
async function cast(id, skipSigns = false) {
  const j = J(id);
  if (!j || busy) return;
  busy = true;
  document.body.classList.add('casting');
  const card = document.querySelector(`.card[data-cast="${id}"]`);
  if (card) card.classList.add('active');
  if (j.signs.length && !skipSigns) await showSigns(j.signs);
  showName(j);
  await new Promise(res => { cur = j.fx(); cur.t = 0; cur.resolve = res; });
  document.body.classList.remove('casting');
  if (card) card.classList.remove('active');
  busy = false;
}

/* ---------------- ФОН: жапырақтар + чакра ізі ---------------- */
const leaves = [];
const newLeaf = init => ({
  x: rand(0, W), y: init ? rand(0, H) : -20, s: rand(6, 13), vy: rand(20, 50), sw: rand(0.5, 1.5),
  ph: rand(0, TAU), rot: rand(0, TAU), vr: rand(-1.5, 1.5), col: pick(['#3f8f3a', '#5aa846', '#7cbf4a', '#e0a23a', '#c8742a'])
});
for (let i = 0; i < 28; i++) leaves.push(newLeaf(true));
const trail = Parts();
addEventListener('pointermove', e => {
  for (let i = 0; i < 2; i++)
    trail.add({ x: e.clientX, y: e.clientY, vx: rand(-30, 30), vy: rand(-60, -10), l: 1, ml: rand(0.4, 0.8), s: rand(5, 11) });
});
let time = 0;
function drawBg(dt) {
  time += dt;
  b.clearRect(0, 0, W, H);
  for (const l of leaves) {
    l.y += l.vy * dt;
    l.x += (Math.sin(time * l.sw + l.ph) * 30 + 12) * dt;
    l.rot += l.vr * dt;
    if (l.y > H + 20 || l.x > W + 30) Object.assign(l, newLeaf(false), { x: rand(-40, W) });
    b.save(); b.translate(l.x, l.y); b.rotate(l.rot);
    b.fillStyle = l.col; b.globalAlpha = 0.75;
    b.beginPath(); b.ellipse(0, 0, l.s, l.s * 0.42, 0, 0, TAU); b.fill();
    b.strokeStyle = 'rgba(0,0,0,.3)'; b.lineWidth = 1;
    b.beginPath(); b.moveTo(-l.s, 0); b.lineTo(l.s, 0); b.stroke();
    b.restore();
  }
  b.globalAlpha = 1;
  b.globalCompositeOperation = 'lighter';
  trail.step(dt, p => blob(SPR.blue, p.x, p.y, p.s * p.l, p.l * 0.7, b));
  b.globalCompositeOperation = 'source-over';
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  drawBg(dt);
  if (cur) {
    c.clearRect(0, 0, W, H);
    cur.t += dt;
    cur.frame(cur.t, dt);
    if (cur.t >= cur.dur) {
      c.clearRect(0, 0, W, H);
      const r = cur.resolve; cur = null; r();
    }
  }
  shakeStep();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ---------------- БЕТТІ ҚҰРУ ---------------- */
// Узумаки спиралі
(function buildSwirl() {
  let d = 'M0 0';
  for (let a = 0; a < TAU * 3.2; a += 0.08) {
    const r = a * 4.6;
    d += ` L${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  $('#swirl').innerHTML = `<path d="${d}"/><circle cx="0" cy="0" r="96" fill="none" stroke="#ff3b1f" stroke-width="5"/>`;
})();

$('#jutsuGrid').innerHTML = JUTSU.map(j => `
  <button class="card" style="--c:${j.color}" data-cast="${j.id}">
    <span class="key">${j.key}</span>
    <span class="kanji">${j.kanji}</span>
    <span class="name">${j.name}</span>
    <span class="meta">${j.hero} · ${j.el}</span>
    <p>${j.desc}</p>
    ${j.signs.length ? `<span class="signs">${j.signs.join(' ')}</span>` : '<span class="signs none">Қол белгісіз</span>'}
  </button>`).join('');

$('#heroGrid').innerHTML = HEROES.map(h => `
  <div class="hero-card" style="--c:${h.color}">
    <div class="hc-top">
      <div class="hc-av">${h.av}</div>
      <div><div class="hc-name">${h.name}</div><div class="hc-role">${h.role}</div></div>
    </div>
    <p>${h.text}</p>
    <div class="chips">${h.jutsu.map(id => `<button class="chip" data-cast="${id}">${J(id).name}</button>`).join('')}</div>
  </div>`).join('');

// Қол белгілері тренажері
let seq = [];
const COMBOS = JUTSU.filter(j => j.signs.length);
$('#sealBoard').innerHTML = SEALS.map(s => `<button class="seal" data-seal="${s.k}"><b>${s.k}</b><span>${s.n}</span></button>`).join('');

function progress(combo) {
  for (let k = Math.min(combo.length, seq.length); k > 0; k--) {
    if (seq.slice(-k).join('') === combo.slice(0, k).join('')) return k;
  }
  return 0;
}
function renderSeals() {
  $('#seq').innerHTML = seq.length ? seq.map(k => `<i title="${sealName(k)}">${k}</i>`).join('') : '<span class="seq-empty">— бос —</span>';
  $('#combos').innerHTML = COMBOS.map(j => {
    const p = progress(j.signs);
    return `<div class="combo" style="--c:${j.color}">
      <span class="cn">${j.name}</span>
      <span class="cs">${j.signs.map((k, i) => `<i class="${i < p ? 'on' : ''}" title="${sealName(k)}">${k}</i>`).join('')}</span>
      <button class="go" data-cast="${j.id}">Іске қосу</button>
    </div>`;
  }).join('') + '<p class="combo-note">Қалған техникаларға қол белгісі керек емес, карточкасын бассаң болды.</p>';
}
renderSeals();

$('#sealBoard').addEventListener('click', e => {
  const el = e.target.closest('[data-seal]');
  if (!el || busy) return;
  seq.push(el.dataset.seal);
  if (seq.length > 10) seq = seq.slice(-10);
  sfx.tick();
  el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 150);
  const done = COMBOS.find(j => progress(j.signs) === j.signs.length);
  renderSeals();
  if (done) setTimeout(() => { seq = []; renderSeals(); cast(done.id, true); }, 250);
});
$('#seqClear').addEventListener('click', () => { seq = []; renderSeals(); });

// Басулар мен пернелер
document.addEventListener('click', e => {
  const el = e.target.closest('[data-cast]');
  if (el) cast(el.dataset.cast);
});
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const j = JUTSU.find(x => x.key === e.key);
  if (j) cast(j.id);
});
$('#soundBtn').addEventListener('click', e => {
  Snd.on = !Snd.on;
  e.currentTarget.textContent = Snd.on ? '🔊' : '🔇';
});
