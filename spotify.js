// 스포티파이 로그인(PKCE)과 Web API. 토큰은 메인 프로세스에만 둔다.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { app, shell, safeStorage } = require('electron');

const PORT = 43821;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private user-library-read user-read-recently-played';

const file = () => path.join(app.getPath('userData'), 'spotify.bin');
let auth = null; // { clientId, access, refresh, expires }
let pending = null;
let blockedUntil = 0;
// 어떤 코드가 잘못 돌아도 서버를 두드리지 못하게: 1분에 30번까지만 보낸다
const LIMIT = 30, WINDOW = 60000;
let sent = [];
const blockFile = () => path.join(app.getPath('userData'), 'blocked.txt');

function load() {
  try { blockedUntil = Number(fs.readFileSync(blockFile(), 'utf8')) || 0; } catch { /* 막힌 적 없음 */ }
  try {
    auth = JSON.parse(safeStorage.decryptString(fs.readFileSync(file())));
  } catch { auth = null; }
}
function save() {
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(file(), safeStorage.encryptString(JSON.stringify(auth)));
}

async function token(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || json.error || `token ${res.status}`);
  return json;
}

function login(clientId) {
  if (!/^[0-9a-f]{32}$/i.test(clientId || '')) return Promise.reject(new Error('Client ID는 32자리 영문·숫자야.'));
  if (pending) pending.close();
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(12).toString('hex');

  return new Promise((resolve, reject) => {
    const finish = (err) => {
      clearTimeout(timer);
      server.close();
      pending = null;
      err ? reject(err) : resolve(true);
    };
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, REDIRECT);
      if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h3>끝났어. 이 창은 닫아도 돼.</h3>');
      try {
        const code = url.searchParams.get('code');
        if (!code) throw new Error('로그인이 취소됐어.');
        const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
        auth = { clientId, access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
        save();
        finish();
      } catch (e) { finish(e); }
    });
    const timer = setTimeout(() => finish(new Error('로그인 시간이 지났어.')), 180000);
    pending = { close: () => finish(new Error('다시 시도')) };
    server.on('error', (e) => finish(e));
    server.listen(PORT, '127.0.0.1', () => {
      shell.openExternal('https://accounts.spotify.com/authorize?' + new URLSearchParams({
        response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: REDIRECT,
        state, code_challenge_method: 'S256', code_challenge: challenge,
      }));
    });
  });
}

async function api(method, endpoint, json) {
  if (!auth) return { status: 401 };
  if (Date.now() < blockedUntil) return { status: 429 };
  sent = sent.filter((t) => Date.now() - t < WINDOW);
  if (sent.length >= LIMIT) return { status: 429 };
  sent.push(Date.now());
  if (Date.now() > auth.expires - 60000) {
    const t = await token({ grant_type: 'refresh_token', refresh_token: auth.refresh, client_id: auth.clientId });
    auth.access = t.access_token;
    auth.refresh = t.refresh_token || auth.refresh;
    auth.expires = Date.now() + t.expires_in * 1000;
    save();
  }
  const res = await fetch('https://api.spotify.com/v1' + endpoint, { method, body: json && JSON.stringify(json), headers: { Authorization: `Bearer ${auth.access}`, ...(json && { 'Content-Type': 'application/json' }) } });
  if (res.status === 429) {
    blockedUntil = Date.now() + (Number(res.headers.get('retry-after')) || 5) * 1000;
    try { fs.writeFileSync(blockFile(), String(blockedUntil)); } catch { /* 못 적어도 동작엔 지장 없음 */ }
  }
  let body = null;
  const text = await res.text();
  try { body = JSON.parse(text); } catch { /* 본문 없음 */ }
  return { status: res.status, body };
}

async function state() {
  const asked = Date.now();
  const r = await api('GET', '/me/player');
  const lag = Math.min(1, (Date.now() - asked) / 2000); // 응답이 오는 동안 흐른 시간(왕복의 절반)
  if (r.status === 204) return { ok: true, track: null };
  if (r.status !== 200) return { ok: false, status: r.status, message: r.body?.error?.message };
  const { item, is_playing, progress_ms } = r.body;
  if (!item || item.type !== 'track') return { ok: true, track: null };
  return {
    ok: true,
    playing: is_playing,
    progress: progress_ms / 1000 + (is_playing ? lag : 0),
    track: {
      id: item.id,
      title: item.name,
      artist: item.artists.map((a) => a.name).join(', '),
      firstArtist: item.artists[0]?.name || '',
      album: item.album.name,
      duration: item.duration_ms / 1000,
      art: item.album.images[0]?.url || null,
    },
  };
}

async function control(action, value) {
  const routes = {
    play: ['PUT', '/me/player/play'],
    pause: ['PUT', '/me/player/pause'],
    next: ['POST', '/me/player/next'],
    prev: ['POST', '/me/player/previous'],
    seek: ['PUT', `/me/player/seek?position_ms=${Math.max(0, Math.round(Number(value) * 1000) || 0)}`],
  };
  if (!routes[action]) return { ok: false };
  let r = await api(...routes[action]);
  // 스포티파이를 꺼 둔 상태(틀 장치 없음): 뒤에서 최소화해 켜고 이어서 튼다
  if (r.status === 404 && ['play', 'next', 'prev'].includes(action)) {
    const id = await device();
    if (!id) return { ok: false, message: '스포티파이를 켜지 못했어' };
    r = await api('PUT', '/me/player', { device_ids: [id], play: true });
    if (action !== 'play' && r.status < 300) r = await api(routes[action][0], `${routes[action][1]}?device_id=${id}`);
  }
  return { ok: r.status >= 200 && r.status < 300, status: r.status, message: r.body?.error?.message };
}

// ---------- 보관함: 앱 안에서 골라 틀기 ----------
// 소리는 스포티파이 프로그램이 내므로, 꺼져 있으면 최소화해서 켠다
const SPOTIFY_EXE = path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe');
const running = () => new Promise((resolve) => execFile('tasklist', ['/FI', 'IMAGENAME eq Spotify.exe', '/NH'], { windowsHide: true }, (e, out) => resolve(/Spotify\.exe/i.test(out || ''))));
async function launch() {
  if (await running()) return;
  if (fs.existsSync(SPOTIFY_EXE)) spawn(SPOTIFY_EXE, ['--minimized'], { detached: true, stdio: 'ignore' }).unref();
  else await shell.openExternal('spotify:');
}
async function device() {
  let launched = false;
  for (let i = 0; i < 20; i++) {
    const list = (await api('GET', '/me/player/devices')).body?.devices || [];
    const d = list.find((x) => x.is_active) || list.find((x) => x.type === 'Computer') || (launched && i > 8 ? list[0] : null);
    if (d) return d.id;
    if (!launched) { await launch(); launched = true; }
    await new Promise((r) => setTimeout(r, 900));
  }
  return null;
}
async function play(uri) {
  if (!/^spotify:(album|playlist|track):[0-9A-Za-z]+$/.test(uri || '')) return { ok: false, message: '틀 수 없는 항목이야' };
  const id = await device();
  if (!id) return { ok: false, message: '스포티파이를 켜지 못했어' };
  const r = await api('PUT', `/me/player/play?device_id=${id}`, uri.startsWith('spotify:track:') ? { uris: [uri] } : { context_uri: uri });
  return { ok: r.status >= 200 && r.status < 300, status: r.status, message: r.body?.error?.message };
}

const card = (x, sub) => x && { uri: x.uri, name: x.name, sub: sub ?? (x.artists || []).map((a) => a.name).join(', '), art: x.images?.at(-1)?.url || x.images?.[0]?.url || null };
async function library(kind, q) {
  const path_ = {
    recent: '/me/player/recently-played?limit=50',
    albums: '/me/albums?limit=50',
    playlists: '/me/playlists?limit=50',
    search: `/search?type=album&limit=10&q=${encodeURIComponent(q || '')}`,
  }[kind];
  if (!path_) return { ok: false };
  const r = await api('GET', path_);
  if (r.status === 401 || r.status === 403) return { ok: false, needLogin: true };
  if (r.status !== 200) return { ok: false, message: r.body?.error?.message || `오류 ${r.status}` };
  let items;
  if (kind === 'recent') items = r.body.items.map((i) => card(i.track?.album));
  else if (kind === 'albums') items = r.body.items.map((i) => card(i.album));
  else if (kind === 'playlists') items = r.body.items.map((p) => card(p, p?.owner?.display_name || '플레이리스트'));
  else items = r.body.albums.items.map((a) => card(a));
  const seen = new Set();
  return { ok: true, items: items.filter((x) => x && !seen.has(x.uri) && seen.add(x.uri)) };
}

function logout() {
  auth = null;
  try { fs.unlinkSync(file()); } catch { /* 없음 */ }
}

module.exports = { load, launch, login, logout, state, control, play, library, loggedIn: () => !!auth, REDIRECT };
