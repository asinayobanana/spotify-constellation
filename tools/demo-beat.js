// 시연용 비트를 직접 합성한다(원곡 없음). node tools/demo-beat.js <출력.wav> <박자.json>
const fs = require('fs');
const { parseLrc } = require('../renderer/lyric-time.js');
const [, , wavOut, beatOut] = process.argv;
const SR = 44100, LEN = 19, BAR = 3.4, BEAT = BAR / 4;
const mix = new Float32Array(SR * LEN);
let seed = 1;
const noise = () => ((seed = (seed * 48271) % 2147483647) / 1073741823.5) - 1;

function add(at, dur, fn) {
  const from = Math.max(0, Math.round(at * SR));
  for (let i = from; i < Math.min(mix.length, from + dur * SR); i++) mix[i] += fn((i - from) / SR);
}
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const kick = (at, v = 1) => add(at, 0.35, (t) => v * 0.9 * Math.sin(2 * Math.PI * (48 * t + 90 * (1 - Math.exp(-t * 28)) / 28)) * Math.exp(-t * 11));
const snare = (at, v = 1) => add(at, 0.22, (t) => v * (0.34 * noise() + 0.2 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t * 22));
const hat = (at, v = 1) => { let last = 0; add(at, 0.05, (t) => { const n = noise(); const hp = n - last; last = n; return v * 0.09 * hp * Math.exp(-t * 90); }); };
const bass = (at, midi, dur, v = 1) => add(at, dur, (t) => v * 0.34 * Math.tanh(2 * Math.sin(2 * Math.PI * hz(midi) * t)) * Math.min(1, t * 80) * Math.min(1, (dur - t) * 8));
const pad = (at, notes, dur, v = 1) => notes.forEach((m) => add(at, dur, (t) => v * 0.035 * (Math.sin(2 * Math.PI * hz(m) * t) + Math.sin(2 * Math.PI * hz(m) * 1.004 * t)) * Math.min(1, t * 3) * Math.min(1, (dur - t) * 3)));
const pluck = (at, midi) => [0, 0.21].forEach((d, k) => add(at + d, 0.5, (t) => (k ? 0.05 : 0.14) * (Math.sin(2 * Math.PI * hz(midi) * t) + 0.3 * Math.sin(4 * Math.PI * hz(midi) * t)) * Math.min(1, t * 400) * Math.exp(-t * 9)));

const beats = [];
const hit = (at) => beats.push(Number(at.toFixed(3)));
const chords = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]];
function bar(at, chord, full, until) {
  const root = chords[chord][0] - 24;
  pad(at, chords[chord], Math.min(BAR, until - at), full ? 1.2 : 1);
  for (const b of full ? [0, 0.75, 2.5] : [0]) if (at + b * BEAT < until) { kick(at + b * BEAT, full ? 1 : 0.6); hit(at + b * BEAT); }
  if (at + 2 * BEAT < until) { snare(at + 2 * BEAT, full ? 1 : 0.5); hit(at + 2 * BEAT); }
  for (let s = 0; s < (full ? 16 : 8); s++) { const t = at + s * BEAT / (full ? 4 : 2); if (t < until) hat(t, s % 2 ? 0.6 : 1); }
  if (full) { bass(at, root, BEAT * 1.8); bass(at + 2.5 * BEAT, root + (chord % 2 ? 7 : 0), BEAT * 1.3); }
}
bar(0.2, 0, false, 3.6);
bar(3.6, 1, false, 6.3);
// 터지기 직전: 상승음과 잘게 쪼갠 스네어
add(5.4, 1.6, (t) => (t / 1.6) ** 2 * (0.12 * noise() + 0.08 * Math.sin(2 * Math.PI * (220 * t + 260 * t * t))) * (t < 1.45 ? 1 : 0));
for (let k = 0; k < 8; k++) snare(5.9 + k * 0.12, 0.25 + k * 0.07);
add(7.0, 2.2, (t) => 0.55 * noise() * Math.exp(-t * 3) + 0.6 * Math.sin(2 * Math.PI * 42 * t) * Math.exp(-t * 2));
bar(7.0, 2, true, 10.4);
bar(10.4, 3, true, 13.0);
add(12.6, 0.9, (t) => 0.16 * noise() * Math.sin(Math.PI * t / 0.9) ** 3); // 곡 전환
bar(13.5, 1, true, 16.9);
bar(16.9, 0, true, LEN - 0.1);

// 단어가 나오는 순간마다 음을 하나씩 얹어 박자와 가사가 맞는지 들리게 한다.
const app = fs.readFileSync(__dirname + '/../renderer/app.js', 'utf8');
const lines = parseLrc(app.match(/const DEMO_LRC = `([\s\S]*?)`;/)[1]);
const scale = [69, 72, 74, 76, 79, 81];
for (const [offset, until] of [[0, 13], [13, LEN]]) {
  lines.forEach((l, i) => l.words.forEach((w, k) => { if (offset + w.t < until) pluck(offset + w.t, scale[(i * 2 + k) % scale.length]); }));
}

const peak = mix.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const pcm = Buffer.alloc(44 + mix.length * 2);
pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 2, 28);
pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(mix.length * 2, 40);
mix.forEach((v, i) => pcm.writeInt16LE(Math.round((v / peak) * 0.89 * 32767 * Math.min(1, (LEN - i / SR) / 1.2)), 44 + i * 2));
fs.writeFileSync(wavOut, pcm);
fs.writeFileSync(beatOut, JSON.stringify(beats));
console.log('beats', beats.length);
