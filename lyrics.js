// LRCLIB(무료 공개 가사 DB)에서 시간 정보가 있는 가사를 가져온다.
const HEADERS = { 'User-Agent': 'spotify-constellation/0.1' };
const cache = new Map();

// 가사 DB 에 다른 이름으로 올라온 가수들
const ALIASES = [['ARAHEUN', '아라흔', '반타 01', 'VANTA 01'], ['양홍원', 'YANGHONGWON', 'Young B', '0B', '영비'], ['저스디스', 'JUSTHIS'], ['이센스', 'E SENS'], ['씨잼', 'C JAMM'], ['빈지노', 'Beenzino'], ['창모', 'CHANGMO']];

// 스포티파이는 영어 제목을 주는데 DB 에는 한글로 올라간 곡들
const TITLES = [['4 Seasons', 'Four Seasons', '사계'], ['Flight', '비행'], ['More', '더'], ['Pokerface', '포커페이스'], ['Gentleman', '젠틀맨'], ['SIREN', '사이렌'], ['WHITE SPEED', '하얀질주'], ['SHINY', '샤이니']];

// LRCLIB 은 가끔 10초 넘게 걸린다. 넉넉히 기다리고 한 번 더 시도한다.
async function getJson(url, again = 2) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
    if (res.status === 404) return null;
    if (res.status === 429 && again) { await new Promise((r) => setTimeout(r, 1500)); return getJson(url, again - 1); }
    if (!res.ok) throw new Error(`lyrics ${res.status}`);
    return await res.json();
  } catch (err) {
    if (again > 1) return getJson(url, 0);
    throw err;
  }
}

const key = (v) => String(v || '').toLowerCase().replace(/[^0-9a-z가-힣ぁ-んァ-ン一-龥]/g, '');
// "제목 (feat. 누구)", "제목 - Remastered" 같은 꼬리를 뗀 제목
const bare = (t) => String(t || '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, '').replace(/\s+(feat|ft)\.?\s.*$/i, '').trim() || t;

async function fetchLyrics({ id, title, firstArtist, album, duration }) {
  if (cache.has(id)) return cache.get(id);
  const aliases = ALIASES.find((g) => g.some((n) => key(n) === key(firstArtist))) || [firstArtist];
  const other = TITLES.find((g) => g.some((n) => key(n) === key(bare(title)))) || [];
  const titles = [...new Set([title, bare(title), ...other])];
  const queries = [`get?${new URLSearchParams({ track_name: title, artist_name: firstArtist, album_name: album, duration: String(Math.round(duration)) })}`];
  for (const t of titles) {
    queries.push(`search?${new URLSearchParams({ track_name: t, artist_name: firstArtist })}`, `search?${new URLSearchParams({ track_name: t })}`);
    for (const a of aliases) queries.push(`search?${new URLSearchParams({ q: `${t} ${a}` })}`);
  }
  const sameTitle = (x) => titles.some((t) => key(bare(x.trackName)) === key(bare(t)));
  const sameArtist = (x) => aliases.some((n) => key(x.artistName).includes(key(n)));
  // 다른 버전은 타이밍이 어긋나니 길이가 비슷해야 한다. 가수 표기가 달라도 제목과 길이가 똑같으면 같은 곡으로 본다
  const fits = (x) => { const gap = Math.abs(x.duration - duration); return gap <= 3 && (sameArtist(x) || (sameTitle(x) && gap <= 1.5)); };
  // 가능성 높은 것부터 하나씩 묻고, 시간 있는 가사를 찾으면 바로 멈춘다 (한꺼번에 물으면 거절당한다)
  const match = [];
  let failed = null;
  for (const q of [...new Set(queries)]) {
    try {
      const answer = await getJson(`https://lrclib.net/api/${q}`);
      if (answer) match.push(...[answer].flat().filter(fits));
    } catch (err) { failed = err; }
    if (match.some((x) => x.syncedLyrics && sameArtist(x))) break;
  }
  match.sort((a, b) => (sameArtist(b) && sameTitle(b)) - (sameArtist(a) && sameTitle(a)) || Math.abs(a.duration - duration) - Math.abs(b.duration - duration));
  const hit = match.find((x) => x.syncedLyrics) || match.find((x) => x.plainLyrics);
  if (!hit?.syncedLyrics && failed) { if (!hit) throw failed; return { synced: null, plain: hit.plainLyrics }; } // 못 물어본 게 있으면 기억하지 않는다
  const result = { synced: hit?.syncedLyrics || null, plain: hit?.plainLyrics || null };
  cache.set(id, result);
  return result;
}

module.exports = { fetchLyrics };
