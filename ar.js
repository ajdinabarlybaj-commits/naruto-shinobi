'use strict';
/* =========================================================
   AR режимі: камера + MediaPipe (қол, бет, дене силуэті).
   Ым-ишараны танып, эффектті денеге байлап салады.
   Бәрі браузердің ішінде өңделеді, видео ешқайда жіберілмейді.
   ========================================================= */

const MP_VER = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm`;
const MODELS = {
  hand: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  seg: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'
};

// Телефон/планшет: жылдамдық үшін камера мен экран ажыратымдылығын азайтамыз
const IS_MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const stage = $('#stage');
c = stage.getContext('2d');
const video = $('#video');
let W = 0, H = 0, DPR = 1;

/* ---------------- Экран ↔ видео координаталары ---------------- */
// Видео экранды толық жабады (cover) және айнадағыдай көрсетіледі.
let map = { s: 1, ox: 0, oy: 0, vw: 1280, vh: 720 };
function updateMap() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = Math.max(W / vw, H / vh);
  map = { s, vw, vh, ox: (W - vw * s) / 2, oy: (H - vh * s) / 2 };
}
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2);
  W = innerWidth; H = innerHeight;
  stage.width = W * DPR; stage.height = H * DPR;
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  updateMap();
}
addEventListener('resize', resize);
resize();

const toS = p => ({ x: W - (map.ox + p.x * map.vw * map.s), y: map.oy + p.y * map.vh * map.s });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function drawMirrored(src) {
  c.save(); c.translate(W, 0); c.scale(-1, 1);
  c.drawImage(src, map.ox, map.oy, map.vw * map.s, map.vh * map.s);
  c.restore();
}

/* ---------------- Жарқыл, сілкіну, техника аты ---------------- */
const flashEl = $('#flash');
function flash(color = '#fff', dur = 400, op = 0.9) {
  flashEl.style.transition = 'none'; flashEl.style.background = color; flashEl.style.opacity = op;
  void flashEl.offsetWidth;
  flashEl.style.transition = `opacity ${dur}ms ease-out`; flashEl.style.opacity = 0;
}
let shakeAmt = 0;
const shake = a => { shakeAmt = Math.max(shakeAmt, a); };
const jnameEl = $('#jname');
function showName(kanji, name, color) {
  jnameEl.innerHTML = `<div class="jk" style="--c:${color}">${kanji}</div><div class="jn">${name}!</div>`;
  jnameEl.classList.remove('on'); void jnameEl.offsetWidth; jnameEl.classList.add('on');
}

/* ---------------- Үздіксіз дыбыстар ---------------- */
function loopNoise({ f = 800, type = 'lowpass', q = 1, vol = 0.3 } = {}) {
  const dummy = { filter: null, stop() {} };
  if (!Snd.on) return dummy;
  const a = Snd.a; if (!a) return dummy;
  const s = a.createBufferSource(); s.buffer = getNoise(a); s.loop = true;
  const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, a.currentTime);
  g.gain.exponentialRampToValueAtTime(vol, a.currentTime + 0.15);
  s.connect(fl).connect(g).connect(Snd.master); s.start();
  let stopped = false;
  return {
    filter: fl,
    stop() {
      if (stopped) return; stopped = true;
      const t = a.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); s.stop(t + 0.35);
    }
  };
}

/* =========================================================
   БАҚЫЛАУ (MediaPipe)
   ========================================================= */
let handLM = null, faceLM = null, segmenter = null;
const T = { hands: [], face: null };
let lastVT = -1;

const maskCv = document.createElement('canvas'), mctx = maskCv.getContext('2d');
const personCv = document.createElement('canvas'), pctx = personCv.getContext('2d');
const auraCv = document.createElement('canvas'), actx = auraCv.getContext('2d');
let maskImg = null, personReady = false;

const FING = { index: [5, 8], middle: [9, 12], ring: [13, 16], pinky: [17, 20] };
function analyzeHand(lm, label) {
  const P = lm.map(toS);
  const d = (a, b) => dist(P[a], P[b]);
  const size = Math.max(10, d(0, 9));
  const ext = {}, fold = {};
  for (const k in FING) {
    const [m, t] = FING[k];
    const r = d(0, t) / Math.max(1, d(0, m));
    ext[k] = r > 1.55; fold[k] = r < 1.25;
  }
  const allExt = ext.index && ext.middle && ext.ring && ext.pinky;
  const allFold = fold.index && fold.middle && fold.ring && fold.pinky;
  const thumbOut = d(4, 5) > size * 0.6 && d(4, 17) > d(3, 17);
  const up = { x: (P[9].x - P[0].x) / size, y: (P[9].y - P[0].y) / size };
  let g = 'none';
  if (allExt) g = up.y > 0.45 ? 'palmDown' : 'palmUp';
  else if (ext.index && ext.middle && !ext.ring && !ext.pinky) g = 'two';
  else if (allFold && thumbOut && P[4].y < P[3].y && P[4].y < P[5].y - size * 0.25) g = 'thumb';
  else if (allFold) g = 'fist';
  const center = {
    x: (P[0].x + P[5].x + P[9].x + P[13].x + P[17].x) / 5,
    y: (P[0].y + P[5].y + P[9].y + P[13].y + P[17].y) / 5
  };
  return { label, P, size, g, center, up };
}

const EYE_A = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const EYE_B = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
function analyzeFace(lm, bs) {
  const P = lm.map(toS);
  const sh = {};
  if (bs && bs.categories) for (const k of bs.categories) sh[k.categoryName] = k.score;
  const size = Math.max(40, dist(P[10], P[152]));
  const irises = P.length >= 478
    ? [{ c: P[468], r: dist(P[468], P[469]) }, { c: P[473], r: dist(P[473], P[474]) }] : [];
  const eyes = [[EYE_A, 159, 145, 33, 133], [EYE_B, 386, 374, 362, 263]].map(([idx, tp, bt, l, r]) => {
    const poly = idx.map(i => P[i]);
    const cen = { x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length };
    const w = dist(P[l], P[r]);
    let ir = { c: cen, r: w * 0.22 };
    if (irises.length) ir = irises.reduce((best, x) => (dist(x.c, cen) < dist(best.c, cen) ? x : best));
    return { poly, cen, iris: ir.c, r: Math.max(3, ir.r * 1.08), open: dist(P[tp], P[bt]) / Math.max(1, w), low: P[bt] };
  });
  const jaw = sh.jawOpen != null ? sh.jawOpen : clamp(dist(P[13], P[14]) / size * 4, 0, 1);
  return {
    P, size, eyes, jaw, mouth: mid(P[13], P[14]),
    blinkL: sh.eyeBlinkLeft || 0, blinkR: sh.eyeBlinkRight || 0,
    center: mid(P[10], P[152])
  };
}

function track() {
  if (!handLM || video.readyState < 2 || video.currentTime === lastVT) return;
  lastVT = video.currentTime;
  const ts = performance.now();
  try {
    const hr = handLM.detectForVideo(video, ts);
    const hd = hr.handedness || hr.handednesses || [];
    const seen = {};
    T.hands = (hr.landmarks || []).map((lm, i) => {
      let label = (hd[i] && hd[i][0] && hd[i][0].categoryName) || 'H';
      if (seen[label]) label += '2';
      seen[label] = 1;
      return analyzeHand(lm, label);
    });
    const fr = faceLM.detectForVideo(video, ts);
    T.face = fr.faceLandmarks && fr.faceLandmarks[0]
      ? analyzeFace(fr.faceLandmarks[0], fr.faceBlendshapes && fr.faceBlendshapes[0]) : null;
    if (segmenter && needPerson()) segmenter.segmentForVideo(video, ts, onMask);
  } catch (e) { console.warn(e); }
}

function onMask(res) {
  const masks = res.confidenceMasks;
  if (!masks || !masks.length) return;
  const m = masks[masks.length - 1];          // соңғы маска = адам
  const w = m.width, h = m.height, data = m.getAsFloat32Array();
  if (maskCv.width !== w || maskCv.height !== h || !maskImg) {
    for (const cv of [maskCv, personCv, auraCv]) { cv.width = w; cv.height = h; }
    maskImg = mctx.createImageData(w, h);
    maskImg.data.fill(255);
  }
  const px = maskImg.data;
  for (let i = 0, j = 3; i < data.length; i++, j += 4) {
    const v = data[i];
    px[j] = v < 0.35 ? 0 : v > 0.75 ? 255 : ((v - 0.35) * 637) | 0;
  }
  mctx.putImageData(maskImg, 0, 0);
  // адамның қиындысы
  pctx.globalCompositeOperation = 'copy'; pctx.drawImage(video, 0, 0, w, h);
  pctx.globalCompositeOperation = 'destination-in'; pctx.drawImage(maskCv, 0, 0);
  pctx.globalCompositeOperation = 'source-over';
  // аура үшін түрлі-түсті силуэт
  actx.globalCompositeOperation = 'copy'; actx.drawImage(maskCv, 0, 0);
  actx.globalCompositeOperation = 'source-in'; actx.fillStyle = '#ffa31a'; actx.fillRect(0, 0, w, h);
  actx.globalCompositeOperation = 'source-over';
  personReady = true;
}

/* =========================================================
   ТЕХНИКАЛАР ТІЗІМІ
   ========================================================= */
const ARJ = [
  { id: 'rasengan', key: '1', kanji: '螺旋丸', name: 'Расенган', color: '#3fa9ff', e: '✋', how: 'Ашық алақанды камераға көрсет' },
  { id: 'chidori', key: '2', kanji: '千鳥', name: 'Чидори', color: '#7cc6ff', e: '🫳', how: 'Ашық алақанды төмен қарат' },
  { id: 'bunshin', key: '3', kanji: '影分身', name: 'Кагэ Бунсин', color: '#ff8a1f', e: '✌️✌️', how: 'Екі қолда екі саусақ, қолдарды жақындат' },
  { id: 'katon', key: '4', kanji: '豪火球', name: 'Гокакю', color: '#ff5a1f', e: '😮', how: 'Аузыңды кең аш' },
  { id: 'sharingan', key: '5', kanji: '写輪眼', name: 'Шаринган', color: '#e0262b', e: '✌️👁', how: 'Екі саусақты көзге апар. Тағы жасасаң Мангекё қосылады' },
  { id: 'amaterasu', key: '6', kanji: '天照', name: 'Аматэрасу', color: '#b3122d', e: '😉', how: 'Шаринган қосулы кезде бір көзіңді қыс' },
  { id: 'sand', key: '7', kanji: '砂の盾', name: 'Гаараның құмы', color: '#d9a95a', e: '✊✊', how: 'Екі жұдырықты көрсет' },
  { id: 'shinra', key: '8', kanji: '神羅天征', name: 'Шинра Тэнсэй', color: '#9b7bff', e: '🤚🤚', how: 'Екі алақанды алға итер' },
  { id: 'kurama', key: '9', kanji: '九喇嘛', name: 'Курама режимі', color: '#ffb21f', e: '👍👍', how: 'Екі бас бармақты көтер. Қайталасаң өшеді' }
];
const AJ = id => ARJ.find(j => j.id === id);
const HOLD = { rasengan: 0.45, chidori: 0.45, bunshin: 0.5, katon: 0.35, sharingan: 0.55, amaterasu: 0.3, sand: 0.6, shinra: 0.4, kurama: 0.6 };
const G_NAMES = { palmUp: '✋ Ашық алақан', palmDown: '🫳 Алақан төмен', two: '✌️ Екі саусақ', fist: '✊ Жұдырық', thumb: '👍 Бас бармақ', none: '🤏 …' };

/* =========================================================
   ЭФФЕКТТЕР (денеге байланған)
   ========================================================= */
const active = [];
const isActive = id => active.some(e => e.id === id);
const needPerson = () => active.some(e => e.needsPerson);
const handBy = label => T.hands.find(h => h.label === label);
const faceC = () => (T.face ? T.face.center : { x: W / 2, y: H * 0.4 });
const fsize = () => (T.face ? T.face.size : Math.min(W, H) * 0.3);
const bodyC = () => (T.face
  ? { x: T.face.center.x, y: Math.min(H * 0.9, T.face.center.y + T.face.size * 1.3) }
  : { x: W / 2, y: H * 0.62 });
function onEyes(f, drawIris) {
  for (const e of f.eyes) {
    if (e.open < 0.08) continue;
    c.save();
    c.beginPath();
    e.poly.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath(); c.clip();
    drawIris(e.iris.x, e.iris.y, e.r);
    c.restore();
  }
}

// Жалпы жарылыс толқыны
function mkBlast(pos, R, spr, col) {
  const ps = Parts();
  burst(ps, pos.x, pos.y, 160, { spd: [200, 1100], ml: [0.3, 0.8], s: [4, 12], drag: 2.5 });
  return {
    id: 'blast', t: 0,
    update() { return this.t < 0.9; },
    front() {
      const e = this.t / 0.9;
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = `rgba(${col},${1 - e})`; c.lineWidth = 34 * (1 - e);
      c.beginPath(); c.arc(pos.x, pos.y, R + e * Math.hypot(W, H) * 0.6, 0, TAU); c.stroke();
      glow(pos.x, pos.y, R * 3 * (1 - e) + 1, [[0, `rgba(255,255,255,${1 - e})`], [1, `rgba(${col},0)`]]);
      ps.step(this.dt, p => blob(spr, p.x, p.y, p.s, p.l));
    }
  };
}

// 1. РАСЕНГАН — алақанда
function mkRasengan(o) {
  const e = { id: 'rasengan', hand: o.hand || null, manual: !o.hand, t: 0, R: 4, miss: 0,
    size: Math.min(W, H) * 0.12, pos: { ...(o.at || { x: W / 2, y: H / 2 }) }, ps: [] };
  const hum = loopNoise({ f: 500, type: 'bandpass', q: 3, vol: 0.32 });
  sfx.whoosh(0.9);
  const explode = () => {
    hum.stop(); sfx.boom(0.7); shake(18); flash('#bfe6ff', 400, 0.55);
    active.push(mkBlast(e.pos, e.R, SPR.blue, '160,220,255'));
    return false;
  };
  e.cleanup = () => hum.stop();
  e.update = dt => {
    const h = e.hand && handBy(e.hand);
    if (h && h.g === 'palmUp') {
      e.miss = 0;
      e.pos.x = lerp(e.pos.x, h.center.x, 0.5); e.pos.y = lerp(e.pos.y, h.center.y, 0.5);
      e.size = h.size;
    } else e.miss += dt;
    if (e.manual ? e.t > 3.2 : e.miss > 0.35) return explode();
    e.R = lerp(e.R, e.size * 1.05 * Math.min(1, 0.25 + e.t / 0.8), 0.15);
    if (hum.filter) hum.filter.frequency.value = 350 + e.R * 6;
    return true;
  };
  e.front = () => {
    const { x, y } = e.pos, R = e.R * (1 + Math.sin(e.t * 40) * 0.03), t = e.t;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) e.ps.push({ a: rand(0, TAU), r: rand(R * 1.3, R * 2.4), l: 1, s: rand(1, 2.4) });
    for (let i = e.ps.length - 1; i >= 0; i--) {
      const p = e.ps[i];
      p.r -= e.dt * (120 + R * 2.5); p.a += e.dt * (4 + 160 / Math.max(p.r, 15)); p.l -= e.dt * 1.3;
      if (p.r < R * 0.4 || p.l <= 0) { e.ps.splice(i, 1); continue; }
      c.fillStyle = `rgba(150,215,255,${p.l})`;
      c.beginPath(); c.arc(x + Math.cos(p.a) * p.r, y + Math.sin(p.a) * p.r, p.s, 0, TAU); c.fill();
    }
    glow(x, y, R * 2.6, [[0, 'rgba(120,200,255,.4)'], [1, 'rgba(0,80,255,0)']]);
    glow(x, y, R * 1.05, [[0, 'rgba(255,255,255,1)'], [.35, 'rgba(170,225,255,.9)'], [.8, 'rgba(60,150,255,.5)'], [1, 'rgba(30,90,255,0)']]);
    c.lineCap = 'round';
    for (let i = 0; i < 20; i++) {
      const rr = R * (0.3 + ((i * 37) % 10) / 10 * 0.75), ratio = 0.25 + ((i * 53) % 10) / 10 * 0.75;
      const rot = i * 0.9 + t * (i % 2 ? 1.3 : -1.1), sp = (8 + (i % 5) * 3) * (i % 3 ? 1 : -1), a0 = t * sp + i;
      c.strokeStyle = `rgba(${190 + (i % 3) * 20},235,255,${0.35 + Math.random() * 0.55})`;
      c.lineWidth = 1 + (i % 3) * 0.7;
      c.beginPath(); c.ellipse(x, y, Math.max(1, rr), Math.max(1, rr * ratio), rot, a0, a0 + 1.4 + (i % 4) * 0.5); c.stroke();
    }
  };
  return e;
}

// 2. ЧИДОРИ — төмен қараған алақанда
function mkChidori(o) {
  const e = { id: 'chidori', hand: o.hand || null, manual: !o.hand, t: 0, miss: 0, acc: 0,
    size: Math.min(W, H) * 0.12, pos: { ...(o.at || { x: W / 2, y: H * 0.6 }) }, sparks: Parts() };
  const hiss = loopNoise({ f: 4500, type: 'highpass', vol: 0.13 });
  const discharge = () => {
    hiss.stop(); sfx.boom(0.5); shake(18); flash('#cfe9ff', 350, 0.6);
    const p = { ...e.pos };
    active.push({ id: 'blast', t: 0, update() { return this.t < 0.5; }, front() {
      const f = 1 - this.t / 0.5;
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const a = rand(0, TAU);
        lightning(p.x, p.y, p.x + Math.cos(a) * W, p.y + Math.sin(a) * H, 160, 4 * f);
      }
    } });
    return false;
  };
  e.cleanup = () => hiss.stop();
  e.update = dt => {
    const h = e.hand && handBy(e.hand);
    if (h && h.g === 'palmDown') {
      e.miss = 0;
      e.pos.x = lerp(e.pos.x, h.center.x, 0.5); e.pos.y = lerp(e.pos.y, h.center.y, 0.5);
      e.size = h.size;
    } else e.miss += dt;
    if (e.manual ? e.t > 3 : e.miss > 0.35) return discharge();
    e.acc += dt;
    while (e.acc > 0.035) {
      e.acc -= 0.035;
      tone(0.05, { f0: rand(2200, 4800), f1: rand(1200, 2600), type: 'square', vol: 0.03 });
    }
    return true;
  };
  e.front = () => {
    const { x, y } = e.pos, s = e.size, k = easeOut(e.t / 0.5);
    c.fillStyle = 'rgba(20,40,120,.12)'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    glow(x, y, s * 3 * k, [[0, 'rgba(120,190,255,.45)'], [1, 'rgba(40,80,255,0)']]);
    const n = 5 + ((e.t * 3) | 0) % 6;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), L = rand(0.8, 2.6) * s * k;
      lightning(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, L * 0.3, rand(1, 2.4));
    }
    if (Math.random() < 0.06) {
      const a = rand(0, TAU);
      lightning(x, y, x + Math.cos(a) * W, y + Math.sin(a) * H, 180, 2.5);
      flash('#9cf', 100, 0.18);
    }
    glow(x, y, Math.max(1, s * 0.6 * k * rand(0.8, 1.2)), [[0, '#fff'], [.4, 'rgba(200,235,255,.9)'], [1, 'rgba(80,160,255,0)']]);
    for (let i = 0; i < 3; i++)
      e.sparks.add({ x, y, vx: rand(-400, 400), vy: rand(-400, 250), l: 1, ml: rand(0.2, 0.5), s: rand(1, 2.5), g: 700 });
    e.sparks.step(e.dt, p => { c.fillStyle = `rgba(190,230,255,${p.l})`; c.fillRect(p.x, p.y, p.s, p.s); });
  };
  return e;
}

// 3. КАГЭ БУНСИН — өзіңнің тірі клондарың
function mkBunshin() {
  const D = 7;
  const clones = W > H * 1.1
    ? [{ dx: -0.27, sc: 0.93, d: 0.1 }, { dx: 0.27, sc: 0.93, d: 0.25 }, { dx: -0.47, sc: 0.8, d: 0.4 }, { dx: 0.47, sc: 0.8, d: 0.55 }]
    : [{ dx: -0.3, sc: 0.85, d: 0.1 }, { dx: 0.3, sc: 0.85, d: 0.25 }];
  const e = { id: 'bunshin', needsPerson: true, t: 0, st: {}, smoke: Parts() };
  const pt = cl => {
    const f = faceC();
    return { x: W / 2 + cl.dx * W + (f.x - W / 2) * cl.sc, y: H + (f.y - H) * cl.sc };
  };
  const poof = cl => {
    const p = pt(cl), s = fsize() * cl.sc;
    burst(e.smoke, p.x, p.y + s * 0.6, 22, { spd: [s * 0.4, s * 1.4], ml: [0.6, 1], s: [s * 0.25, s * 0.5], drag: 3, grow: s * 0.5 });
  };
  e.update = () => {
    clones.forEach((cl, i) => {
      if (e.t >= cl.d && once(e.st, 'in' + i)) { poof(cl); sfx.poof(); }
      if (e.t >= D + i * 0.12 && once(e.st, 'out' + i)) { poof(cl); sfx.poof(); }
    });
    return e.t < D + 1.5;
  };
  e.behind = () => {
    if (!personReady) return;
    clones.forEach((cl, i) => {
      const a = clamp((e.t - cl.d - 0.12) / 0.2, 0, 1);
      if (a <= 0 || e.t >= D + i * 0.12) return;
      c.save(); c.globalAlpha = a;
      c.translate(W / 2 + cl.dx * W, H); c.scale(cl.sc, cl.sc); c.translate(-W / 2, -H);
      drawMirrored(personCv);
      c.restore();
    });
  };
  e.front = () => e.smoke.step(e.dt, p => blob(SPR.puff, p.x, p.y, p.s, p.l * 0.95));
  return e;
}

// 4. КАТОН: ГОКАКЮ — аузыңнан от шары
function mkKaton() {
  const e = { id: 'katon', t: 0, fire: Parts(), core: 0, emitting: true, stopped: false, m: { x: W / 2, y: H / 2 } };
  const roar = loopNoise({ f: 600, type: 'lowpass', vol: 0.6 });
  tone(2.5, { f0: 70, f1: 45, type: 'sawtooth', vol: 0.07 });
  e.cleanup = () => roar.stop();
  e.update = dt => {
    const f = T.face;
    e.emitting = f ? (f.jaw > 0.22 || e.t < 0.8) && e.t < 4.5 : e.t < 2;
    if (f) e.m = f.mouth;
    if (e.emitting) {
      const s = fsize();
      e.core = lerp(e.core, s * 0.55, 0.12);
      shake(4);
      const n = Math.round(170 * dt * 3);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), sp = rand(60, 320) * s / 220;
        e.fire.add({ x: e.m.x + rand(-5, 5), y: e.m.y + rand(-5, 5), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8 - s * 0.3,
          l: 1, ml: rand(0.6, 1.1), s: rand(0.06, 0.12) * s, grow: rand(0.9, 1.7) * s, drag: 1.4 });
      }
    } else {
      e.core = lerp(e.core, 0, 0.2);
      if (!e.stopped) { e.stopped = true; roar.stop(); sfx.boom(0.4); }
    }
    return !(e.stopped && e.fire.a.length === 0);
  };
  e.front = () => {
    if (e.emitting) { c.fillStyle = 'rgba(255,110,20,.13)'; c.fillRect(0, 0, W, H); }
    e.fire.step(e.dt, p => {
      const age = 1 - p.l;
      if (age > 0.6) blob(SPR.smoke, p.x, p.y - age * 30, p.s * 1.1, p.l * 1.4);
    });
    c.globalCompositeOperation = 'lighter';
    for (const p of e.fire.a) {
      const age = 1 - p.l;
      const spr = age < 0.12 ? SPR.fireW : age < 0.35 ? SPR.fireY : age < 0.6 ? SPR.fireO : SPR.fireR;
      if (age < 0.8) blob(spr, p.x, p.y, p.s, p.l * 0.55);
    }
    if (e.core > 2) glow(e.m.x, e.m.y, e.core, [[0, 'rgba(255,255,220,.95)'], [.4, 'rgba(255,190,40,.7)'], [1, 'rgba(255,80,0,0)']]);
  };
  return e;
}

// 5. ШАРИНГАН — өз көзіңде
function mkSharingan() {
  const e = { id: 'sharingan', t: 0, level: 1, spin: 0 };
  sfx.whoosh(0.6, 0, 0.2); tone(1.2, { f0: 300, f1: 150, type: 'triangle', vol: 0.15 });
  flash('#ff1a1a', 450, 0.35);
  e.update = dt => { e.spin += dt * (e.level === 1 ? 2.5 + Math.max(0, 1.5 - e.t) * 6 : 1.2); return !e.dead && e.t < 90; };
  e.front = () => {
    const f = T.face; if (!f) return;
    const pulse = e.lvT != null ? Math.max(0, 1 - (e.t - e.lvT) / 1.2) : Math.max(0, 1 - e.t / 1.2);
    c.globalCompositeOperation = 'lighter';
    for (const eye of f.eyes) {
      if (eye.open < 0.08) continue;
      glow(eye.iris.x, eye.iris.y, eye.r * 2.4, [[0, 'rgba(255,0,0,.4)'], [1, 'rgba(255,0,0,0)']]);
      if (pulse > 0) {
        c.strokeStyle = `rgba(255,40,40,${pulse})`; c.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          c.beginPath(); c.arc(eye.iris.x, eye.iris.y, eye.r * (1.5 + (1 - pulse) * (8 + k * 6)), 0, TAU); c.stroke();
        }
      }
    }
    c.globalCompositeOperation = 'source-over';
    onEyes(f, (x, y, r) => (e.level === 1 ? drawSharingan : drawMangekyo)(x, y, r, e.spin));
  };
  return e;
}

// 6. АМАТЭРАСУ — қара жалын + көзден аққан қан
function mkAmaterasu() {
  const f = T.face, fc = faceC();
  const side = fc.x < W / 2 ? 1 : -1;
  const e = { id: 'amaterasu', needsPerson: true, t: 0, fl: Parts(),
    target: { x: W / 2 + side * W * 0.28, y: H * 0.6 },
    eyeIdx: f ? (f.eyes[0].open < f.eyes[1].open ? 0 : 1) : 0 };
  flash('#000', 500, 0.85); shake(10);
  const rumble = loopNoise({ f: 260, type: 'lowpass', vol: 0.55 });
  tone(3, { f0: 48, f1: 40, type: 'sawtooth', vol: 0.08 });
  e.cleanup = () => rumble.stop();
  e.update = () => {
    if (e.t < 5) {
      const spread = W * 0.08 + e.t * W * 0.05;
      for (let i = 0; i < 8; i++)
        e.fl.add({ x: e.target.x + rand(-1, 1) * spread, y: e.target.y + rand(-0.05, 0.3) * H, vx: rand(-15, 15), vy: rand(-240, -100), l: 1, ml: rand(0.8, 1.5), s: rand(25, 60) });
      for (let i = 0; i < 5; i++)
        e.fl.add({ x: rand(-40, W + 40), y: H + rand(0, 40), vx: rand(-20, 20), vy: rand(-240, -100), l: 1, ml: rand(0.8, 1.6), s: rand(28, 65) });
    } else rumble.stop();
    return e.t < 5 || e.fl.a.length > 0;
  };
  const drawFlames = () => {
    e.fl.step(e.dt, p => { p.vx += Math.sin(e.t * 7 + p.y * 0.02) * 60 * e.dt; });
    c.globalCompositeOperation = 'lighter';
    for (const p of e.fl.a) {
      const r = p.s * (0.4 + 0.6 * p.l);
      c.globalAlpha = 0.2 * p.l;
      c.drawImage(SPR.fireR, p.x - r * 0.9, p.y - r * 1.8, r * 1.8, r * 3.2);
    }
    c.globalCompositeOperation = 'source-over';
    for (const p of e.fl.a) {
      const r = p.s * (0.35 + 0.65 * p.l);
      c.globalAlpha = Math.min(1, p.l * 1.6);
      c.drawImage(SPR.black, p.x - r * 0.55, p.y - r * 1.5, r * 1.1, r * 3);
    }
    c.globalAlpha = 1;
  };
  e.behind = () => {
    c.fillStyle = `rgba(90,0,10,${Math.min(0.35, e.t) * (e.t > 5 ? Math.max(0, 1 - (e.t - 5) / 1) : 1)})`;
    c.fillRect(0, 0, W, H);
    drawFlames();
  };
  e.front = () => {
    const f2 = T.face; if (!f2) return;
    const eye = f2.eyes[e.eyeIdx], len = Math.min(1, e.t / 1.4) * f2.size * 0.42;
    const alpha = e.t > 5.5 ? Math.max(0, 1 - (e.t - 5.5) / 0.8) : 1;
    if (alpha <= 0) return;
    c.strokeStyle = `rgba(150,0,0,${0.9 * alpha})`; c.lineWidth = Math.max(2, f2.size * 0.014); c.lineCap = 'round';
    c.beginPath(); c.moveTo(eye.low.x, eye.low.y);
    for (let k = 1; k <= 10; k++) c.lineTo(eye.low.x + Math.sin(k * 1.3) * f2.size * 0.008, eye.low.y + (len * k) / 10);
    c.stroke();
    c.fillStyle = `rgba(150,0,0,${0.9 * alpha})`;
    c.beginPath(); c.arc(eye.low.x, eye.low.y + len, c.lineWidth * 1.1, 0, TAU); c.fill();
  };
  return e;
}

// 7. ГААРАНЫҢ ҚҰМЫ — денені айнала құйын
function mkSand() {
  const e = { id: 'sand', needsPerson: true, t: 0, ps: [] };
  const cols = ['#d9b77a', '#c49a5a', '#a87c44', '#ecd29c'];
  const M = Math.hypot(W, H) * 0.7;
  for (let i = 0; i < 1500; i++) {
    const tilt = rand(-0.35, 0.35);
    e.ps.push({ a: rand(0, TAU), r0: rand(M * 0.6, M), rt: rand(0.9, 1.5), w: rand(1.5, 3) * (Math.random() < 0.85 ? 1 : -1),
      z: rand(0.15, 0.4), yo: rand(-1.4, 1.2), cr: Math.cos(tilt), sr: Math.sin(tilt), s: rand(1.2, 2.8), c: cols[i % 4], x: 0, y: 0, d: 0 });
  }
  const hiss = loopNoise({ f: 2400, type: 'bandpass', q: 0.7, vol: 0.28 });
  e.cleanup = () => hiss.stop();
  e.update = dt => {
    const b = bodyC(), s = fsize(), t = e.t;
    if (t > 5 && once(e, '_end')) { hiss.stop(); sfx.whoosh(0.8, 0, 0.35); }
    for (const p of e.ps) {
      let r;
      const target = p.rt * s * 1.25;
      if (t < 1.4) r = lerp(p.r0, target, easeOut(t / 1.4));
      else if (t < 5) r = target * (1 + Math.sin(t * 5 + p.a * 2) * 0.04);
      else r = target + (t - 5) * p.r0 * 0.9;
      p.a += dt * p.w * (t < 5 ? 1 : 0.4);
      const x0 = Math.cos(p.a) * r, y0 = Math.sin(p.a) * r * p.z;
      p.x = b.x + x0 * p.cr - y0 * p.sr;
      p.y = b.y + p.yo * s + x0 * p.sr + y0 * p.cr;
      p.d = Math.sin(p.a);
    }
    return t < 6.5;
  };
  const draw = front => {
    c.globalAlpha = e.t > 5 ? Math.max(0, 1 - (e.t - 5) / 1.5) : 1;
    for (const p of e.ps) {
      if ((p.d >= 0) !== front) continue;
      c.fillStyle = p.c; c.fillRect(p.x, p.y, p.s, p.s);
    }
    c.globalAlpha = 1;
  };
  e.behind = () => {
    c.fillStyle = `rgba(60,40,10,${Math.min(0.3, e.t * 0.3)})`; c.fillRect(0, 0, W, H);
    draw(false);
  };
  e.front = () => draw(true);
  return e;
}

// 8. ШИНРА ТЭНСЭЙ — екі алақаннан толқын
function mkShinra(o) {
  const at = o.at || { x: W / 2, y: H / 2 };
  const e = { id: 'shinra', t: 0, debris: Parts() };
  sfx.boom(1); shake(34); flash('#fff', 600, 0.95);
  burst(e.debris, at.x, at.y, 260, { spd: [400, 1600], ml: [0.6, 1.3], s: [2, 7], drag: 1.6, col: ['#8a7f73', '#5d544b', '#b3a89a', '#d8cfc2'] });
  e.update = () => e.t < 2.6;
  e.front = () => {
    const ev = e.t / 1.4, D = Math.hypot(W, H), fade = Math.max(0, 1 - e.t / 2.6);
    c.fillStyle = `rgba(40,20,80,${0.25 * fade})`; c.fillRect(0, 0, W, H);
    if (ev < 1) for (let k = 0; k < 3; k++) {
      const rr = ev * D * (1 - k * 0.12);
      if (rr <= 1) continue;
      const g = c.createRadialGradient(at.x, at.y, rr * 0.75, at.x, at.y, rr);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.85, `rgba(220,210,255,${(1 - ev) * 0.55})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(at.x, at.y, rr, 0, TAU); c.fill();
    }
    e.debris.step(e.dt, p => { c.fillStyle = p.col; c.globalAlpha = p.l; c.fillRect(p.x, p.y, p.s, p.s); c.globalAlpha = 1; });
    if (T.face && e.t < 2.4) onEyes(T.face, (x, y, r) => drawRinnegan(x, y, r));
  };
  return e;
}

// 9. КУРАМА РЕЖИМІ — денеңде алтын аура, артыңда 9 құйрық
function mkKurama() {
  const e = { id: 'kurama', needsPerson: true, t: 0, ending: false, et: 0, aura: Parts() };
  tone(1.8, { f0: 95, f1: 42, type: 'sawtooth', vol: 0.22 });
  noise(1.8, { f0: 600, f1: 150, vol: 0.5 });
  shake(16); flash('#ffb21f', 500, 0.5);
  const hum = loopNoise({ f: 300, type: 'lowpass', vol: 0.18 });
  e.cleanup = () => hum.stop();
  e.end = () => { e.ending = true; hum.stop(); sfx.poof(); };
  e.update = dt => {
    if (e.t > 12 && !e.ending) e.end();
    if (e.ending) { e.et += dt; return e.et < 0.6; }
    return true;
  };
  const k = () => (e.ending ? Math.max(0, 1 - e.et / 0.6) : Math.min(1, e.t / 0.5));
  e.behind = () => {
    const b = bodyC(), s = fsize(), K = k();
    // тоғыз құйрық
    const L = s * 2.7 * easeOut(e.t / 1.1) * K;
    if (L > 4) {
      const bx = b.x, by = b.y + s * 0.3;
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i - 4) * 0.36;
        const w1 = Math.sin(e.t * 3 + i) * 0.35, w2 = Math.sin(e.t * 2.4 + i * 1.7) * 0.3;
        const p1 = [bx + Math.cos(a + w1) * L * 0.35, by + Math.sin(a + w1) * L * 0.35];
        const p2 = [bx + Math.cos(a - w1 * 0.6) * L * 0.75, by + Math.sin(a - w1 * 0.6) * L * 0.75];
        const p3 = [bx + Math.cos(a + w2) * L, by + Math.sin(a + w2) * L];
        for (const [lw, col] of [[0.2, `rgba(255,110,0,${0.3 * K})`], [0.11, `rgba(255,170,40,${0.6 * K})`], [0.035, `rgba(255,240,180,${0.9 * K})`]]) {
          c.lineWidth = lw * s; c.strokeStyle = col;
          c.beginPath(); c.moveTo(bx, by); c.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]); c.stroke();
        }
      }
    }
    // силуэттің айналасындағы аура
    if (personReady) {
      c.globalCompositeOperation = 'lighter';
      c.filter = 'blur(16px)';
      for (const sc of [1.09, 1.04]) {
        c.save(); c.globalAlpha = 0.85 * K;
        c.translate(b.x, b.y); c.scale(sc, sc); c.translate(-b.x, -b.y);
        drawMirrored(auraCv);
        c.restore();
      }
      c.filter = 'none';
    }
    c.globalCompositeOperation = 'source-over';
  };
  e.front = () => {
    const b = bodyC(), s = fsize(), K = k();
    if (!e.ending) for (let i = 0; i < 7; i++) {
      const a = rand(0, TAU);
      e.aura.add({ x: b.x + Math.cos(a) * s * rand(0.5, 1.1), y: b.y + Math.sin(a) * s * 1.3 - s * 0.3,
        vx: rand(-20, 20), vy: rand(-200, -80), l: 1, ml: rand(0.4, 0.8), s: rand(0.04, 0.09) * s });
    }
    c.globalCompositeOperation = 'lighter';
    e.aura.step(e.dt, p => blob(SPR.chakraO, p.x, p.y, p.s * p.l, p.l * K));
    c.globalCompositeOperation = 'source-over';
    // түлкі көздері
    if (T.face) onEyes(T.face, (x, y, r) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#ffe27a'); g.addColorStop(0.6, '#ff9a10'); g.addColorStop(1, '#a34400');
      c.globalAlpha = K; c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.fillStyle = '#1a0800'; c.beginPath(); c.ellipse(x, y, r * 0.2, r * 0.8, 0, 0, TAU); c.fill();
      c.globalAlpha = 1;
    });
  };
  return e;
}

const MAKERS = { rasengan: mkRasengan, chidori: mkChidori, bunshin: mkBunshin, katon: mkKaton, sharingan: mkSharingan,
  amaterasu: mkAmaterasu, sand: mkSand, shinra: mkShinra, kurama: mkKurama };

function trigger(id, o = {}) {
  const j = AJ(id);
  if (id === 'sharingan') {
    const s = active.find(e => e.id === 'sharingan');
    if (s) {
      if (s.level === 1) {
        s.level = 2; s.lvT = s.t; flash('#ff0000', 500, 0.5); sfx.gong(); shake(8);
        showName('万華鏡写輪眼', 'Мангекё Шаринган', j.color);
      } else s.dead = true;
      return;
    }
  }
  if (id === 'kurama') {
    const k = active.find(e => e.id === 'kurama' && !e.ending);
    if (k) { k.end(); return; }
  }
  if (['bunshin', 'sand', 'shinra', 'amaterasu', 'katon'].includes(id) && isActive(id)) return;
  if ((id === 'rasengan' || id === 'chidori') && !o.hand && T.hands[0] && !active.some(e => e.hand === T.hands[0].label)) {
    o = { hand: T.hands[0].label, at: T.hands[0].center };
  }
  showName(j.kanji, j.name, j.color);
  active.push(MAKERS[id](o));
}

/* =========================================================
   ЫМ-ИШАРАНЫ ТАНУ
   ========================================================= */
let pend = { key: null, id: null, t: 0, fired: false, at: null };
const sharinganOn = () => isActive('sharingan');

function detect() {
  const hs = T.hands, f = T.face;
  const handBusy = active.some(e => e.hand);
  if (hs.length === 2) {
    const [a, b2] = hs;
    const at = mid(a.center, b2.center);
    const near = dist(a.center, b2.center) < (a.size + b2.size) * 1.8;
    if (a.g === 'two' && b2.g === 'two' && near) return { id: 'bunshin', at };
    if (a.g === 'fist' && b2.g === 'fist') return { id: 'sand', at };
    if (a.g === 'thumb' && b2.g === 'thumb') return { id: 'kurama', at };
    if (a.g === 'palmUp' && b2.g === 'palmUp' && !handBusy) return { id: 'shinra', at };
  }
  if (f) for (const h of hs)
    if (h.g === 'two' && f.eyes.some(e => dist(h.P[8], e.cen) < f.size * 0.45)) return { id: 'sharingan', at: h.P[8] };
  if (f && sharinganOn() && Math.abs(f.blinkL - f.blinkR) > 0.45 && Math.min(f.blinkL, f.blinkR) < 0.35)
    return { id: 'amaterasu', at: f.center };
  if (f && f.jaw > 0.45 && !isActive('katon')) return { id: 'katon', at: f.mouth };
  for (const h of hs) {
    if (active.some(e => e.hand === h.label)) continue;
    if (h.g === 'palmUp' && hs.length === 1) return { id: 'rasengan', at: h.center, hand: h.label };
    if (h.g === 'palmUp' && hs.length === 2 && hs.some(o => o !== h && o.g !== 'palmUp')) return { id: 'rasengan', at: h.center, hand: h.label };
    if (h.g === 'palmDown') return { id: 'chidori', at: h.center, hand: h.label };
  }
  return null;
}

function updateGesture(dt) {
  const cand = detect();
  const key = cand ? cand.id + (cand.hand || '') : null;
  if (key === pend.key) { pend.t += dt; if (cand) pend.at = cand.at; }
  else pend = { key, id: cand && cand.id, hand: cand && cand.hand, t: 0, fired: false, at: cand && cand.at };
  if (cand && !pend.fired && pend.t >= HOLD[cand.id]) {
    pend.fired = true;
    trigger(cand.id, { hand: cand.hand, at: cand.at });
  }
}

/* ---------------- HUD ---------------- */
const sealLabel = $('#sealLabel'), sealBar = $('#sealBar');
let hudT = 0;
function updateHud(dt) {
  hudT += dt;
  const prog = pend.id && !pend.fired ? clamp(pend.t / HOLD[pend.id], 0, 1) : pend.fired ? 1 : 0;
  sealBar.style.width = (prog * 100).toFixed(0) + '%';
  sealBar.style.background = pend.id ? AJ(pend.id).color : 'var(--orange)';
  if (hudT < 0.12) return;
  hudT = 0;
  let txt;
  if (pend.id) txt = `${AJ(pend.id).e} ${AJ(pend.id).name}${pend.fired ? ' ✓' : '…'}`;
  else if (T.hands.length) txt = T.hands.map(h => G_NAMES[h.g]).join('  +  ');
  else txt = T.face ? 'Қолыңды камераға көрсет' : 'Камераға қара 👀';
  if (sealLabel.textContent !== txt) sealLabel.textContent = txt;
  document.querySelectorAll('.g-item').forEach(el => el.classList.toggle('live', isActive(el.dataset.k)));
}
function drawCharge() {
  if (!pend.id || pend.fired || pend.t < 0.05 || !pend.at) return;
  const p = clamp(pend.t / HOLD[pend.id], 0, 1), j = AJ(pend.id);
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 7;
  c.beginPath(); c.arc(pend.at.x, pend.at.y, 38, 0, TAU); c.stroke();
  c.strokeStyle = j.color; c.lineWidth = 5;
  c.beginPath(); c.arc(pend.at.x, pend.at.y, 38, -Math.PI / 2, -Math.PI / 2 + p * TAU); c.stroke();
}

/* ---------------- Қаңқа (дебаг) ---------------- */
let debug = false;
const HAND_CONN = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
function drawDebug() {
  c.lineWidth = 2; c.font = '600 14px Rubik, sans-serif';
  for (const h of T.hands) {
    c.strokeStyle = 'rgba(0,255,170,.8)';
    c.beginPath();
    for (const [a, b2] of HAND_CONN) { c.moveTo(h.P[a].x, h.P[a].y); c.lineTo(h.P[b2].x, h.P[b2].y); }
    c.stroke();
    c.fillStyle = '#fff';
    for (const p of h.P) { c.beginPath(); c.arc(p.x, p.y, 3, 0, TAU); c.fill(); }
    c.fillStyle = '#0fa'; c.fillText(`${h.label}: ${h.g}`, h.P[0].x + 8, h.P[0].y + 20);
  }
  const f = T.face;
  if (f) {
    c.strokeStyle = 'rgba(255,200,0,.8)';
    for (const e of f.eyes) {
      c.beginPath(); e.poly.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.stroke();
      c.beginPath(); c.arc(e.iris.x, e.iris.y, e.r, 0, TAU); c.stroke();
    }
    c.fillStyle = '#fc0';
    c.fillText(`ауыз ${(f.jaw * 100) | 0}%  көз ${(f.blinkL * 100) | 0}/${(f.blinkR * 100) | 0}`, f.mouth.x + 12, f.mouth.y + 30);
  }
}

/* =========================================================
   НЕГІЗГІ ЦИКЛ
   ========================================================= */
let lastT = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  track();
  if (!needPerson()) personReady = false;
  updateGesture(dt);

  for (let i = active.length - 1; i >= 0; i--) {
    const e = active[i];
    e.t += dt; e.dt = dt;
    let alive;
    try { alive = e.update(dt) !== false && !e.dead; } catch (err) { console.error(err); alive = false; }
    if (!alive) { if (e.cleanup) e.cleanup(); active.splice(i, 1); }
  }

  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.clearRect(0, 0, W, H);
  let sx = 0, sy = 0;
  if (shakeAmt > 0.4) { sx = rand(-1, 1) * shakeAmt; sy = rand(-1, 1) * shakeAmt; shakeAmt *= 0.9; } else shakeAmt = 0;
  c.save(); c.translate(sx, sy);
  if (video.readyState >= 2) drawMirrored(video);
  for (const e of active) if (e.behind) { c.save(); try { e.behind(); } catch (err) { console.error(err); } c.restore(); }
  if (personReady && needPerson()) drawMirrored(personCv);
  for (const e of active) if (e.front) { c.save(); try { e.front(); } catch (err) { console.error(err); } c.restore(); }
  if (debug) drawDebug();
  drawCharge();
  c.restore();

  updateHud(dt);
  requestAnimationFrame(loop);
}

/* =========================================================
   ІСКЕ ҚОСУ
   ========================================================= */
const statusEl = $('#status');
const setStatus = (t, err) => { statusEl.textContent = t; statusEl.classList.toggle('err', !!err); };

async function start() {
  const btn = $('#startBtn');
  btn.disabled = true;
  Snd.a; // дыбысты пайдаланушы басқан сәтте ашамыз
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomedia');
    setStatus('Камера қосылуда…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: IS_MOBILE ? 640 : 1280 }, height: { ideal: IS_MOBILE ? 480 : 720 } }, audio: false
    });
    video.srcObject = stream;
    await video.play();
    updateMap();
    video.addEventListener('loadedmetadata', updateMap);
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    setStatus(e.message === 'nomedia'
      ? 'Бұл браузер камераны қолдамайды. Chrome немесе Edge-те ашып көр.'
      : 'Камераға рұқсат берілмеді. Адрес жолындағы 🔒/📷 белгісін басып, камераға рұқсат бер.', true);
    return;
  }
  try {
    setStatus('Нейрожелілер жүктелуде… (алғашқы рет 10–30 секунд)');
    const vision = await import(VISION_URL);
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    const make = async (Cls, opts) => {
      try { return await Cls.createFromOptions(fileset, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); }
      catch (e) { return await Cls.createFromOptions(fileset, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); }
    };
    [handLM, faceLM] = await Promise.all([
      make(vision.HandLandmarker, { baseOptions: { modelAssetPath: MODELS.hand }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 }),
      make(vision.FaceLandmarker, { baseOptions: { modelAssetPath: MODELS.face }, runningMode: 'VIDEO', numFaces: 1,
        outputFaceBlendshapes: true })
    ]);
    // Сегментация міндетті емес: жүктелмесе, клон/аура жоқ болады, қалғаны жұмыс істейді
    make(vision.ImageSegmenter, { baseOptions: { modelAssetPath: MODELS.seg }, runningMode: 'VIDEO',
      outputConfidenceMasks: true, outputCategoryMask: false })
      .then(s => { segmenter = s; })
      .catch(err => console.warn('Сегментация жүктелмеді:', err));
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    setStatus('Нейрожелілер жүктелмеді. Интернетті тексеріп, қайта көр.', true);
    return;
  }
  $('#startScreen').classList.add('hidden');
}

$('#startBtn').addEventListener('click', start);

// Төменгі нұсқаулық: батырманы басқанда техника қолмен қосылады
$('#guide').innerHTML = ARJ.map(j => `
  <button class="g-item" data-k="${j.id}" style="--c:${j.color}">
    <kbd>${j.key}</kbd>
    <span class="g-e">${j.e}</span>
    <b>${j.name}</b>
    <small>${j.how}</small>
  </button>`).join('');
$('#guide').addEventListener('click', e => {
  const el = e.target.closest('[data-k]');
  if (el) trigger(el.dataset.k, { at: el.dataset.k === 'shinra' ? { x: W / 2, y: H / 2 } : undefined });
});
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const j = ARJ.find(x => x.key === e.key);
  if (j) trigger(j.id);
});
$('#dbgBtn').addEventListener('click', e => { debug = !debug; e.currentTarget.classList.toggle('on', debug); });
$('#soundBtn').addEventListener('click', e => { Snd.on = !Snd.on; e.currentTarget.textContent = Snd.on ? '🔊' : '🔇'; });

requestAnimationFrame(loop);
