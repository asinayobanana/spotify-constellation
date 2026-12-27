// 가사가 없는 곡은 재생되는 동안 PC 소리를 녹음해 두었다가, 곡이 끝나면 가사를 만든다.
let capture = null; // { id, title, duration, start, rec, chunks, seconds, last }

function startCapture() {
  if (!audioStream?.getAudioTracks().length) return;
  const rec = new MediaRecorder(new MediaStream(audioStream.getAudioTracks()), { mimeType: 'audio/webm;codecs=opus' });
  const c = { id: track.id, title: track.title, duration: track.duration, start: position(), rec, chunks: [], seconds: 0, last: position() };
  rec.ondataavailable = (e) => c.chunks.push(e.data);
  rec.start(1000);
  capture = c;
}

function endCapture(keep) {
  const c = capture;
  capture = null;
  if (!c) return;
  c.rec.onstop = () => { if (keep) makeLyrics(c); };
  c.rec.stop();
}

async function makeLyrics(c) {
  notice(`"${c.title}" 가사를 만드는 중…`);
  const blob = new Blob(c.chunks);
  const res = await api.transcribe(await blob.arrayBuffer(), c.start, c.duration, localStorage.getItem('plain:' + c.id));
  if (!res.ok) return notice(`가사를 만들지 못했어: ${res.message}`);
  if (!parseLrc(res.lrc).length) return notice(`"${c.title}"에서 가사를 알아듣지 못했어`);
  saveLyrics(c.id, res.lrc);
  if (localStorage.getItem('plain:' + c.id)) localStorage.setItem('aligned:' + c.id, '1');
  notice(`"${c.title}" 가사가 생겼어. 다시 틀면 보여`);
}

setInterval(() => {
  const wanted = cfg.autoLyrics && !demoMode && track && lyricsMissing === track.id && !localStorage.getItem('lrc:' + track.id);
  if (capture) {
    const same = track && track.id === capture.id;
    const pos = same ? position() : capture.last;
    const jumped = same && Math.abs(pos - capture.last) > 4;
    // 곡이 넘어갔거나 처음으로 되감겼으면 마무리. 중간에 건너뛰면 버린다.
    if (!same || jumped) return endCapture(capture.seconds > 40 && (!same || capture.last > capture.duration - 6));
    if (playing) { capture.seconds += 1; capture.last = pos; if (capture.rec.state === 'paused') capture.rec.resume(); }
    else if (capture.rec.state === 'recording') capture.rec.pause();
    if (pos > capture.duration - 0.7) return endCapture(capture.seconds > 40);
    notice(`가사를 만들려고 듣는 중 ${Math.round((pos / capture.duration) * 100)}% · 다른 소리는 잠깐 꺼 줘`);
  } else if (wanted && playing && position() < track.duration * 0.5) {
    startCapture();
  }
}, 1000);

// 처음부터 다시 틀면서 가사를 만든다.
async function makeNow() {
  if (demoMode || !track) return notice('스포티파이에서 곡을 먼저 틀어줘');
  await startAudio();
  if (!audioStream) return notice('PC 소리를 읽지 못했어');
  endCapture(false);
  localStorage.removeItem('lrc:' + track.id);
  lines = []; current = -1; lyricsMissing = null;
  dropWords();
  await control('seek', 0);
  await control('play');
  base = 0; baseAt = performance.now(); playing = true;
  lyricsMissing = track.id;
  startCapture();
  openSettings(false);
}
$('makeBtn').onclick = () => makeNow();
