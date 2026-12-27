const $ = (id) => document.getElementById(id);
const api = window.bridge;
const stage = $('stage');
const g = stage.getContext('2d');
const artCanvas = $('art');
const ag = artCanvas.getContext('2d');

// ---------- 설정 ----------
const defaults = { autoColor: true, accent: '#e8343f', glitch: 0, size: 1, offset: 0, react: true, autoLyrics: true, clientId: 'ed892c6f275e41879f50e4f5cb9c6b7f', fps: '144' };
const cfg = { ...defaults, ...JSON.parse(localStorage.getItem('cfg') || '{}') };
const saveCfg = () => localStorage.setItem('cfg', JSON.stringify(cfg));

// ---------- 데모 곡 (직접 지은 가사) ----------
const DEMO_LRC = `[00:00.50]Tonight the city draws a line
[00:03.60]from every window to your light
[00:07.00]별빛을 따라 너에게 가
[00:10.40]조용히 이어지는 밤
[00:13.80]stay with me a little longer
[00:17.20]until the morning finds us
[00:21.00]`;
const demoSongs = [
  { id: 'demo', title: 'Demo Constellation', colors: ['#ff2d75', '#7b2dff', '#19d3ff', '#ffd23f'], points: 8, bg: '#09040f' },
  { id: 'demo2', title: 'Second Orbit', colors: ['#ff8a1f', '#ffd23f', '#ff3b30', '#fff1d6'], points: 6, bg: '#120802' },
  { id: 'demo3', title: 'Third Signal', colors: ['#2dffb3', '#19a8ff', '#c8ff3d', '#eafff6'], points: 11, bg: '#02100d' },
];
let demoIndex = 0;
const demoState = () => ({
  track: { ...demoSongs[demoIndex], artist: '데모 모드', duration: 24, art: null },
  playing: true, progress: 0,
});

// ---------- 상태 ----------
let track = null;
let playing = false;
let base = 0;          // 마지막으로 확인한 재생 위치
let baseAt = 0;        // 그때의 performance.now()
let lines = [];
let prevArt = null;
let artAt = 0;
let art = null;        // 앨범 그림 (canvas 또는 img)
let accent = [232, 52, 63];
let albumColor = accent;
let view = 'auto';     // auto | art | lyrics
let demoMode = true;
let lyricsMissing = null; // 가사를 못 찾은 곡 id
let level = 0;         // 0~1 현재 소리 크기
let beat = 0;          // 박자 순간 값, 서서히 줄어듦
let pulse = 0;         // 새 단어가 나올 때마다 앨범이 반응

const position = () => Math.min(base + (playing ? (performance.now() - baseAt) / 1000 : 0), track?.duration ?? 0);

function notice(text) { $('notice').textContent = text || ''; }

// ---------- 앨범 그림 ----------
function demoArt(song = demoSongs[0]) {
  const c = document.createElement('canvas');
  c.width = c.height = 640;
  const x = c.getContext('2d');
  x.fillStyle = song.bg; x.fillRect(0, 0, 640, 640);
  x.translate(320, 320);
  song.colors.forEach((color, ring) => {
    x.strokeStyle = color;
    x.lineWidth = 14 - ring * 2.5;
    x.beginPath();
    for (let k = 0; k <= song.points * 2; k++) {
      const t = (k / (song.points * 2)) * Math.PI * 2 + ring * 0.2;
      const d = (k % 2 ? 0.42 : 1) * (275 - ring * 56);
      x.lineTo(Math.cos(t) * d, Math.sin(t) * d);
    }
    x.stroke();
  });
  x.fillStyle = '#fff';
  x.fillRect(-13, -13, 26, 26);
  return c;
}

function dominant(img) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data;
  let r = 0, gr = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]);
    const sat = max - Math.min(d[i], d[i + 1], d[i + 2]);
    const k = (sat / 255) ** 2 + 0.01; // 선명한 색을 우선
    r += d[i] * k; gr += d[i + 1] * k; b += d[i + 2] * k; w += k;
  }
  const rgb = [r / w, gr / w, b / w];
  const lift = 200 / Math.max(...rgb, 1); // 어두운 앨범도 배경에서 보이게
  return rgb.map((v) => Math.round(Math.min(255, v * lift)));
}

function setArt(img) {
  prevArt = art;
  artAt = performance.now();
  art = img;
  try { albumColor = dominant(img); } catch { albumColor = [120, 120, 140]; }
}

function loadArt(url, id) {
  if (!url) return setArt(demoArt(demoSongs.find((s) => s.id === id)));
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => { if (track?.id === id) setArt(img); };
  img.onerror = () => { if (track?.id === id) setArt(demoArt()); };
  img.src = url;
}

// ---------- 곡 상태 반영 ----------
async function setTrack(next) {
  track = next;
  lines = [];
  dropWords();
  trans = null;
  current = -1;
  $('title').textContent = next?.title || '재생 중인 곡이 없어';
  $('artist').textContent = next?.artist || '스포티파이에서 곡을 틀어줘';
  if (!next) return;
  loadArt(next.art, next.id);
  if (!next.id.startsWith('demo') && !localStorage.getItem('aligned:' + next.id)) {
    const mine = await api.lyrics(next);
    if (track?.id !== next.id) return;
    if (mine.ok && mine.mine) localStorage.removeItem('lrc:' + next.id);
  }
  const own = localStorage.getItem('lrc:' + next.id);
  if (own) { lines = parseLrc(own); notice(''); return; }
  if (next.id.startsWith('demo')) { lines = parseLrc(DEMO_LRC); return; }
  notice('가사 찾는 중…');
  const res = await api.lyrics(next);
  if (track?.id !== next.id || localStorage.getItem('lrc:' + next.id)) return; // 그새 곡이 바뀜
  lines = res.ok ? parseLrc(res.lrc) : [];
  if (res.ok && !lines.length) {
    lyricsMissing = next.id;
    if (res.plain) localStorage.setItem('plain:' + next.id, res.plain);
  }
  notice(!res.ok ? '가사를 가져오지 못했어' : lines.length ? '' : '가사가 없는 곡이야 · 들으면서 만들게');
}

const ICON = { pause: 'M4 3h3v10H4zM9 3h3v10H9z', play: 'M4 3l9 5-9 5z' };
function playIcon() { $('playBtn').innerHTML = `<svg viewBox="0 0 16 16"><path d="${playing ? ICON.pause : ICON.play}"/></svg>`; }

let holdUntil = 0;
// 글자는 떠오르는 시간이 있어 부르는 순간보다 조금 먼저 시작해야 맞아 보인다
const LEAD = 0.35;
function apply(s) {
  if (s.track?.id !== track?.id) setTrack(s.track);
  if (performance.now() < holdUntil) return; // 방금 누른 조작이 스포티파이에 반영되기 전
  playing = !!s.playing;
  const p = s.progress || 0;
  // 작은 차이는 무시해서 가사가 튀지 않게 한다.
  // 크게 어긋나면 바로 맞추고, 작은 어긋남은 조금씩 당겨 맞춘다 (가사가 튀지 않게)
  const off = p - position();
  if (Math.abs(off) > 0.3 || !playing) { base = p; baseAt = performance.now(); }
  else base += off * 0.4;
  playIcon();
}

let polling = false;
async function poll() {
  if (demoMode || polling) return;
  polling = true;
  try {
    const s = await api.state();
    if (s.ok) apply(s);
    else if (s.status === 401) { demoMode = true; playing = false; setTrack(null); notice('연결이 끊겼어. 다시 연결해줘'); }
    else if (s.status !== 429) notice(s.message || '스포티파이 응답이 없어');
  } finally { polling = false; }
}
// 윈도우에서 읽은 상태를 받아 온다 (서버에 묻는 것이 아니라서 자주 받아도 된다)
setInterval(poll, 800);
// 곡이 끝나는 순간에는 기다리지 않고 바로 다음 곡을 묻는다
let endAsked = '';
setInterval(() => {
  if (demoMode || !playing || !track || endAsked === track.id || track.duration - position() > 0.15) return;
  endAsked = track.id;
  setTimeout(poll, 250);
}, 100);

function startDemo() {
  demoMode = true;
  apply(demoState());
  base = 0; baseAt = performance.now();
}

async function control(action, value) {
  if (action === 'toggle') action = playing ? 'pause' : 'play';
  if (demoMode) {
    if (!track) return;
    if (action === 'prev' || action === 'next') {
      demoIndex = (demoIndex + (action === 'next' ? 1 : 2)) % demoSongs.length;
      return startDemo();
    }
    const p = action === 'seek' ? value : position();
    base = p; baseAt = performance.now();
    if (action === 'play' || action === 'pause') playing = action === 'play';
    playIcon();
    return;
  }
  // 누르자마자 화면이 바뀌어야 눌린 느낌이 난다. 실패하면 다음 poll 이 되돌린다.
  if (action === 'play' || action === 'pause' || action === 'seek') {
    base = action === 'seek' ? value : position();
    baseAt = performance.now();
    if (action !== 'seek') playing = action === 'play';
    playIcon();
    holdUntil = performance.now() + 1600;
  }
  const res = await api.control(action, value);
  if (!res.ok) notice(res.message || '조작하지 못했어');
  if (!res.ok) holdUntil = 0;
  setTimeout(poll, action === 'next' || action === 'prev' ? 350 : 1700);
}

// ---------- 별자리 ----------
let current = -1;

function seeded(n) {
  let s = (n * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- 이어지는 별자리 ----------
// 점들은 사라졌다 다시 생기지 않는다. 줄이 바뀌면 다음 자리로 미끄러져 가고 단어만 갈아 끼운다.
const SWELL = 4200;        // 고조 구간 길이
let climaxAt = -1e9;
let lastClimax = -1e9;
let slowLevel = 0;
let lastFrame = 0;
let dt = 16;

const ease = (v) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3;
// 프레임 수와 상관없이 같은 속도로 목표에 다가간다
const toward = (v, target, ms) => v + (target - v) * (1 - Math.exp(-dt / ms));

function climax(now = performance.now()) {
  if (now - lastClimax < 20000) return;
  climaxAt = lastClimax = now;
  if (now - shiftAt > 4000) shift(now, true);
}
// 0 → 1 → 0 으로 부드럽게 부풀었다 가라앉는 값
function swell(now) {
  const t = now - climaxAt;
  return t < 0 || t > SWELL ? 0 : Math.sin((t / SWELL) * Math.PI) ** 2;
}
// 후렴: 두 번 이상 나오는 줄이 이어지기 시작하는 곳
function isChorusStart(i) {
  const text = (l) => l.words.map((w) => w.text).join(' ').toLowerCase();
  const repeated = (k) => k >= 0 && lines.filter((l) => text(l) === text(lines[k])).length > 1;
  return repeated(i) && !repeated(i - 1);
}

// 단어가 튀어나올 때마다 점 하나가 새 자리에 생기고, 앞 점에서 선이 뻗어 이어진다.
// 선은 통째로 지우지 않는다. 오래된 꼬리만 조용히 짧아진다.
const KEEP = 7;
const chain = [];      // 점: { x, y, tx, ty (화면 높이 단위, 앨범 중심 기준), text, born, line, wob }
let spawned = 0;       // 지금 줄에서 이미 나온 단어 수
let sinceShift = 0;    // 마지막 큰 전환 뒤에 지난 줄 수
let shiftAt = -1e9;    // 큰 전환 시각
let shiftDir = 1;
let zoom = 1, zoomTo = 1, tilt = 0, tiltTo = 0;

// 표지는 움직이지 않는다. 둘레에 모서리 액자만 둔다.
function drawFrame(W, H) {
  g.save();
  g.translate(W / 2, H * 0.54);
  g.strokeStyle = `rgb(${accent.map((v) => Math.round(120 + v * 0.53)).join(',')})`;
  g.lineWidth = 1.5;
  g.globalAlpha = 0.6;
  const s = H * 0.172, arm = H * 0.035;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    g.beginPath();
    g.moveTo(sx * s, sy * (s - arm)); g.lineTo(sx * s, sy * s); g.lineTo(sx * (s - arm), sy * s);
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1;
}

function dropWords() {
  chain.forEach((n) => { n.line = -2; });
  spawned = 0;
}

const CLEAR = 0.245;   // 표지 중심에서 비워 두는 거리 (화면 높이 단위)
const crosses = (a, b) => {
  for (let k = 1; k < 12; k++) {
    const x = a.tx + (b.tx - a.tx) * (k / 12), y = a.ty + (b.ty - a.ty) * (k / 12);
    if (Math.abs(x) < 0.19 && Math.abs(y) < 0.19) return true;
  }
  return false;
};

// 앨범(가운데)과 시계(위)를 피해 화면 안으로 넣는다.
function keepOut(p, limX) {
  p.tx = Math.max(-limX, Math.min(limX, p.tx));
  p.ty = Math.max(-0.33, Math.min(0.33, p.ty));
  if (Math.abs(p.tx) < CLEAR && Math.abs(p.ty) < CLEAR) {
    if (Math.abs(p.tx) > Math.abs(p.ty)) p.tx = p.tx < 0 ? -CLEAR : CLEAR;
    else p.ty = p.ty < 0 ? -CLEAR : CLEAR;
  }
  return p;
}

// 앞 점에서 적당히 떨어지고, 최근 단어들과 겹치지 않는 무작위 자리
function pickSpot(limX) {
  const prev = chain[chain.length - 1];
  let best = null, bestScore = -1e9;
  for (let k = 0; k < 24; k++) {
    const p = keepOut({ tx: (Math.random() * 2 - 1) * limX, ty: Math.random() * 0.71 - 0.33 }, limX);
    let score = Math.random() * 0.1;
    if (prev) score -= Math.abs(Math.hypot(p.tx - prev.tx, p.ty - prev.ty) - 0.38) + (crosses(prev, p) ? 3 : 0);
    for (const n of chain.slice(-7)) score -= Math.max(0, 0.24 - Math.hypot((p.tx - n.tx) * 0.7, p.ty - n.ty)) * 4;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// 구간이 바뀔 때 쓰는 전환. 같은 것이 연달아 나오지 않게 섞어서 하나씩 꺼낸다.
const KINDS = ['zoom', 'gather', 'wave', 'flip', 'ring'];
const BIG = ['gather', 'ring', 'zoom'];   // 드롭·후렴용
let bag = [], trans = null, lastKind = '', pending = null;
const SHIFT_GAP = 9000;
const smooth = (v) => { const c = Math.min(1, Math.max(0, v)); return c * c * c * (c * (c * 6 - 15) + 10); };
const mix = (x, y, u) => x + (y - x) * u;

function pickKind(big) {
  if (big) { const from = BIG.filter((k) => k !== lastKind); return from[Math.floor(Math.random() * from.length)]; }
  if (!bag.length) bag = KINDS.slice().sort(() => Math.random() - 0.5);
  if (bag[0] === lastKind) bag.push(bag.shift());
  return bag.shift();
}

let softUntil = 0;
const SCENE_KINDS = ['cliff', 'vortex', 'crawl', 'bloom', 'rise', 'flame', 'twoface', 'surf', 'pendulum', 'call', 'diamond'];
function shift(now, big, forced) {
  if (forced) figures.cancel(now);
  if (!forced) {
    if (figures.active()) return;
    if (trans && now - trans.start < trans.dur) return;
    if (now - shiftAt < SHIFT_GAP) return;
    if (now - finAt < 2200) { pending = { big }; return; }
  }
  pending = null;
  if (trans && now - trans.start < trans.dur) softUntil = now + 1400; // 전환 중에 끼어들면 천천히 넘어간다
  shiftAt = now;
  sinceShift = 0;
  shiftDir = -shiftDir;
  lastKind = forced || pickKind(big);
  trans = { kind: lastKind, start: now, dur: { ring: 4600, vortex: 7000, crawl: 7000, bloom: 7500, rise: 6000, flame: 6500, twoface: 6000, cliff: 9000, surf: 6500, pendulum: 7000, call: 6000, diamond: 6500 }[lastKind] || 3400, peak: 6.5, dir: shiftDir };
  const limX = Math.min((stage.width / stage.height) * 0.4, 0.72);
  if (lastKind === 'flip') chain.forEach((n) => { n.x = -n.x; n.tx = -n.tx; });
  if (lastKind === 'gather') {
    const turn = shiftDir * (0.9 + Math.random() * 0.8);
    chain.forEach((n) => {
      const x = n.tx / limX, y = n.ty / 0.33;
      n.tx = (x * Math.cos(turn) - y * Math.sin(turn)) * limX;
      n.ty = (x * Math.sin(turn) + y * Math.cos(turn)) * 0.33;
      keepOut(n, limX);
    });
  }
}

// 전환 중인 점의 위치(표지 중심 기준). 점마다 조금씩 늦게 따라와 뻣뻣하지 않다.
function moveIn(now, px, py, index, total, node) {
  if (!trans) return [px, py];
  if (!trans.seat) trans.seat = new Map();
  // 전환이 시작될 때 있던 점만 대형에 들어간다. 나중에 나온 단어는 제자리에 뜬다
  if (!trans.seat.has(node) && now - trans.start > 60) return [px, py];
  if (!trans.seat.has(node)) trans.seat.set(node, { i: index, count: total, at: now, ang: Math.atan2(py / 0.31, px / 0.36) });
  const seat = trans.seat.get(node);
  const i = seat.i, count = seat.count;
  const raw = (now - trans.start) / trans.dur;
  const u = Math.min(1, Math.max(0, raw * 1.3 - (i / Math.max(1, count)) * 0.3));
  const e = Math.sin(Math.PI * smooth(u));
  const dir = trans.dir;
  const turn = (x, y, ang, k) => [(x * Math.cos(ang) - y * Math.sin(ang)) * k, (x * Math.sin(ang) + y * Math.cos(ang)) * k];
  switch (trans.kind) {
    case 'zoom': return turn(px, py, dir * e * 0.25, 1 + e * 0.3);
    case 'gather': {
      const near = CLEAR / Math.max(0.05, Math.hypot(px, py));
      const k = u < 0.45 ? mix(1, near, smooth(u / 0.45)) : u < 0.72 ? mix(near, 1.12, smooth((u - 0.45) / 0.27)) : mix(1.12, 1, smooth((u - 0.72) / 0.28));
      return turn(px, py, dir * e * 0.5, k);
    }
    case 'wave': return [px + Math.cos(u * Math.PI * 4 - i * 0.8) * 0.045 * e, py + Math.sin(u * Math.PI * 4 - i * 0.8) * 0.12 * e];
    case 'flip': return [px * -Math.cos(Math.PI * smooth(u)), py];
    case 'ring': {
      // 지금 있는 방향 그대로 원 위에 올라가, 천천히 돌고, 천천히 내려온다
      const ang = seat.ang + trans.dir * smooth(u) * Math.PI * 1.3;
      const f = smooth(u / 0.38) * (1 - smooth((u - 0.62) / 0.38));
      const r = Math.hypot(px / 0.36, py / 0.31);
      const from = Math.atan2(py / 0.31, px / 0.36);
      const turnBy = Math.atan2(Math.sin(ang - from), Math.cos(ang - from));
      const nowR = mix(r, 1, f), nowA = from + turnBy * f;
      return [Math.cos(nowA) * nowR * 0.36, Math.sin(nowA) * nowR * 0.31];
    }
    case 'cliff': {
      // 벼랑에 늘어섬 → 하나씩 추락 → 표지 둘레로 끌어모으며 점점 빨리 돎 → "더"에서 한 번에 터짐
      const s = (now - trans.start) / 1000, P = trans.peak;
      const k = count > 1 ? i / (count - 1) : 0.5;
      const set = smooth(s / 1.4), drop = Math.min(1, Math.max(0, (s - 1.9 - (count - 1 - i) * 0.16) / 0.8)) ** 2;
      const lx = mix(-0.62, 0.34, k) + drop * 0.3, ly = mix(-0.27, 0.36, drop);
      let x = mix(px, lx, set), y = mix(py, ly, set);
      const climb = smooth((s - 4) / 2);
      const tense = Math.max(0, Math.min(1, (s - 4) / Math.max(1, P - 4)));
      const ang = k * Math.PI * 2 + tense * tense * Math.PI * 3;
      const r = mix(0.36, 0.255, tense);
      x = mix(x, Math.cos(ang) * r * 1.15, climb); y = mix(y, Math.sin(ang) * r, climb);
      const out = ease((s - P) / 0.45), home = smooth((s - P - 0.5) / 1.3);
      x *= 1 + out * 0.75; y *= 1 + out * 0.3;
      return [mix(x, px, home), mix(y, py, home)];
    }
    case 'vortex': {
      // 하나씩 소용돌이에 감겨 들어갔다가, 감긴 순서대로 바깥으로 풀려난다
      const k = i / Math.max(1, count - 1);
      const pull = smooth((u - k * 0.18) / 0.35), free = smooth((u - 0.58 - k * 0.16) / 0.26);
      const ang = k * Math.PI * 3 + u * u * Math.PI * 4;
      const r = mix(0.5 - k * 0.1, 0.255 + k * 0.06, smooth(u / 0.6));
      const x = mix(px, Math.cos(ang) * r * 1.25, pull), y = mix(py, Math.sin(ang) * r * 0.8, pull);
      return [mix(x, px, free), mix(y, py, free)];
    }
    case 'crawl': {
      // 한 줄로 서서 몸을 좌우로 흔들며 화면 아래를 기어간다
      const set = smooth(u / 0.2), back = smooth((u - 0.78) / 0.22);
      const along = -0.95 + u * 1.5 + (i / Math.max(1, count - 1)) * 0.75;
      const x = mix(px, Math.max(-0.7, Math.min(0.7, along)), set);
      const y = mix(py, 0.3 + Math.sin(along * 14 - u * 16) * 0.055, set);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'bloom': {
      // 다섯 꽃잎 모양으로 피어 천천히 돌다가, 꽃잎이 하나씩 흔들리며 떨어진다
      const k = i / Math.max(3, count);
      const th = k * Math.PI * 2 + u * 1.1 - Math.PI / 2;
      const r = 0.3 + 0.11 * Math.cos(5 * k * Math.PI * 2);
      const open = smooth((u - k * 0.12) / 0.28);
      let x = mix(px, Math.cos(th) * r * 1.3, open), y = mix(py, Math.sin(th) * r, open);
      const fall = smooth((u - 0.55 - k * 0.15) / 0.25);
      x += Math.sin(u * 22 + i * 2) * 0.06 * fall; y = mix(y, 0.35, fall);
      const back = smooth((u - 0.86) / 0.14);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'rise': {
      // 아래에서 V 자 대형을 지어 위로 날아올랐다가 내려앉는다
      const rank = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      const form = smooth(u / 0.25), up = smooth((u - 0.3) / 0.4), back = smooth((u - 0.74) / 0.26);
      const fx = side * rank * 0.13 + Math.sin(up * Math.PI) * 0.16;
      const fy = mix(0.27, -0.33, up) + rank * 0.035 + Math.sin(u * 18 - rank) * 0.012;
      const x = mix(px, fx, form), y = mix(py, fy, form);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'flame': {
      // 아래에 낮게 깔렸다가 불길처럼 번갈아 솟으며 점점 높아진다
      const k = i / Math.max(1, count - 1);
      const set = smooth(u / 0.22), back = smooth((u - 0.8) / 0.2);
      const tall = (i % 2 ? 0.13 : 0.03) * smooth((u - 0.2) / 0.5) * (1 + 0.5 * Math.sin(u * 30 + i * 2.4));
      const x = mix(px, mix(-0.66, 0.66, k), set), y = mix(py, 0.36 - tall, set);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'twoface': {
      // 양쪽이 두 개의 호를 이루었다가, 위아래로 엇갈리며 자리를 맞바꾼다
      const half = Math.ceil(count / 2), side = i < half ? -1 : 1;
      const k = side < 0 ? i / Math.max(1, half - 1) : 1 - (i - half) / Math.max(1, count - half - 1);
      const form = smooth(u / 0.25), swap = smooth((u - 0.38) / 0.34), back = smooth((u - 0.78) / 0.22);
      const th = Math.PI * swap;
      const bx = side * (0.4 + 0.12 * Math.sin(k * Math.PI)), by = -0.28 + k * 0.56;
      const sx = bx * Math.cos(th), sy = by + Math.sin(th) * (side * 0.34 - by);
      const x = mix(px, sx, form), y = mix(py, sy, form);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'surf': {
      // 아래에 깔린 줄에 큰 파도가 왼쪽에서 오른쪽으로 두 번 지나간다
      const k = i / Math.max(1, count - 1);
      const set = smooth(u / 0.2), back = smooth((u - 0.82) / 0.18);
      const crest = Math.exp(-((k - (((u - 0.15) * 2.8) % 1.5 - 0.25)) ** 2) / 0.025);
      const x = mix(px, mix(-0.7, 0.7, k) - crest * 0.04, set), y = mix(py, 0.36 - crest * 0.23, set);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'pendulum': {
      // 귀걸이처럼 양쪽에 두 줄로 드리워 흔들린다
      const half = Math.ceil(count / 2), side = i < half ? -1 : 1, j = side < 0 ? i : i - half;
      const form = smooth(u / 0.25), back = smooth((u - 0.8) / 0.2);
      const len = (j / Math.max(1, half - 1)) * 0.6;
      const ang = Math.sin(u * 15) * 0.32 * (1 - u * 0.5) * (j / Math.max(1, half - 1));
      const x = mix(px, side * 0.5 + Math.sin(ang) * len, form), y = mix(py, -0.29 + Math.cos(ang) * len, form);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'call': {
      // 표지 둘레에 둥글게 모여, 전화벨처럼 두 번씩 퍼졌다 모인다
      const s = (now - trans.start) / 1000, ang = (i / Math.max(3, count)) * Math.PI * 2 - Math.PI / 2;
      const form = smooth(u / 0.22), back = smooth((u - 0.82) / 0.18);
      const beatAt = s % 2;
      const ringing = beatAt < 1 ? Math.sin(beatAt * Math.PI * 2) ** 2 : 0;
      const r = 0.29 + ringing * 0.09;
      const x = mix(px, Math.cos(ang) * r * 1.35, form), y = mix(py, Math.sin(ang) * r, form);
      return [mix(x, px, back), mix(y, py, back)];
    }
    case 'diamond': {
      // 마름모를 이루고 반 바퀴 미끄러지며 한 번 크게 벌어진다
      const form = smooth(u / 0.25), back = smooth((u - 0.8) / 0.2);
      const p = (((i / Math.max(3, count) + smooth((u - 0.3) / 0.45) * 0.5) % 1) + 1) % 1 * 4;
      const corner = [[0, -0.37], [0.66, 0], [0, 0.37], [-0.66, 0]];
      const a = corner[Math.floor(p) % 4], b = corner[(Math.floor(p) + 1) % 4], f = p - Math.floor(p);
      const big = 1 + 0.12 * Math.sin(Math.PI * smooth((u - 0.3) / 0.45));
      const x = mix(px, mix(a[0], b[0], f) * big, form), y = mix(py, mix(a[1], b[1], f) * big, form);
      return [mix(x, px, back), mix(y, py, back)];
    }
    default: return [px, py];
  }
}

let encored = false;
let zoomMid = 1, tiltMid = 0, hook = 0, hookTo = 0;
function updateLines(t, now) {
  let idx = -1;
  for (let i = 0; i < lines.length && lines[i].start <= t; i++) idx = i;
  if (idx === current) return;
  const before = current;
  current = idx;
  spawned = 0;
  if (idx < 0) return;
  // 줄마다 화면이 살짝 다가가거나 기운다.
  zoomTo = 0.94 + Math.random() * 0.14;
  tiltTo = (Math.random() - 0.5) * 0.12;
  const gap = idx > 0 ? lines[idx].start - lines[idx - 1].words[lines[idx - 1].words.length - 1].t : 0;
  sinceShift += 1;
  if (isChorusStart(idx)) { climax(now); if (now - shiftAt > 4000) shift(now, true); }
  else if (before >= 0 && chain.length && (gap > 3.2 || sinceShift >= 6)) shift(now);
  const next = lines[idx + 1];
  const lastAt = lines[idx].words[lines[idx].words.length - 1].t;
  playScene(idx, now);
  const said = (l) => l.words.map((w) => w.text).join(' ').toLowerCase();
  hookTo = lines.filter((l) => said(l) === said(lines[idx])).length > 1 ? 1 : 0;
  burst = isRapid(lines[idx]);
  // 같은 가사가 바로 이어 나오면 가끔은 지우지 않고, 그 자리에서 다시 켜며 한 바퀴 돈다
  const words = lines[idx].words, tail = chain.slice(-words.length);
  const encore = !encored && idx === before + 1 && before >= 0 && words.length >= 3 && said(lines[idx]) === said(lines[before])
    && tail.length === words.length && tail.every((n) => n.line === before) && Math.random() < 0.6;
  encored = encore;
  if (encore) {
    tail.forEach((n, k) => { n.line = idx; n.at = words[k].t; n.cut = false; n.brk = null; }); // 다시 이어야 하는 선은 되살린다
    burst = true;
    spawned = burstSize = words.length;
    if (!trans) shift(now, false, 'ring');
  }
  ending = !next || next.start - lastAt > 2.2 || isChorusStart(idx + 1) || sinceShift >= 5;
}

function playScene(idx, now) {
  const full = (track?.title || '').toLowerCase(), title = full.replace(/\s*\([^)]*\)\s*$/, '');
  const who = (track?.artist || '').toLowerCase();
  const scene = SCENES.find((s) => (s.title.includes(title) || s.title.includes(full)) && (!s.artist || who.includes(s.artist)));
  if (!scene) return;
  let pick = 0; // at 에 가장 가까이 시작하는 줄
  lines.forEach((l, k) => { if (Math.abs(l.start - scene.at) < Math.abs(lines[pick].start - scene.at)) pick = k; });
  if (idx !== pick) return;
  shift(now, false, scene.kind);
  if (!scene.until) return;
  const last = lines.find((l) => l.start >= scene.until);
  if (!last) return;
  // "더"는 그 줄의 마지막 단어. 그때까지 끌고 가서 터뜨린다
  trans.peak = Math.max(5, last.words[last.words.length - 1].t - lines[idx].start);
  trans.dur = (trans.peak + 1.9) * 1000;
}

// 속사포: 한 줄의 단어가 많고 빠르면 한꺼번에 펼쳐 놓고, 부르는 순서대로 켠다
let burst = false, burstSize = 0;
function isRapid(line) {
  const w = line.words;
  return w.length >= 6 && (w.length - 1) / Math.max(0.3, w[w.length - 1].t - w[0].t) >= 3.2;
}

// 속사포 펼침: 정해 둔 모양 없이 매번 새로 뽑는다.
// 지키는 것만: 바로 앞 단어에서 적당히 떨어진 곳, 글자끼리 안 겹침, 선이 서로 안 엇갈림, 커버·곡 제목을 안 지나감.
function burstSpots(n, limX) {
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const covered = (x, y) => Math.abs(x) < 0.25 && y > -0.245 && y < 0.27;
  const through = (a, b) => [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].some((k) => covered(a.tx + (b.tx - a.tx) * k, a.ty + (b.ty - a.ty) * k));
  const turn = (a, b, c) => Math.sign((b.tx - a.tx) * (c.ty - a.ty) - (b.ty - a.ty) * (c.tx - a.tx));
  const cross = (a, b, c, d) => turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b);
  const room = (p, q) => Math.hypot((p.tx - q.tx) / 1.9, p.ty - q.ty); // 글자는 옆으로 길다

  for (let tries = 0; tries < 80; tries++) {
    // 이번 판의 성격도 무작위: 걸음 길이, 꺾이는 정도
    const step = rand(0.17, 0.34) * (n > 12 ? 0.85 : 1), swing = rand(0.5, 2.2);
    const spots = [];
    let heading = rand(0, Math.PI * 2), stuck = false;
    while (spots.length < n && !stuck) {
      const last = spots[spots.length - 1];
      stuck = true;
      for (let c = 0; c < 60; c++) {
        let p, h = heading;
        if (!last) p = { tx: rand(-limX, limX), ty: rand(-0.31, 0.37) };
        else {
          h = heading + rand(-swing, swing) * (c > 30 ? 2 : 1); // 막히면 더 크게 꺾는다
          const d = step * rand(0.7, 1.7);
          p = { tx: last.tx + Math.cos(h) * d, ty: last.ty + Math.sin(h) * d * 0.75 };
        }
        if (Math.abs(p.tx) > limX || p.ty < -0.31 || p.ty > 0.37 || covered(p.tx, p.ty)) continue;
        if (spots.some((q) => room(p, q) < 0.082)) continue;
        if (last && through(last, p)) continue;
        if (last && spots.slice(0, -2).some((q, k) => cross(last, p, q, spots[k + 1]))) continue;
        spots.push(p); heading = h; stuck = false;
        break;
      }
    }
    if (spots.length === n) return spots;
  }
  // 아주 드물게 못 뽑으면 커버 둘레를 무작위 지점부터 돈다
  const from = rand(0, Math.PI * 2), way = Math.random() < 0.5 ? 1 : -1;
  return Array.from({ length: n }, (_, k) => {
    const th = from + way * (k / n) * Math.PI * 2, r = rand(0.29, 0.36);
    return { tx: Math.cos(th) * Math.min(limX, r * 2), ty: Math.sin(th) * r };
  });
}

const ENTRIES = ['center', 'above', 'side', 'below'];

// 어디에서 날아와 자리에 앉는지
function entryPoint(spot, entry) {
  if (entry === 'center') return { x: spot.tx * 0.62, y: spot.ty * 0.62 };
  if (entry === 'above') return { x: spot.tx, y: spot.ty - 0.12 };
  if (entry === 'below') return { x: spot.tx, y: spot.ty + 0.12 };
  return { x: spot.tx + (spot.tx < 0 ? -0.16 : 0.16), y: spot.ty };
}

// 구간의 마지막 단어: 천천히 숨을 들이쉬었다가 부드럽게 내쉰다. 튀거나 되튕기지 않는다.
let ending = false, finAt = -1e9;
const FIN = 2600;
const bump = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);
const breath = (now) => { const u = (now - finAt) / FIN; return 1 - 0.05 * bump(u / 0.5) + 0.07 * bump((u - 0.3) / 0.7); };
const glow = (now) => bump((now - finAt) / FIN);

function drawStars(t, now, W, H) {
  const limX = Math.min((W / H) * 0.4, 0.72);
  const words = current >= 0 && lines[current] ? lines[current].words : [];
  spawned = Math.min(spawned, words.length);
  if (burst && spawned && words.length && t < words[0].t - 0.3) while (spawned) { spawned -= 1; chain.pop(); }
  if (burst && spawned === 0 && words.length && t >= words[0].t - 0.12 && t < words[words.length - 1].t + 0.5) {
    const entry = ENTRIES[Math.floor(Math.random() * ENTRIES.length)];
    const spots = burstSpots(words.length, limX);
    // 아주 빠른 속사는 선을 2~3갈래로 끊어 동시에 뻗는다 (이때는 한 번에 펼친다)
    const rate = (words.length - 1) / Math.max(0.3, words[words.length - 1].t - words[0].t);
    const strands = words.length >= 8 && rate >= 4.6 ? (words.length >= 14 ? 3 : 2) : 1;
    const per = Math.ceil(words.length / strands);
    const pop = strands === 1 && (window.__pop ?? Math.random() < 0.5);
    words.forEach((w, i) => chain.push({ ...entryPoint(spots[i], entry), ...spots[i], text: w.text, aside: w.aside, at: w.t, born: now + (pop ? Math.max(0, (w.t - t) * 1000 - 90) : (i % per) * 45), head: i > 0 && i % per === 0, big2: pop && i % 3 === 0 ? 1.28 : 1, line: current, wob: Math.random() * 7 }));
    spawned = burstSize = words.length;
    pulse = 1;
    if (ending) { finAt = now; chain[chain.length - 1].big = now; }
  }
  while (!burst && spawned < words.length && t >= words[spawned].t) {
    const w = words[spawned];
    const late = t - w.t > 0.8; // 중간부터 켰을 때 지난 단어가 한꺼번에 튀지 않게
    const spot = (!late && figures.spot(now, W, H)) || pickSpot(limX);
    const after = !spot.fig && chain[chain.length - 1]?.fig; // 별자리를 벗어나는 첫 별은 모양과 잇지 않는다
    chain.push({ x: spot.tx, y: spot.ty, ...spot, head: spot.head || after, aside: w.aside, text: w.text, born: late ? now - 3000 : now, line: current, wob: Math.random() * 7 });
    figures.add(chain[chain.length - 1]);
    spawned += 1;
    if (ending && !late && spawned === words.length) { finAt = now; chain[chain.length - 1].big = now; }
    pulse = 1;
  }
  while (!burst && spawned > 0 && t < words[spawned - 1].t - 0.15) { spawned -= 1; chain.pop(); } // 되감기
  if (trans && now - trans.start >= trans.dur) trans = null;
  if (pending && now - finAt >= 2200) shift(now, pending.big);

  hook = toward(hook, current >= 0 ? hookTo : 0, 600);
  zoomMid = toward(zoomMid, zoomTo, 900);
  tiltMid = toward(tiltMid, tiltTo, 900);
  zoom = toward(zoom, zoomMid, 900);
  tilt = toward(tilt, tiltMid, 900);
  const s01 = swell(now);
  const cx = W / 2, cy = H * 0.54;
  const tint = `rgb(${accent.map((v) => Math.round(150 + v * 0.41)).join(',')})`;

  timedDrop(now);
  tickBreak(now);
  if (finAt !== seenFin) {
    seenFin = finAt;
    if (finAt > 0 && now - breakAt > 15000 && Math.random() < 0.45) shatter(finAt + 450);
  }
  const boom = Math.max(0, dropPush(now - dropAt));
  const pts = chain.map((n, i) => {
    const ms = n.at === undefined ? 750 : 190; // 속사포는 빠르게 제자리로
    n.x = toward(n.x, n.tx, ms);
    n.y = toward(n.y, n.ty, ms);
    const x = n.x + Math.sin(now / 1700 + n.wob) * 0.022;
    const y = n.y + Math.cos(now / 2100 + n.wob * 2) * 0.022;
    const a = tilt + Math.sin(now / 6200) * 0.07;
    const k = zoom * (1 + s01 * 0.1) * breath(now);
    let [px, py] = n.fig ? [(x * Math.cos(a) - y * Math.sin(a)) * k, (x * Math.sin(a) + y * Math.cos(a)) * k] : moveIn(now, (x * Math.cos(a) - y * Math.sin(a)) * k, (x * Math.sin(a) + y * Math.cos(a)) * k, i, chain.length, n);
    if (trans && trans.kind === 'flip') { // 표지 앞을 지날 때는 위아래로 비켜 간다
      const need = CLEAR * smooth((CLEAR + 0.1 - Math.abs(px)) / 0.1);
      if (Math.abs(py) < need) py = (n.ty < 0 ? -1 : 1) * need;
    } else {
      const near = (px ** 6 + py ** 6) ** (1 / 6);
      if (near < CLEAR * (n.fig ? 1 : 2)) { const m = (CLEAR + near * near / (4 * CLEAR)) / Math.max(near, 0.01); px *= m; py *= m; }
    }
    const ease2 = now < softUntil ? 420 : 90;
    n.px = toward(n.px ?? px, px, ease2);
    n.py = toward(n.py ?? py, py, ease2);
    return [cx + n.px * H, cy + n.py * H];
  });

  // 오래된 꼬리: 넘치는 만큼 첫 선분이 짧아진 뒤 빠진다
  const keep = burst ? Math.max(KEEP, burstSize) : KEEP;
  const scene = trans && SCENE_KINDS.includes(trans.kind);
  const stale = chain.length && chain[0].line === -2; // 이전 곡의 단어
  if (stale) chain[0].shrink = Math.min(1, (chain[0].shrink || 0) + dt / 60);
  if (chain.length > (scene ? 12 : figures.active() ? figures.count() + 2 : keep) || stale) { // 장면 중에는 떨어지는 단어를 지우지 않는다
    const head = chain[0];
    head.shrink = (head.shrink || 0) + dt / (chain.length > keep + 2 ? 90 : 520);
    if (head.shrink >= 1) { chain.shift(); pts.shift(); }
  }

  // 위에 있는 별일수록 더 깊이 눌리고, 앞 별부터 차례로 물결치듯 따라온다
  // 별마다 떨어지는 때와 깊이가 달라 한 덩어리로 움직이지 않는다
  const own = chain.map((n) => ({ late: chance(n.wob) * 70, deep: 0.45 + chance(n.wob + 3) * 1.25, side: (chance(n.wob + 7) - 0.5) * H * 0.17 }));
  const slide = pts.map((p, i) => Math.max(0, dropPush(now - dropAt - own[i].late)) * own[i].side);
  const depth = pts.map(([, y], i) => Math.max(H * 0.04, (H * 0.945 - y) * (0.8 + chance(chain[i].wob + 3) * 0.2))); // 거의 바닥까지 내리꽂힌다
  const sink = pts.map((p, i) => dropPush(now - dropAt - own[i].late) * depth[i] + thud(now) * H);
  // 떨어지는 동안에만 위로 옅은 꼬리가 남는다
  const trail = pts.map((p, i) => Math.max(0, sink[i] - dropPush(now - dropAt - own[i].late - 110) * depth[i]));
  g.strokeStyle = g.fillStyle = '#f2f0ec';

  figures.draw(now, pts, H); // 별자리 기믹의 빛과 마무리 선
  // 선: 단어가 먼저 떠오른 뒤, 앞 단어에서 새 단어 쪽으로 천천히 뻗는다
  const web = window.drawWeb(now, pts.map(([x, y], i) => [x + slide[i], y + sink[i]]), W, H);
  g.strokeStyle = '#f2f0ec';
  for (let i = 1; i < pts.length; i++) {
    let [x1, y1] = pts[i - 1];
    let [x2, y2] = pts[i];
    x1 += slide[i - 1];
    x2 += slide[i];
    y1 += sink[i - 1];
    y2 += sink[i];
    const cutAt = i === 1 ? smooth(chain[0].shrink || 0) : 0;
    x1 += (x2 - x1) * cutAt; y1 += (y2 - y1) * cutAt;
    const quick = chain[i].at !== undefined;
    const p = smooth((now - chain[i].born - (quick ? 60 : 220)) / (quick ? 220 : 760));
    if (p <= 0 || chain[i].head) continue; // 갈래의 첫 별은 앞 갈래와 잇지 않는다
    const recent = i / pts.length;
    g.lineWidth = 1 + recent * 0.6;
    g.strokeStyle = hook > 0.5 ? tint : '#f2f0ec';
    g.lineWidth += hook * 0.7 + boom * 1.6;
    if (boom > 0.3) g.strokeStyle = tint;
    segment(now, i, x1, y1, x1 + (x2 - x1) * p, y1 + (y2 - y1) * p, Math.min(1, 0.18 + recent * 0.42 + s01 * 0.2 + glow(now) * 0.3 + hook * 0.16 + boom * 0.5) * (chain[i].line === web.line && chain[i - 1].line === web.line ? 1 - web.amount : 1), H);
  }

  let sung = -1;
  const labels = [];
  let bar = null;
  const infoBottom = Math.max(cy + H * 0.2, ($('artist').getBoundingClientRect().bottom - coverFall) * (H / innerHeight));
  if (!document.body.classList.contains('idle') && $('controls').matches(':hover, :active')) { // 바가 보일 때만 비킨다
    const r = $('controls').getBoundingClientRect(), k = H / innerHeight;
    if (r.height) bar = { top: r.top * k, half: r.width * k / 2 };
  }
  chain.forEach((n, i) => { if (n.line === current && (n.at === undefined || n.at <= t)) sung = i; });
  chain.forEach((n, i) => {
    const [x, y] = pts[i];
    const isNow = i === sung;
    n.focus = toward(n.focus ?? 1, isNow ? 1 : 0, 260);
    const f = n.focus;
    const s = ease((now - n.born) / (n.at === undefined ? 340 : 220));
    const fadeOut = i === 0 && n.shrink ? 1 - Math.min(1, n.shrink) : 1;

    g.lineWidth = 1.4;
    g.strokeStyle = f > 0.5 ? tint : '#f2f0ec';
    g.save();
    g.translate(x + slide[i], y + sink[i]);
    if (trail[i] > 2) {
      const tail = g.createLinearGradient(0, 0, 0, -trail[i] * 1.8);
      tail.addColorStop(0, 'rgba(242, 240, 236, 0.55)');
      tail.addColorStop(1, 'rgba(242, 240, 236, 0)');
      g.strokeStyle = tail;
      g.lineWidth = 1.4;
      line(0, 0, 0, -trail[i] * 1.8, fadeOut * s);
      g.strokeStyle = f > 0.5 ? tint : '#f2f0ec';
    }
    g.rotate((1 - s) * 1.2);
    mark(0, 0, H * (0.0055 + 0.0055 * f) * s, fadeOut * s);
    g.restore();
    g.strokeStyle = '#f2f0ec';

    n.live = toward(n.live ?? 1, n.line === current ? 1 : 0, 420); // 지난 줄로 천천히 물러난다
    const L = n.live;
        const size = n.aside ? H * 0.027 * cfg.size : (1 + hook * 0.14 * L) * H * mix(mix(0.024, 0.03, f), mix(0.026, n.at === undefined ? 0.064 : 0.048, f), L) * cfg.size * (n.big2 || 1) * (n.big ? 1 + 0.35 * f * smooth((now - n.big) / 1100) : 1);
    if (n.side === undefined || Math.abs(y - cy) > H * 0.05) n.side = y < cy ? -1 : 1; // 가운데를 스칠 때 위아래로 튀지 않게
    g.save();
    g.font = n.aside // 괄호 가사는 기울인 명조로 구분
      ? `italic 500 ${size}px "Noto Serif KR", Batang, serif`
      : `${Math.round(500 + 300 * f)} ${size}px Pretendard, "Malgun Gothic", sans-serif`;
    const half = g.measureText(n.text).width / 2 + H * 0.02;
    let lx = x, ly = y + n.side * (H * (0.03 + 0.008 * f) + size * 0.5); // 글자 높이만큼 별에서 띄운다
    const edge = H * 0.2;
    lx = Math.min(W - half, Math.max(half, lx));
    const gap = H * 0.03 + size * 0.5; // 화면 끝에서 눌리면 별 반대쪽에 쓴다 (별이 글자를 덮지 않게)
    if (ly > H * 0.95) ly = y - gap; else if (ly < H * 0.17) ly = y + gap;
    ly = Math.min(H * 0.95, Math.max(H * 0.17, ly));
    const top = cy - edge - size / 2, bottom = infoBottom + size * 0.65;
    if (bar && Math.abs(lx - cx) < bar.half + half) ly = Math.min(ly, bar.top - size * 0.65); // 재생 바에 가리지 않게
    n.dx = toward(n.dx ?? lx - x, lx - x, 130);
    n.dy = toward(n.dy ?? ly - y, ly - y, 130);
    // 표지·곡 제목 자리는 둥글게 밀어낸다. 옆/위/아래를 골라 옮기면 글자가 순간이동해서, 위치가 늘 이어지게 계산한다
    let gx = x + n.dx, gy = y + n.dy;
    const ex = edge + half * 0.95, ey = gy < cy ? cy - top : bottom - cy;
    const near = (((gx - cx) / ex) ** 6 + ((gy - cy) / ey) ** 6) ** (1 / 6);
    if (near < 1.2) { const m = (1 + 0.2 * (near / 1.2) ** 6) / Math.max(near, 0.2); gx = cx + (gx - cx) * m; gy = cy + (gy - cy) * m; }
    gx = Math.min(W - half, Math.max(half, gx));
    n.ox = toward(n.ox ?? gx - x, gx - x, 55); // 빠른 장면에서 글자가 휙 도는 것을 한 번 더 눅인다
    n.oy = toward(n.oy ?? gy - y, gy - y, 55);
    gx = x + n.ox; gy = y + n.oy;
    g.translate(gx + slide[i], gy + (1 - s) * H * 0.022 + Math.min(sink[i], Math.max(0, H * 0.965 - gy))); // 글자는 화면 밖으로 안 나간다
    g.scale(0.86 + 0.14 * s, 0.86 + 0.14 * s);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const older = chain.length - 1 - i;
    const acting = trans && trans.seat && trans.seat.has(n) && SCENE_KINDS.includes(trans.kind);
    n.lift = toward(n.lift ?? 0, acting ? 1 : 0, 350);
    g.globalAlpha = s * fadeOut * Math.max(n.lift * 0.8, 0) + s * fadeOut * (1 - n.lift) * mix(Math.max(0.24, 0.62 - older * 0.06), (n.at !== undefined && n.at > t ? 0.42 : 0.7 + 0.3 * f), L);
    if (n.fig && figures.active()) g.globalAlpha = Math.max(g.globalAlpha, 0.8 * s); // 별자리의 단어는 다 읽히게
    labels.push({ m: g.getTransform(), font: g.font, alpha: g.globalAlpha, text: n.text });
    g.restore();
  });
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const l of labels) {
    g.setTransform(l.m);
    g.font = l.font;
    g.globalAlpha = l.alpha;
    g.fillStyle = '#f2f0ec';
    g.fillText(l.text, 0, 0);
  }
  g.restore();
  g.globalAlpha = 1;
}

function line(x1, y1, x2, y2, alpha) {
  g.globalAlpha = alpha;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
// 네 갈래 표식
// 네 갈래 별 모양 점 (가운데가 은은하게 빛난다)
function mark(x, y, s, alpha) {
  if (s <= 0 || alpha <= 0) return;
  const r = s * 1.45, color = g.strokeStyle;
  const halo = g.createRadialGradient(x, y, 0, x, y, r * 2.4);
  halo.addColorStop(0, color); halo.addColorStop(1, 'transparent');
  g.globalAlpha = alpha * 0.16;
  g.fillStyle = halo;
  g.beginPath(); g.arc(x, y, r * 2.4, 0, Math.PI * 2); g.fill();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
  g.fillStyle = '#f2f0ec';
}

// ---------- 밤하늘: 앨범 색이 은은하게 도는 어둠과 옅은 잔별 ----------
const sky = document.createElement('canvas');
let skyKey = '';
const dust = Array.from({ length: 170 }, (_, i) => { const r = seeded(i + 11); return { x: r(), y: r(), s: r() ** 3, p: r() * 7 }; });
function drawSky(now, W, H) {
  const tone = accent.map((v) => Math.round(v / 6) * 6);
  const key = `${W}x${H} ${tone}`;
  if (key !== skyKey) {
    skyKey = key;
    sky.width = W; sky.height = H;
    const x = sky.getContext('2d');
    const mixed = (base, k) => `rgb(${tone.map((v, i) => Math.round(base[i] + v * k)).join(',')})`;
    x.fillStyle = mixed([7, 8, 14], 0.02);
    x.fillRect(0, 0, W, H);
    for (const [cx, cy, rad, k, alpha] of [[0.5, 0.54, 0.75, 0.2, 0.75], [0.12, 0.05, 0.6, 0.13, 0.5], [0.92, 0.95, 0.55, 0.1, 0.45]]) {
      const glowing = x.createRadialGradient(W * cx, H * cy, 0, W * cx, H * cy, W * rad);
      glowing.addColorStop(0, mixed([14, 16, 30], k));
      glowing.addColorStop(1, 'transparent');
      x.globalAlpha = alpha;
      x.fillStyle = glowing;
      x.fillRect(0, 0, W, H);
    }
    x.fillStyle = '#e9ecff';
    for (const d of dust) {
      x.globalAlpha = 0.1 + d.s * 0.4;
      x.beginPath(); x.arc(d.x * W, d.y * H, H * (0.0006 + d.s * 0.0012), 0, Math.PI * 2); x.fill();
    }
  }
  g.globalAlpha = 1;
  g.drawImage(sky, 0, 0);
  // 몇 개만 아주 천천히 숨 쉬듯 밝아진다 (반짝이 효과 아님)
  g.fillStyle = '#e9ecff';
  for (let i = 0; i < 14; i++) {
    const d = dust[i];
    g.globalAlpha = 0.28 * Math.sin(now / 2600 + d.p) ** 2;
    g.beginPath(); g.arc(d.x * W, d.y * H, H * 0.0016, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}

// ---------- 앨범 아트 글리치 ----------
let nextGlitch = 0;
let glitchUntil = 0;
let artClean = null; // 글리치·겹침 없이 마지막으로 그려 둔 그림
function drawArt(now) {
  if (!art) return;
  const S = artCanvas.width;
  const fade = prevArt ? ease((now - artAt) / 900) : 1;
  // 글리치가 끝난 뒤 원 밖에 남지 않게 모양은 CSS(border-radius)로 자른다
  if (now > nextGlitch || beat > 0.85) {
    glitchUntil = now + 90 + Math.random() * 160;
    nextGlitch = now + 1400 + Math.random() * 2600;
  }
  const k = cfg.glitch * (now < glitchUntil ? 1 : Math.max(beat, pulse) * 0.3);
  const clean = fade >= 1 && k < 0.02;
  if (clean && artClean === art) return;
  artClean = clean ? art : null;
  if (fade >= 1) prevArt = null; // 지난 곡 그림은 놓아준다
  ag.globalCompositeOperation = 'source-over';
  ag.globalAlpha = 1;
  if (fade < 1) ag.drawImage(prevArt, 0, 0, S, S);
  ag.globalAlpha = fade;
  ag.drawImage(art, 0, 0, S, S);
  ag.globalAlpha = 1;
  if (k < 0.02) return;
  const src = art.width || S;
  const sh = art.height || S;
  for (let i = 0; i < 9 * k; i++) {
    const y = Math.random() * S;
    const h = 8 + Math.random() * 70;
    const dx = (Math.random() - 0.5) * 140 * k;
    ag.drawImage(art, 0, (y / S) * sh, src, (h / S) * sh, dx, y, S, h);
  }
  ag.globalCompositeOperation = 'screen';
  ag.globalAlpha = 0.45 * k;
  ag.filter = 'hue-rotate(120deg) saturate(3)';
  ag.drawImage(art, 22 * k, 0, S, S);
  ag.filter = 'hue-rotate(-120deg) saturate(3)';
  ag.drawImage(art, -22 * k, 0, S, S);
  ag.filter = 'none';
}

// ---------- 소리 반응 ----------
let analyser = null;
let audioStream = null;
let freq = null;
let avg = 0;

async function startAudio() {
  if (!cfg.react || analyser) return;
  try {
    audioStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    audioStream.getVideoTracks().forEach((t) => { t.stop(); audioStream.removeTrack(t); });
    const ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    ctx.createMediaStreamSource(audioStream).connect(analyser); // 스피커로는 내보내지 않음
    freq = new Uint8Array(analyser.frequencyBinCount);
  } catch (e) {
    console.log('audio capture failed', e.message);
    notice('PC 소리를 읽지 못했어');
  }
}
function stopAudio() {
  audioStream?.getTracks().forEach((t) => t.stop());
  audioStream = analyser = null;
}
// 드랍 낙하: 비트가 완전히 바뀌는 곳에만 쓴다. 사용자가 알려준 시점, 그 밖의 곡은 지난번에 들으며 적어 둔 비트 전환 지점(swaps.js)
let dropAt = -1e9, drops = 0;
let coverFall = 0; // 커버가 내려앉은 거리(CSS px)
function drop(now) { dropAt = now; drops += 1; shatter(now + HIT); }
// 예고 없이 팡: 아주 살짝 솟았다가(0.11초) 내리꽂고(0.14초), 바닥에 부딪혀 덜컥한 뒤, 0.9초에 걸쳐 돌아온다
const LIFT = 110, SLAM = 140, HOLD = 330, BACK = 900, HIT = LIFT + SLAM;
function dropPush(t) {
  if (t <= 0 || t >= HIT + HOLD + BACK) return 0;
  if (t < LIFT) return -0.14 * Math.sin((t / LIFT) * Math.PI);
  if (t < HIT) return ((t - LIFT) / SLAM) ** 3;
  const s = t - HIT;
  if (s < HOLD) return 1 - 0.11 * Math.exp(-s / 70) * Math.abs(Math.sin(s / 34)); // 부딪힌 반동 한 번
  const p = (s - HOLD) / BACK;
  return 1 - p * p * (3 - 2 * p);
}
// 바닥에 닿는 순간 덜컥 (화면 높이 비율)
function thud(now) {
  const s = now - dropAt - HIT;
  return s < 0 || s > 420 ? 0 : 0.028 * Math.exp(-s / 110) * Math.sin(s / 19);
}
// 별자리 부서짐: 선이 끊겼다가 다시 이어진다. 별과 글자는 그대로라 가사는 계속 읽힌다.
const BREAKS = ['hinge', 'shards', 'crumble'];
let breakAt = -1e9, breakKind = '', seenFin = -1e9;
// 천천히 벌어지고(0.42초), 떠 있는 동안에도 조금 더 흘러가고(0.6초), 천천히 붙는다(1.3초). 속도가 끊기는 곳이 없다.
const BREAK_OUT = 420, BREAK_FLOAT = 1300, BREAK_BACK = 1300;
const smoother = (v) => { const x = Math.max(0, Math.min(1, v)); return x * x * x * (x * (x * 6 - 15) + 10); };
function shatter(at, kind) {
  if (at - breakAt < BREAK_OUT + BREAK_FLOAT + BREAK_BACK + 1500) return; // 부서진 도중에 다시 깨지면 튄다
  breakKind = kind || BREAKS.filter((k) => k !== breakKind)[Math.floor(Math.random() * 2)] || BREAKS[0];
  breakAt = at;
  // 때와 조각 모양은 선마다 정해 둔다 (오래된 선이 빠져도 바뀌지 않게). 나중에 생긴 선은 깨지지 않는다
  chain.forEach((n, i) => { n.brk = { at, late: i * (breakKind === 'crumble' ? 110 : 30), seed: i * 17.3 + n.wob, keep: n.line === current || i >= chain.length - 2 }; });
}
function broken(now, node) {
  if (!node.brk || node.brk.at !== breakAt) return 0;
  const t = now - breakAt - node.brk.late;
  if (t <= 0 || t >= BREAK_OUT + BREAK_FLOAT + BREAK_BACK) return 0;
  if (t < BREAK_OUT) return smoother(t / BREAK_OUT);
  if (!node.brk.keep) return 1 + (t - BREAK_OUT) / 1400; // 붙지 않는 선은 계속 흘러가며 흩어진다
  if (t < BREAK_OUT + BREAK_FLOAT) return 1 + 0.14 * Math.sin((Math.PI * (t - BREAK_OUT)) / BREAK_FLOAT) ** 2;
  return 1 - smoother((t - BREAK_OUT - BREAK_FLOAT) / BREAK_BACK);
}
// 부서진 조각은 박자마다 탁, 탁 자리를 바꾼다 (박자가 안 잡히면 0.42초마다)
let tickAt = -1e9, ticks = 0;
function tickBreak(now) {
  const t = now - breakAt;
  if (t < 0 || t > 4200) return;
  if ((beat === 1 && now - tickAt > 190) || now - tickAt > 420) { tickAt = now; ticks += 1; }
}
function segment(now, i, x1, y1, x2, y2, alpha, H) {
  const node = chain[i], b = broken(now, node);
  if (node.cut) return;
  if (b <= 0) return line(x1, y1, x2, y2, alpha);
  if (node.brk.keep === false) {
    const gone = smoother((now - breakAt - node.brk.late - BREAK_OUT) / 1300);
    if (gone >= 1) { node.cut = true; return; }
    alpha *= 1 - gone;
  }
  const rnd = (v) => { const x = Math.sin((node.brk.seed + v) * 91.7 + breakAt) * 43758.5453; return x - Math.floor(x); };
  const at = (k) => [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k];
  // 0.06초 만에 새 자리로 (-0.5~0.5)
  const step = (v) => rnd(v + (ticks - 1) * 13.7) + (rnd(v + ticks * 13.7) - rnd(v + (ticks - 1) * 13.7)) * Math.min(1, (now - tickAt) / 60) - 0.5;
  const jolt = H * 0.032 * Math.min(1, b);
  if (breakKind === 'hinge') { // 가운데가 끊겨 양쪽이 별에 매달려 처진다
    const cut = 0.35 + rnd(1) * 0.3;
    for (const [from, to, sign] of [[[x1, y1], at(cut - 0.04 * b), 1], [[x2, y2], at(cut + 0.04 * b), -1]]) {
      const dx = to[0] - from[0], dy = to[1] - from[1];
      let turn = Math.atan2(Math.sin(Math.PI / 2 - Math.atan2(dy, dx)), Math.cos(Math.PI / 2 - Math.atan2(dy, dx)));
      turn = Math.max(-0.9, Math.min(0.9, turn)) * b * (0.55 + rnd(sign + 3) * 0.45); // 아래쪽으로
      const jx = step(sign + 80) * jolt, jy = step(sign + 90) * jolt;
      line(from[0], from[1], from[0] + dx * Math.cos(turn) - dy * Math.sin(turn) + jx, from[1] + dx * Math.sin(turn) + dy * Math.cos(turn) + jy, alpha);
    }
    return;
  }
  const n = breakKind === 'shards' ? 5 : 4;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = at(k / n), [bx, by] = at((k + 1) / n);
    const fall = breakKind === 'crumble' ? b * b * H * (0.03 + rnd(k + 20) * 0.11) : (rnd(k + 20) - 0.5) * H * 0.09 * b;
    const drift = (rnd(k + 40) - 0.5) * H * (breakKind === 'shards' ? 0.09 : 0.03) * b;
    const mx = (ax + bx) / 2 + drift + step(k + 100) * jolt, my = (ay + by) / 2 + fall + step(k + 120) * jolt;
    const spin = (rnd(k + 60) - 0.5) * 2.6 * b, half = 0.5 * (1 - 0.35 * b);
    const ux = (bx - ax) * half, uy = (by - ay) * half;
    const rx = ux * Math.cos(spin) - uy * Math.sin(spin), ry = ux * Math.sin(spin) + uy * Math.cos(spin);
    line(mx - rx, my - ry, mx + rx, my + ry, alpha * (1 - b * (breakKind === 'crumble' ? 0.55 : 0.25)));
  }
}
// 드랍마다, 별마다 다른 값 (0~1)
const chance = (v) => { const x = Math.sin(v * 91.7 + drops * 47.3) * 43758.5453; return x - Math.floor(x); };
// 바닥에 부딪힐 때 튀는 파편과 옅은 섬광
function drawImpact(now, W, H) {
  const s = now - dropAt - HIT;
  if (s < 0 || s > 900) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const flash = Math.exp(-s / 110);
  const light = g.createLinearGradient(0, H, 0, H * 0.45);
  light.addColorStop(0, `rgba(${accent.map(Math.round).join(',')}, ${0.46 * flash})`);
  light.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = light;
  g.fillRect(0, H * 0.45, W, H * 0.55);
  const t = s / 1000;
  g.strokeStyle = '#f2f0ec';
  g.lineWidth = 1.5;
  for (let i = 0; i < 46; i++) {
    const vx = (chance(i + 1) - 0.5) * 0.7, vy = 0.35 + chance(i + 101) * 0.85;
    const at = (k) => [W * (0.08 + chance(i + 201) * 0.84) + vx * H * k, H * (0.97 - vy * k + 1.35 * k * k)];
    const [x1, y1] = at(t), [x2, y2] = at(Math.max(0, t - 0.035));
    g.globalAlpha = Math.max(0, 1 - t / 0.9) * 0.75;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  g.restore();
}
// 들어 보고 자리를 알려준 곡은 그 시점에 정확히 (이런 곡은 소리 자동 감지를 끈다)
const DIPS = [{ title: 'jealousyvalhalla', artist: 'yang', at: [19.94] }];
const dipsFor = () => DIPS.find((d) => d.title === (track?.title || '').toLowerCase() && (track?.artist || '').toLowerCase().includes(d.artist));
let dipClock = 0;
function timedDrop(now) {
  const at = position() + cfg.offset + 0.4, spot = dipsFor(); // 0.4초 먼저 시작해야 비트에 맞는다(사용자 확인)
  swaps.open(demoMode ? null : track?.id || null);
  const spots = spot ? spot.at : swaps.ready(); // 사용자가 알려준 곳이 우선
  if (playing && at - dipClock < 1.5 && now - dropAt > 3000 && spots.some((s) => dipClock < s && at >= s)) drop(now);
  dipClock = at;
}
function readAudio() {
  beat *= 0.9;
  if (!analyser) { level *= 0.95; return; }
  analyser.getByteFrequencyData(freq);
  if (playing && !demoMode) swaps.hear(position() + cfg.offset, freq);
  let low = 0;
  for (let i = 1; i < 9; i++) low += freq[i]; // 약 50~400Hz: 킥·베이스
  low /= 8 * 255;
  if (low > avg * 1.25 && low > 0.35 && beat < 0.4) beat = 1;
  avg += (low - avg) * 0.05;
  level += (low - level) * 0.25;
  if (slowLevel > 0.08 && level > 0.5 && level > slowLevel * 1.6) climax();
  slowLevel += (low - slowLevel) * 0.005;
}

// ---------- 그리기 ----------
function resize() {
  stage.width = innerWidth;
  stage.height = innerHeight;
}
addEventListener('resize', resize);
resize();

let moodOld = 'none', moodOldAmount = 0, mood = 'none', moodTo = 'none', moodAmount = 0, moodKey = '';
$('mood').onchange = () => {
  if (!track) return;
  if ($('mood').value === 'auto') localStorage.removeItem('mood:' + track.id);
  else localStorage.setItem('mood:' + track.id, $('mood').value);
};
const frameGaps = [];
function frame(now) {
  requestAnimationFrame(frame);
  // 프레임 상한: 게임 옆에 띄워 둘 수 있게 30fps가 기본
  if (now - lastFrame < 1000 / Number(cfg.fps) - 3) return;
  const W = stage.width;
  const H = stage.height;
  const t = position() + cfg.offset + (demoMode ? 0 : LEAD);
  readAudio();
  dt = Math.min(100, now - lastFrame);
  if (frameGaps.push(now - lastFrame) > 2000) frameGaps.shift();
  lastFrame = now;

  if (demoMode && playing && position() >= track.duration - 0.05) { base = 0; baseAt = now; }

  const target = cfg.autoColor ? albumColor : [1, 3, 5].map((i) => parseInt(cfg.accent.slice(i, i + 2), 16));
  accent = accent.map((v, i) => v + (target[i] - v) * 0.03);

  drawSky(now, W, H);
  // 분위기 배경: 곡이나 가사가 바뀌면 다시 정하고, 천천히 바뀐다
  const picked = (track && localStorage.getItem('mood:' + track.id)) || 'auto';
  const key = `${track?.id} ${lines.length} ${picked}`;
  if (key !== moodKey) { moodKey = key; moodTo = picked === 'auto' ? detectMood(track, lines) : picked; $('mood').value = picked; }
  if (mood !== moodTo) { moodOld = mood; moodOldAmount = moodAmount; mood = moodTo; moodAmount = 0; } // 이전 배경과 겹치며 넘어간다
  moodAmount = toward(moodAmount, mood === 'none' ? 0 : 1, 1100);
  moodOldAmount = toward(moodOldAmount, 0, 1100);
  drawMood(g, now, W, H, moodOld, moodOldAmount);
  drawMood(g, now, W, H, mood, moodAmount);
  g.fillStyle = g.strokeStyle = '#f2f0ec';

  updateLines(t, now);
  const idle = document.body.classList.contains('idle');
  const showStars = view === 'lyrics' || (view === 'auto' && !!track);
  document.body.classList.toggle('lyrics', view === 'lyrics' || (view === 'auto' && lines.length > 0 && idle));
  if (showStars) drawStars(t, now, W, H);
  drawArt(now);
  pulse *= Math.exp(-dt / 220);
  // 드랍 때는 커버와 곡 제목, 모서리 장식도 함께 툭 내려앉는다
  const push = dropPush(now - dropAt), fall = push * innerHeight * 0.22 + thud(now) * innerHeight, lean = Math.max(0, push) * (chance(5) < 0.5 ? -1 : 1) * (3 + chance(6) * 4);
  if (fall !== coverFall) {
    coverFall = fall;
    $('player').style.translate = `0 ${fall}px`;
    $('player').style.rotate = `${lean}deg`;
  }
  const px = stage.width / 2, py = stage.height * 0.54 + coverFall * (stage.height / innerHeight);
  g.save();
  g.translate(px, py);
  g.rotate((lean * Math.PI) / 180);
  g.translate(-px, -stage.height * 0.54);
  drawFrame(stage.width, stage.height);
  g.restore();
  drawImpact(now, stage.width, stage.height);

  if (track && !idle) {
    const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const pos = scrub ?? Math.max(0, Math.min(position(), track.duration));
    $('seek').firstElementChild.style.width = `${(pos / track.duration) * 100}%`;
    if ($('tNow').textContent !== clock(pos)) $('tNow').textContent = clock(pos);
    if ($('tEnd').textContent !== clock(track.duration)) $('tEnd').textContent = clock(track.duration);
  }
}

// ---------- 시계 ----------
function clock() {
  const d = new Date();
  $('date').textContent = d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
  $('time').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
clock();
setInterval(clock, 1000);

// ---------- 조작 ----------
let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!document.querySelector('aside.open')) document.body.classList.add('idle');
  }, 3500);
}
addEventListener('mousemove', wake);
addEventListener('mousedown', () => { wake(); startAudio(); });
wake();

function setView(v) {
  view = v;
  $('viewBtn').textContent = v === 'auto' ? '화면: 자동' : v === 'art' ? '화면: 앨범' : '화면: 가사';
}
const cycleView = () => setView({ auto: 'lyrics', lyrics: 'art', art: 'auto' }[view]);
const openSettings = (on = !$('settings').classList.contains('open')) => { $('settings').classList.toggle('open', on); wake(); };
setView('auto');

document.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => control(b.dataset.act)));
let scrub = null; // 끄는 중인 위치(초)
const scrubAt = (e) => {
  const r = $('seek').getBoundingClientRect();
  return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * track.duration;
};
$('seek').onpointerdown = (e) => { if (!track) return; $('seek').setPointerCapture(e.pointerId); scrub = scrubAt(e); };
$('seek').onpointermove = (e) => { if (scrub !== null) scrub = scrubAt(e); };
$('seek').onpointerup = (e) => { if (scrub === null) return; const to = scrubAt(e); scrub = null; control('seek', to); };
$('seek').onpointercancel = () => { scrub = null; };
$('viewBtn').onclick = cycleView;
$('setBtn').onclick = () => openSettings();
$('setClose').onclick = () => openSettings(false);
$('fsBtn').onclick = () => api?.fullscreen();
$('wallBtn').onclick = () => api?.wallpaper();
api?.onCommand((cmd) => {
  if (cmd === 'login') return $('loginBtn').click();
  if (cmd !== 'connected') return control(cmd);
  demoMode = false;
  track = null;
  notice('스포티파이에 연결됐어');
  poll();
});
// 배경화면 모드에서는 마우스가 닿지 않으므로 곧바로 가사 화면으로 간다.
addEventListener('keydown', (e) => {
  if (tap) return tapKey(e);
  if (e.code === 'Escape') openSettings(false);
  if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); control('toggle'); }
  else if (e.code === 'KeyL') cycleView();
  else if (e.code === 'KeyC') { lastClimax = -1e9; climax(); }
  else if (e.code === 'KeyS') openSettings();
  else if (e.code === 'KeyA') openLibrary();
  else if (e.code === 'KeyF' || e.code === 'F11') api?.fullscreen();
});

const stampText = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`;
let tap = null; // { id, units: [{ line, text }], times: [] }

function openEditor(on) {
  $('editor').classList.toggle('open', on);
  if (on) { openSettings(false); $('lrcText').value = (track && localStorage.getItem('lrc:' + track.id)) || ''; }
  wake();
}
function saveLyrics(id, lrc) {
  localStorage.setItem('lrc:' + id, lrc);
  if (track?.id === id) { lines = parseLrc(lrc); current = -1; }
}
const plainLines = () => $('lrcText').value.split(/\r?\n/).map((l) => l.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim()).filter(Boolean);

async function startTap() {
  const rows = plainLines();
  if (!track || !rows.length) return notice('먼저 곡을 틀고 가사를 붙여넣어줘');
  const units = rows.flatMap((row, line) => ($('perWord').checked ? row.split(/\s+/) : [row]).map((text) => ({ line, text })));
  tap = { id: track.id, units, times: [] };
  openEditor(false);
  setView('art');
  await control('seek', 0);
  await control('play');
  showTap();
}
function showTap() {
  $('tap').classList.toggle('on', !!tap);
  if (tap) $('tapLine').textContent = tap.units[tap.times.length].text;
}
function endTap(save) {
  if (save) {
    const rows = [];
    tap.units.forEach((u, i) => {
      const at = stampText(tap.times[i]);
      rows[u.line] ??= `[${at}]`;
      rows[u.line] += $('perWord').checked ? `<${at}>${u.text} ` : u.text;
    });
    saveLyrics(tap.id, rows.join('\n'));
    notice('가사를 저장했어');
  }
  tap = null;
  showTap();
  setView('auto');
  if (save) control('seek', 0);
}
function tapKey(e) {
  e.preventDefault();
  if (e.code === 'Escape' || track?.id !== tap.id) return endTap(false);
  if (e.code === 'Backspace') tap.times.pop();
  else if (e.code === 'Enter' && !e.repeat) tap.times.push(position());
  if (tap.times.length === tap.units.length) return endTap(true);
  showTap();
}

$('editBtn').onclick = () => openEditor(true);
$('closeBtn').onclick = () => openEditor(false);
$('tapBtn').onclick = () => { $('tapBtn').blur(); startTap(); };
$('saveBtn').onclick = () => {
  const text = $('lrcText').value;
  if (!track) return notice('곡을 먼저 틀어줘');
  if (!parseLrc(text).length) {
    if (!plainLines().length) return notice('가사를 붙여넣어줘');
    localStorage.setItem('plain:' + track.id, plainLines().join('\n'));
    localStorage.removeItem('lrc:' + track.id);
    lyricsMissing = track.id;
    openEditor(false);
    return notice('저장했어. 곡을 들으면서 시간을 자동으로 맞출게');
  }
  saveLyrics(track.id, text);
  openEditor(false);
  notice('가사를 저장했어');
};
$('removeBtn').onclick = () => {
  if (!track) return;
  localStorage.removeItem('lrc:' + track.id);
  $('lrcText').value = '';
  setTrack(track);
};

for (const key of ['autoColor', 'accent', 'fps', 'glitch', 'size', 'offset', 'react', 'autoLyrics', 'clientId']) {
  const el = $(key);
  const prop = el.type === 'checkbox' ? 'checked' : 'value';
  el[prop] = cfg[key];
  el.addEventListener('input', () => {
    cfg[key] = el.type === 'range' ? Number(el.value) : el[prop];
    if (key === 'accent') { cfg.autoColor = false; $('autoColor').checked = false; }
    if (key === 'react') cfg.react ? startAudio() : stopAudio();
    $('offsetOut').textContent = `${cfg.offset > 0 ? '+' : ''}${cfg.offset.toFixed(1)}초`;
    saveCfg();
  });
}
$('offsetOut').textContent = `${cfg.offset.toFixed(1)}초`;

$('loginBtn').onclick = async () => {
  notice('브라우저에서 스포티파이 로그인을 마쳐줘');
  const res = await api.login(cfg.clientId.trim());
  if (!res.ok) return notice(res.message);
  notice('연결됐어');
  demoMode = false;
  track = null;
  openSettings(false);
  poll();
};
$('logoutBtn').onclick = async () => { await api.logout(); notice('연결을 끊었어'); };

window.__test = { virtual: () => {
    let vt = performance.now() + 50;
    const queue = [];
    performance.now = () => vt;
    window.requestAnimationFrame = (cb) => queue.push(cb);
    window.__test.step = (ms) => { vt += ms; queue.splice(0).forEach((cb) => cb(vt)); };
  }, beat: () => { beat = 1; level = 0.7; }, fps: (v) => (cfg.fps = v), climax: () => { lastClimax = -1e9; climax(); }, next: () => control('next'), view: setView, settings: openSettings, shift: (k) => shift(performance.now(), false, k), rap: () => { const s = position() + 0.3; const w = '빠르게 쏟아지는 단어들이 화면 가득 펼쳐진 다음 순서대로 하나씩 켜지며 이어진다'.split(' '); lines = [{ start: s, end: s + 4, words: w.map((text, i) => ({ text, t: s + i * 0.2 })) }]; current = -1; }, spots: (n) => burstSpots(n, 0.71), drop: () => drop(performance.now()), drops: () => drops, swaps: () => ({ use: swaps.ready(), saved: swaps.stored() }), shatter: (k) => shatter(performance.now(), k), pop: (v) => (window.__pop = v), pts: () => chain.map((n) => [n.text + n.born, n.px, n.py]), frames: () => { const a = frameGaps.splice(0).sort((x, y) => x - y); return a.length ? { fps: cfg.fps, mid: +a[a.length >> 1].toFixed(1), worst: +a[Math.floor(a.length * 0.99)].toFixed(1), max: +a[a.length - 1].toFixed(1) } : null; }, finale: () => { finAt = performance.now(); if (chain.length) chain[chain.length - 1].big = finAt; }, restart: () => { finAt = -1e9; trans = null; chain.length = 0; spawned = 0; demoIndex = 0; track = null; current = -1; startDemo(); document.body.classList.add('idle'); } };

(async () => {
  await document.fonts.load('800 20px Pretendard').catch(() => {});
  requestAnimationFrame(frame);
  const status = api ? await api.status() : null;
  if (status) $('redirect').textContent = status.redirect;
  if (status && !status.demo) { demoMode = false; track = null; setTrack(null); poll(); }
  else startDemo();
  startAudio();
})();
