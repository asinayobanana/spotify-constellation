// 녹음한 소리를 로컬 Whisper 로 가사(LRC)로 바꾼다. 녹음 파일은 끝나면 지운다.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const dir = path.join(__dirname, 'whisper');
const python = path.join(dir, 'venv', 'Scripts', 'python.exe');
let queue = Promise.resolve(); // GPU 는 한 번에 한 곡만

function transcribe(buffer, offset, duration, text) {
  const job = queue.then(() => new Promise((resolve, reject) => {
    const stem = path.join(require('os').tmpdir(), `constellation-${Date.now()}`);
    const audio = `${stem}.webm`, lrc = `${stem}.lrc`;
    fs.writeFileSync(audio, Buffer.from(buffer));
    const words = `${stem}.txt`; // 가사 글이 있으면 인식은 시간 맞추기에만 쓴다
    if (text) fs.writeFileSync(words, String(text));
    execFile(python, ['-I', path.join(dir, 'transcribe.py'), audio, lrc, String(Number(offset) || 0), String(Number(duration) || 0), ...(text ? [words] : [])],
      { windowsHide: true, timeout: 600000 }, (err, stdout, stderr) => {
        let result = null;
        try { result = fs.readFileSync(lrc, 'utf8'); } catch { /* 실패 */ }
        for (const f of [audio, lrc, words]) fs.rm(f, { force: true }, () => {});
        err || result === null ? reject(new Error(stderr.trim().split('\n').pop() || '음성 인식 실패')) : resolve(result);
      });
  }));
  queue = job.catch(() => {});
  return job;
}

module.exports = { transcribe, ready: () => fs.existsSync(python) };
