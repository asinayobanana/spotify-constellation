// 이 PC 의 스포티파이 재생 상태는 윈도우에서 읽는다 (media.ps1). 서버에 묻지 않아 요청 제한이 없다.
// 서버에는 곡이 바뀔 때 한 번만 물어 고화질 커버와 곡 id 를 받는다.
const path = require('path');
const { spawn } = require('child_process');
const spotify = require('./spotify');

let child = null, last = null, thumb = null, known = null;

function start() {
  child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'media.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m.track && (!thumb || thumb.track !== m.track)) thumb = { track: m.track, art: null };
      if (m.art) thumb.art = m.art;
      last = { ...m, at: Date.now() };
    }
  });
  child.stdin.on('error', () => {});
  child.on('error', () => {});
  child.on('close', () => { child = null; last = null; setTimeout(start, 3000); }); // 죽으면 다시
}

// 곡이 바뀌면 한 번: 서버가 같은 곡을 알려 주면 그 정보를 쓴다 (막혀 있으면 요청 없이 바로 돌아온다)
async function describe(m) {
  const same = (s) => s.ok && s.track && s.track.title === m.title;
  let s = { ok: false };
  if (spotify.loggedIn()) {
    s = await spotify.state().catch(() => ({ ok: false }));
    if (s.ok && !same(s)) { // 서버가 아직 지난 곡을 말할 때
      await new Promise((r) => setTimeout(r, 1200));
      s = await spotify.state().catch(() => ({ ok: false }));
    }
  }
  if (same(s)) return s.track;
  return { id: 'win:' + m.track, title: m.title, artist: m.artist, firstArtist: m.artist.split(/,\s*/)[0], album: m.album, duration: m.duration, art: null };
}

async function state() {
  const m = last;
  // 여기서는 서버에 되풀이해 묻지 않는다 (예전에 0.8초마다 묻다가 7시간 차단당했다).
  // 화면이 0.8초마다 부르는 함수라, 읽은 것이 없으면 그냥 '재생 중인 곡 없음'이다
  if (!m || Date.now() - m.at > 5000 || !m.track) return { ok: true, track: null };
  if (known?.key !== m.track) known = { key: m.track, track: await describe(m) };
  const now = last?.track === m.track ? last : m;
  return {
    ok: true,
    playing: now.playing,
    progress: now.progress + (now.playing ? (Date.now() - now.at) / 1000 : 0),
    track: { ...known.track, duration: now.duration || known.track.duration, art: known.track.art || thumb?.art || null },
  };
}

async function control(action, value) {
  if (child && last?.track && ['play', 'pause', 'next', 'prev', 'seek'].includes(action)) {
    child.stdin.write(action === 'seek' ? `seek ${Math.max(0, Number(value) || 0)}\n` : `${action}\n`);
    return { ok: true };
  }
  return spotify.control(action, value); // 스포티파이가 꺼져 있으면 켜는 것까지
}

module.exports = { start, state, control };
