// 곡 분위기에 따른 배경. 스포티파이는 태그를 주지 않아 제목·앨범·가수·가사를 합쳐 짐작한다.
// 틀리면 설정의 "이 곡 배경"에서 고른다 (곡마다 기억).
const MOODS = {
  snow: { title: /navidad|雪|christmas|x-?mas|santa|snow|winter|jingle|holiday|noel|크리스마스|캐롤|산타|첫눈|눈꽃|겨울/i, lyric: /christmas|santa|snow|mistletoe|jingle|크리스마스|산타|첫눈|눈이 (오|내)|겨울/gi },
  water: { title: /\bsurf\b|\btide\b|\bswim|ocean|\bsea\b|wave|water|drown|under ?water|바다|파도|잠수|물속|심해/i, lyric: /ocean|drown|underwater|wave|바다|파도|물속|잠겨|가라앉|헤엄/gi },
  rain: { title: /lluvia|雨|\brain|storm|tears|장마|빗|비가|눈물|우산/i, lyric: /\brain|storm|tears|빗|비가|비 오|장마|우산|눈물/gi },
  blossom: { title: /blossom|cherry|flower|spring|bloom|벚꽃|꽃|봄날|새봄/i, lyric: /blossom|cherry|petal|flower|spring time|벚꽃|꽃잎|꽃이|봄날|봄이/gi },
  leaves: { title: /autumn|october|november|가을|낙엽|단풍/i, lyric: /autumn|october|november|가을|낙엽|단풍/gi },
  summer: { title: /\bsun\b|verano|夏|summer|sunshine|sunny|july|august|beach|여름|햇살|태양|해변/i, lyric: /summer|sunshine|sunlight|beach|여름|햇살|햇빛|태양/gi },
  dawn: { title: /dawn|sunrise|morning|4 ?am|5 ?am|새벽|아침|동틀/i, lyric: /dawn|sunrise|morning|새벽|아침|동이 트|해가 뜨/gi },
  neon: { title: /city|neon|seoul|downtown|drive|tokyo|night ?life|도시|서울|네온|드라이브/i, lyric: /\bcity\b|neon|seoul|downtown|drive|도시|서울|네온|가로등|강남|홍대/gi },
  fire: { title: /\bfire\b|flame|burn|lava|\bhot\b|불꽃|불길|화염|타올/i, lyric: /\bfire\b|flame|burn|lava|불꽃|불길|불타|타올라|태워/gi },
  fog: { title: /smoke|fog|mist|cloud|haze|연기|안개|담배|구름/i, lyric: /smoke|fog|mist|haze|weed|연기|안개|담배|구름/gi },
  space: { title: /space|galaxy|universe|meteor|comet|\bmoon\b|planet|\bstars?\b|우주|은하|유성|(^|\s)별|달빛|행성/i, lyric: /galaxy|universe|meteor|comet|\bmoon\b|planet|\bstars?\b|우주|은하|별똥|별빛|달빛|행성/gi },
  dark: { title: /dark|black|devil|hell|death|blood|demon|어둠|악마|지옥|죽/i, lyric: /dark|devil|\bhell\b|death|blood|demon|suicide|어둠|악마|지옥|죽|사라지고|자살/gi },
};

// 사용자가 듣는 곡 중 이름·가사만으로는 안 잡히는 것은 직접 정해 둔다 [제목, 가수, 배경]
const PICKS = [
  // 힙합: 곡의 주제에 맞춰 고른 것. 아름8 의 나머지 곡은 어둡게
  ['more', 'just music', 'fog'],
  ['gone', 'justhis', 'rain'],
  ['pokerface', 'c jamm', 'neon'],
  ['four seasons', 'yanghongwon', 'leaves'],
  ['4 seasons', 'yanghongwon', 'leaves'],
  ['사계', 'yanghongwon', 'leaves'],
  ['flight', 'e sens', 'dawn'],
  ['jealousyvalhalla', 'yanghongwon', 'fire'],
  ['gentleman', 'c jamm', 'fog'],
  ['polo', 'yanghongwon', 'neon'],
  ['siren', 'araheun', 'fire'],
  ['howmuch', 'araheun', 'neon'],
  ['shiny', 'araheun', 'space'],
  ['white speed', 'araheun', 'snow'],
  ['', 'araheun', 'dark'],
  ['surf', 'mac miller', 'water'], ['see you again', 'tyler', 'summer'], ['earrings', 'malcolm todd', 'neon'], ['shut up my moms calling', 'hotel ugly', 'dawn']];

// 힙합/R&B 가수는 가사에 비·꽃 같은 말이 나와도 감성 곡이 아닌 경우가 많다
const HIPHOP = /yang ?hong ?won|young ?b|justhis|c ?jamm|e ?sens|araheun|just music|no:?el|changmo|beenzino|swings|giriboy|kid milli|ash island|leellamarz|sik-?k|zico|dok2|the quiett|dynamic duo|epik high|ph-1|woodie|polodared|drake|travis|kendrick|tyler|kanye|\bye\b|future|양홍원|저스디스|씨잼|이센스|창모|빈지노|스윙스|기리보이|아라흔/i;
const SOFT = ['snow', 'water', 'rain', 'blossom', 'leaves', 'summer', 'dawn', 'space'];

// 제목 4점, 앨범 2점, 가사는 많이 나와도 3점까지. 4점이 안 되면 기본 배경 (가사만으로는 못 정한다).
// 힙합은 감성 배경을 가사로 정하지 않고, 어둡거나 거친 말이 아주 많을 때만 그쪽으로 기운다.
function detectMood(track, lines) {
  if (!track) return 'none';
  const title = (track.title || '').toLowerCase(), who = (track.artist || track.firstArtist || '').toLowerCase();
  const mine = PICKS.find(([t, a]) => title.startsWith(t) && who.includes(a));
  if (mine) return mine[2];
  const hiphop = HIPHOP.test(track.artist || track.firstArtist || '');
  const text = lines.map((l) => l.words.map((w) => w.text).join(' ')).join('\n');
  let best = 'none', top = 3.9;
  for (const [kind, m] of Object.entries(MOODS)) {
    const byName = (m.title.test(track.title || '') ? 4 : 0) + (m.title.test(track.album || '') ? 2 : 0);
    let byLyric = Math.min(3, Math.floor((text.match(m.lyric) || []).length / 4));
    if (hiphop && SOFT.includes(kind)) byLyric = 0;
    const lean = hiphop && kind === 'dark' && byLyric === 3 ? 1 : 0;
    const score = byName + byLyric + lean;
    if (score > top) { best = kind; top = score; }
  }
  // 정해 두지 않은 힙합 곡은 거친 쪽 배경만 후보로 두고, 가사에 네 번 이상 나올 때만 바꾼다
  if (best === 'none' && hiphop) {
    let hits = 3;
    for (const kind of ['neon', 'fire', 'fog', 'dark']) {
      const n = (text.match(MOODS[kind].lyric) || []).length;
      if (n > hits) { best = kind; hits = n; }
    }
  }
  return best;
}

const grain = Array.from({ length: 220 }, (_, i) => {
  const f = (n) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
  return { x: f(1), y: f(2), s: f(3), p: f(4) * 7 };
});
const wrap = (v) => v - Math.floor(v);

// 번지는 빛 한 점. 색마다 한 번만 그려 두고 늘여서 찍는다 (가볍게)
const glows = new Map();
function haze(g, color, x, y, r) {
  let c = glows.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 64;
    const k = c.getContext('2d'), fill = k.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, `rgba(${color}, 1)`); fill.addColorStop(0.45, `rgba(${color}, 0.4)`); fill.addColorStop(1, `rgba(${color}, 0)`);
    k.fillStyle = fill; k.fillRect(0, 0, 64, 64);
    glows.set(color, c);
  }
  g.drawImage(c, x - r, y - r, r * 2, r * 2);
}

// 위아래 색을 덮는다
function wash(g, W, H, a, stops) {
  const fill = g.createLinearGradient(0, 0, 0, H);
  for (const [at, color, alpha] of stops) fill.addColorStop(at, `rgba(${color}, ${alpha * a})`);
  g.fillStyle = fill; g.fillRect(0, 0, W, H);
}

// 흩날리며 떨어지는 잎 (뒤집히며 돈다)
function falling(g, t, W, H, a, colors, count, speed, size) {
  for (let i = 0; i < count; i++) {
    const d = grain[i];
    const y = wrap(d.y + t * speed * (0.6 + d.s)) * 1.1 - 0.05;
    const x = wrap(d.x + t * 0.012 + Math.sin(t * 0.6 + d.p) * 0.03);
    const r = H * size * (0.6 + d.s * 0.7);
    g.save();
    g.translate(x * W, y * H);
    g.rotate(d.p + t * (d.s - 0.5) * 1.6);
    g.scale(1, 0.25 + Math.abs(Math.sin(t * 1.3 + d.p)) * 0.75);
    g.globalAlpha = a * (0.35 + d.s * 0.4);
    g.fillStyle = colors[i % colors.length];
    g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.85, r, 0); g.quadraticCurveTo(0, r * 0.85, -r, 0); g.fill();
    g.restore();
  }
}

// a 는 0~1 (천천히 나타나고 사라진다)
function drawMood(g, now, W, H, kind, a) {
  if (a <= 0.01) return;
  const t = now / 1000;
  g.save();
  if (kind === 'snow') {
    g.fillStyle = '#eef3ff';
    for (const d of grain.slice(0, 170)) {
      const y = wrap(d.y + t * (0.025 + d.s * 0.045));
      const x = wrap(d.x + Math.sin(t * 0.5 + d.p) * 0.012 + t * 0.004);
      g.globalAlpha = a * (0.25 + d.s * 0.45);
      g.beginPath(); g.arc(x * W, y * H, H * (0.0012 + d.s * d.s * 0.0032), 0, Math.PI * 2); g.fill();
    }
  } else if (kind === 'rain') {
    g.fillStyle = `rgba(10, 16, 30, ${0.35 * a})`; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#9fb4d8'; g.lineWidth = 1;
    for (const d of grain.slice(0, 70)) { // 가사에 집중되게 드문드문, 천천히
      const y = wrap(d.y + t * (0.28 + d.s * 0.2)) * 1.2 - 0.1;
      const x = wrap(d.x - y * 0.06);
      g.globalAlpha = a * (0.05 + d.s * 0.1);
      g.beginPath(); g.moveTo(x * W, y * H); g.lineTo(x * W - H * 0.004, y * H + H * (0.025 + d.s * 0.03)); g.stroke();
    }
  } else if (kind === 'water') {
    const sea = g.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, `rgba(18, 82, 112, ${0.55 * a})`); sea.addColorStop(1, `rgba(2, 14, 34, ${0.75 * a})`);
    g.fillStyle = sea; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#8fd3e8';
    for (let i = 0; i < 4; i++) { // 위에서 일렁이는 빛
      g.globalAlpha = a * (0.13 - i * 0.025); g.lineWidth = H * (0.006 + i * 0.004);
      g.beginPath();
      for (let x = 0; x <= W; x += W / 40) g.lineTo(x, H * (0.05 + i * 0.05) + Math.sin(x / W * 11 + t * (0.7 - i * 0.1) + i * 2) * H * 0.016);
      g.stroke();
    }
    g.lineWidth = 1;
    for (const d of grain.slice(0, 50)) { // 떠오르는 공기 방울
      const y = 1 - wrap(d.y + t * (0.02 + d.s * 0.035));
      g.globalAlpha = a * (0.15 + d.s * 0.25);
      g.beginPath(); g.arc((d.x + Math.sin(t + d.p) * 0.006) * W, y * H, H * (0.002 + d.s * d.s * 0.006), 0, Math.PI * 2); g.stroke();
    }
  } else if (kind === 'blossom') {
    wash(g, W, H, a, [[0, '80, 36, 66', 0.35], [1, '42, 20, 40', 0.45]]);
    falling(g, t, W, H, a, ['#ffc4d8', '#ffdde8', '#f6a9c4'], 60, 0.028, 0.008);
  } else if (kind === 'leaves') {
    wash(g, W, H, a, [[0, '58, 30, 14', 0.4], [1, '34, 16, 8', 0.55]]);
    falling(g, t, W, H, a, ['#c9772f', '#a8492a', '#d8a23c'], 38, 0.035, 0.013);
  } else if (kind === 'summer') {
    wash(g, W, H, a, [[0, '20, 70, 120', 0.45], [0.6, '30, 70, 100', 0.25], [1, '110, 70, 30', 0.4]]);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * (0.3 + Math.sin(t * 0.4) * 0.04);
    haze(g, '255, 214, 140', W * 0.88, H * 0.04, H * 0.6);
    for (const d of grain.slice(0, 16)) { // 렌즈에 맺힌 빛
      g.globalAlpha = a * (0.05 + d.s * 0.08) * (0.7 + Math.sin(t * 0.5 + d.p) * 0.3);
      haze(g, '255, 232, 180', wrap(d.x + t * 0.003) * W, d.y * H, H * (0.015 + d.s * 0.035));
    }
  } else if (kind === 'dawn') {
    wash(g, W, H, a, [[0, '18, 24, 60', 0.55], [0.55, '70, 52, 96', 0.45], [0.82, '150, 82, 100', 0.45], [1, '214, 132, 88', 0.5]]);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * (0.22 + Math.sin(t * 0.25) * 0.05);
    haze(g, '255, 180, 130', W * 0.5, H * 1.12, H * 0.62);
  } else if (kind === 'neon') {
    wash(g, W, H, a, [[0, '10, 8, 30', 0.35], [1, '30, 10, 48', 0.5]]);
    g.globalCompositeOperation = 'lighter';
    const hues = ['255, 70, 150', '60, 200, 255', '255, 190, 80', '150, 90, 255'];
    grain.slice(0, 34).forEach((d, i) => { // 초점이 나간 도시 불빛
      g.globalAlpha = a * (0.12 + d.s * 0.2) * (0.75 + Math.sin(t * (0.4 + d.s) + d.p) * 0.25);
      haze(g, hues[i % 4], wrap(d.x + t * (0.003 + d.s * 0.006)) * W, H * (0.66 + d.y * 0.36), H * (0.012 + d.s * 0.038));
    });
  } else if (kind === 'fire') {
    wash(g, W, H, a, [[0, '12, 4, 4', 0.3], [0.7, '50, 12, 6', 0.4], [1, '130, 38, 8', 0.6]]);
    g.globalCompositeOperation = 'lighter';
    for (const d of grain.slice(0, 90)) { // 위로 날리는 불씨
      const y = 1.02 - wrap(d.y + t * (0.045 + d.s * 0.08));
      g.globalAlpha = a * Math.max(0, Math.min(1, (y - 0.15) * 1.6)) * (0.35 + d.s * 0.5);
      haze(g, '255, 140, 50', (d.x + Math.sin(t * 1.4 + d.p) * 0.012) * W, y * H, H * (0.004 + d.s * d.s * 0.008));
    }
  } else if (kind === 'fog') {
    wash(g, W, H, a, [[0, '30, 34, 38', 0.3], [1, '44, 48, 54', 0.4]]);
    grain.slice(0, 14).forEach((d, i) => { // 옆으로 흐르는 연기 덩어리
      const x = wrap(d.x + t * (0.006 + d.s * 0.01) * (i % 2 ? 1 : -1)) * 1.6 - 0.3;
      g.globalAlpha = a * (0.07 + d.s * 0.07);
      haze(g, '190, 198, 210', x * W, H * (0.3 + d.y * 0.7 + Math.sin(t * 0.2 + d.p) * 0.03), H * (0.2 + d.s * 0.22));
    });
  } else if (kind === 'space') {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * 0.16;
    haze(g, '90, 70, 200', W * 0.2, H * 0.3, H * 0.6);
    haze(g, '40, 130, 190', W * 0.82, H * 0.72, H * 0.55);
    g.fillStyle = '#dfe6ff';
    for (const d of grain.slice(0, 120)) {
      g.globalAlpha = a * (0.15 + d.s * 0.5) * (0.6 + Math.sin(t * (0.8 + d.s) + d.p * 3) * 0.4);
      g.beginPath(); g.arc(d.x * W, d.y * H, H * (0.0007 + d.s * d.s * 0.0018), 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 2; i++) { // 가끔 지나가는 유성
      const every = 4.5 + i * 2.7, turn = Math.floor(t / every + i * 0.5), k = wrap(t / every + i * 0.5) / 0.22;
      if (k > 1) continue;
      const d = grain[(turn * 7 + i * 31) % grain.length];
      const x = (0.25 + d.x * 0.75) * W - k * W * 0.2, y = d.y * 0.3 * H + k * H * 0.22;
      const tail = g.createLinearGradient(x, y, x + W * 0.07, y - H * 0.077);
      tail.addColorStop(0, 'rgba(235, 240, 255, 1)'); tail.addColorStop(1, 'rgba(235, 240, 255, 0)');
      g.globalAlpha = a * Math.sin(k * Math.PI) * 0.8;
      g.strokeStyle = tail; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + W * 0.07, y - H * 0.077); g.stroke();
    }
  } else if (kind === 'dark') {
    g.fillStyle = `rgba(0, 0, 0, ${0.55 * a})`; g.fillRect(0, 0, W, H);
    const edge = g.createRadialGradient(W / 2, H * 0.54, H * 0.2, W / 2, H * 0.54, W * 0.65);
    edge.addColorStop(0, 'transparent'); edge.addColorStop(1, `rgba(0, 0, 0, ${0.8 * a})`);
    g.fillStyle = edge; g.fillRect(0, 0, W, H);
  }
  g.restore();
}
