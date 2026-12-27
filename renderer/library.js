// 보관함: 스포티파이 창을 열지 않고 앱 안에서 앨범·플레이리스트를 골라 튼다.
let libTab = 'recent', libAsk = 0;

function openLibrary(on = !$('library').classList.contains('open')) {
  $('library').classList.toggle('open', on);
  if (on) { openSettings(false); loadLibrary(libTab); }
  wake();
}

function showLibrary(res) {
  const list = $('libList');
  list.textContent = '';
  $('libLogin').hidden = !res.needLogin;
  $('libNote').textContent = res.needLogin
    ? '보관함을 보려면 한 번만 다시 연결해줘. 브라우저에서 동의를 누르면 돼.'
    : !res.ok ? res.message || '불러오지 못했어' : res.items.length ? '' : '아직 아무것도 없어';
  for (const item of res.items || []) {
    const row = document.createElement('button');
    const art = document.createElement(item.art ? 'img' : 'i');
    if (item.art) { art.src = item.art; art.alt = ''; art.loading = 'lazy'; }
    const text = document.createElement('span'), name = document.createElement('b'), sub = document.createElement('small');
    name.textContent = item.name;
    sub.textContent = item.sub || '';
    text.append(name, sub);
    row.append(art, text);
    row.onclick = () => playItem(item);
    list.append(row);
  }
}

async function loadLibrary(kind, q) {
  const ask = ++libAsk;
  if (kind !== 'search') libTab = kind;
  document.querySelectorAll('[data-lib]').forEach((b) => b.classList.toggle('on', b.dataset.lib === kind));
  if (!window.bridge?.library) return showLibrary({ ok: false, message: '앱에서만 쓸 수 있어' });
  $('libList').textContent = '';
  $('libNote').textContent = '불러오는 중…';
  const res = await window.bridge.library(kind, q);
  if (ask === libAsk) showLibrary(res); // 늦게 온 이전 답은 버린다
}

async function playItem(item) {
  openLibrary(false);
  notice(`"${item.name}" 트는 중…`);
  const res = await window.bridge.play(item.uri);
  if (!res.ok) return notice(res.message || '틀지 못했어');
  demoMode = false;
  notice('');
  setTimeout(poll, 400);
  setTimeout(poll, 1500);
}

$('libBtn').onclick = () => openLibrary();
$('libClose').onclick = () => openLibrary(false);
$('libLogin').onclick = () => { openLibrary(false); openSettings(true); $('loginBtn').click(); };
document.querySelectorAll('[data-lib]').forEach((b) => (b.onclick = () => loadLibrary(b.dataset.lib)));
$('libSearch').onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.value.trim()) loadLibrary('search', e.target.value.trim());
  if (e.key === 'Escape') openLibrary(false);
};
addEventListener('keydown', (e) => { if (e.code === 'Escape') openLibrary(false); });
