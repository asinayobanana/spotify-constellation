const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, session, desktopCapturer, Tray, Menu, nativeImage, screen } = require('electron');
const { execFile } = require('child_process');
const spotify = require('./spotify');
const media = require('./media');
const { fetchLyrics } = require('./lyrics');
const whisper = require('./transcribe');

// SHOT=폴더 : 창을 띄우지 않고 데모 화면을 찍는 검증 모드
const SHOT = process.env.SHOT;
if (SHOT) app.setPath('userData', path.join(SHOT, 'profile'));
else if (!app.requestSingleInstanceLock()) app.quit();

// 메모리 줄이기: 네트워크·소리 프로세스를 본체에 합친다. 화면 모습은 그대로. (GPU 합치기·DirectComposition 끄기는 전체 화면에서 더 늘어 뺐다)
if (!SHOT) {
  app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2');
  app.commandLine.appendSwitch('disable-features', 'AudioServiceOutOfProcess,SpareRendererForSitePerProcess,HardwareMediaKeyHandling');
  // 화면 쪽 자바스크립트 힙을 작게 유지 (재 보면 100~200MB 로 들쭉날쭉하던 것이 120MB 안팎에 머문다)
  app.commandLine.appendSwitch('js-flags', '--optimize-for-size --max-semi-space-size=1');
}

let win;
let tray;
let wallpaper = false;
const prefsFile = () => path.join(app.getPath('userData'), 'window.json');

// 배경화면 모드는 바탕화면 아이콘 뒤라 마우스·키보드가 닿지 않는다. 끄기는 트레이에서.
function setWallpaper(on) {
  wallpaper = on;
  fs.writeFileSync(prefsFile(), JSON.stringify({ wallpaper }));
  const old = win;
  createWindow();
  old.destroy();
  buildTray();
}

function trayIcon() {
  const s = 16;
  const px = Buffer.alloc(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    if (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 7) px.fill(235, (y * s + x) * 4, (y * s + x) * 4 + 4);
  }
  return nativeImage.createFromBitmap(px, { width: s, height: s });
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.setToolTip('Constellation');
    tray.on('click', () => { if (!wallpaper) { win.restore(); win.show(); win.focus(); } });
  }
  const send = (cmd) => () => win.webContents.send('cmd', cmd);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '배경화면 모드', type: 'checkbox', checked: wallpaper, click: (item) => setWallpaper(item.checked) },
    { label: '재생 / 일시정지', click: send('toggle') },
    { label: '다음 곡', click: send('next') },
    { label: '스포티파이 연결', click: send('login') }, // 배경화면 모드는 키보드·마우스가 닿지 않는다
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]));
}

// 배경화면은 가장 오른쪽 모니터에 깐다 (모니터가 하나면 그 모니터).
function rightmostBounds() {
  return screen.getAllDisplays().reduce((a, b) => (b.bounds.x > a.bounds.x ? b : a)).bounds;
}

function createWindow() {
  const bare = SHOT || wallpaper;
  win = new BrowserWindow({
    icon: require('path').join(__dirname, 'constellation2.ico'),
    ...(wallpaper ? rightmostBounds() : { width: SHOT ? 1600 : 1280, height: SHOT ? 900 : 760 }),
    show: !SHOT && !wallpaper,
    frame: !!SHOT,
    focusable: !wallpaper,
    skipTaskbar: wallpaper,
    ...(bare ? {} : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#bbbbbb', height: 32 } }),
    backgroundColor: '#050505',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), offscreen: !!SHOT, spellcheck: false, backgroundThrottling: !wallpaper },
  });
  // 작업 표시줄 우클릭 메뉴의 아이콘·이름 (없으면 electron.exe 것이 나온다)
  if (process.platform === 'win32' && !SHOT) win.setAppDetails({
    appId: 'Constellation.Lyrics.v2',
    appIconPath: require('path').join(__dirname, 'constellation2.ico'),
    appIconIndex: 0,
    relaunchCommand: `"${process.execPath}" "${__dirname}"`,
    relaunchDisplayName: 'Constellation',
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // 클릭 없이도 PC 소리를 읽을 수 있게 사용자 동작으로 표시해 실행한다.
  const made = win.webContents;
  if (!SHOT) made.once('did-finish-load', () => made.executeJavaScript('startAudio()', true).catch(() => {}));
  if (wallpaper) {
    const target = win;
    target.webContents.once('did-finish-load', () => {
      const hwnd = target.getNativeWindowHandle().readBigUInt64LE().toString();
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'wallpaper.ps1'), '-Hwnd', hwnd],
        { windowsHide: true }, (err) => {
          if (err) { console.error('wallpaper', err.message); return setWallpaper(false); }
          target.showInactive();
          target.setBounds(rightmostBounds());
        });
    });
  }
  if (SHOT) shoot();
}

async function shoot() {
  const wc = win.webContents;
  wc.on('console-message', (e) => console.log('[renderer]', e.message));
  await new Promise((r) => wc.once('did-finish-load', r));
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const snap = async (name) => fs.writeFileSync(path.join(SHOT, name), (await wc.capturePage()).toPNG());
  if (process.env.SHOT_JS) {
    console.log('[test]', JSON.stringify(await wc.executeJavaScript(fs.readFileSync(process.env.SHOT_JS, 'utf8'))));
    await snap('test.png');
    return app.quit();
  }
  if (process.env.SHOT_VIDEO) { await record(path.join(SHOT, `demo-${process.env.SHOT_VIDEO}.mp4`)); return app.quit(); }
  await wait(5.2); await snap('lyrics.png');
  await wait(3.3); await snap('lyrics2.png');
  await wc.executeJavaScript("window.__test.view('art')");
  await wait(1.5); await snap('art.png');
  await wc.executeJavaScript("window.__test.settings(true)");
  await wait(0.8); await snap('settings.png');
  app.quit();
}

// 가짜 시계로 한 장씩 그려 ffmpeg로 넘긴다. 녹화 속도와 상관없이 60fps가 고르게 나온다.
async function record(out) {
  const wc = win.webContents;
  const run = (js) => wc.executeJavaScript(js);
  const FPS = 60, SECONDS = 19;
  await new Promise((r) => setTimeout(r, 600));
  await run("window.__test.fps('60'); window.__test.virtual()");
  await new Promise((r) => setTimeout(r, 200));
  await run('window.__test.restart()');
  const beats = process.env.SHOT_BEATS ? JSON.parse(fs.readFileSync(process.env.SHOT_BEATS)) : [];
  const cues = [...(process.env.SHOT_CUES ? JSON.parse(process.env.SHOT_CUES) : [[7.0, 'window.__test.climax()'], [13, 'window.__test.next()']]), ...beats.map((t) => [t, 'window.__test.beat()'])].sort((a, b) => a[0] - b[0]);
  const audio = process.env.SHOT_AUDIO ? ['-i', process.env.SHOT_AUDIO, '-c:a', 'aac', '-b:a', '192k', '-shortest'] : [];
  const { width, height } = (await wc.capturePage()).getSize();
  const ff = require('child_process').spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', width + 'x' + height, '-r', String(FPS), '-i', '-', ...audio,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r) => ff.on('close', r));
  for (let n = 0; n < SECONDS * FPS; n++) {
    while (cues.length && n / FPS >= cues[0][0]) await run(cues.shift()[1]);
    await run(`window.__test.step(${1000 / FPS})`);
    const image = await wc.capturePage();
    if (!ff.stdin.write(image.toBitmap())) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await done;
}

app.whenReady().then(() => {
  spotify.load();
  // 렌더러가 getDisplayMedia를 부르면 PC에서 나는 소리(loopback)를 넘긴다.
  session.defaultSession.setDisplayMediaRequestHandler((req, callback) => {
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }) // 소리만 필요: 화면 미리보기를 만들지 않는다
      .then((s) => callback({ video: s[0], audio: 'loopback' }))
      .catch(() => callback({}));
  });

  ipcMain.handle('status', () => ({ demo: !!SHOT, loggedIn: spotify.loggedIn(), redirect: spotify.REDIRECT }));
  ipcMain.handle('login', async (e, id) => {
    try { await spotify.login(id); return { ok: true }; } catch (err) { return { ok: false, message: err.message }; }
  });
  ipcMain.handle('logout', () => spotify.logout());
  ipcMain.handle('state', async () => {
    try { return await media.state(); } catch (err) { return { ok: false, message: err.message }; }
  });
  ipcMain.handle('control', async (e, action, value) => {
    try { return await media.control(action, value); } catch (err) { return { ok: false, message: err.message }; }
  });
  // my-lyrics/<제목=다른 제목> - <가수>[@길이초].lrc|.txt : 공개 가사가 없을 때 쓴다.
  // .lrc 는 시간까지 있는 것, .txt 는 사용자가 준 글 (앱이 들으면서 시간을 맞춘다)
  function myLyrics(track, ext) {
    const key = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
    const dir = path.join(__dirname, 'my-lyrics');
    try {
      const file = fs.readdirSync(dir).find((f) => {
        if (!f.endsWith(ext)) return false;
        const [name, length] = f.slice(0, -ext.length).split('@');
        const [titles, artist] = name.split(' - ');
        const sameArtist = !artist || key(track.artist).includes(key(artist)) || key(artist).includes(key(track.artist));
        return sameArtist && (titles.split('=').some((t) => key(t) === key(track.title)) || (length && Math.abs(length - track.duration) <= 1.5));
      });
      return file ? fs.readFileSync(path.join(dir, file), 'utf8') : null;
    } catch { return null; }
  }

  ipcMain.handle('library', async (e, kind, q) => {
    try { return await spotify.library(kind, q); } catch (err) { return { ok: false, message: err.message }; }
  });
  ipcMain.handle('play', async (e, uri) => {
    try { return await spotify.play(uri); } catch (err) { return { ok: false, message: err.message }; }
  });
  ipcMain.handle('lyrics', async (e, track) => {
    // 사람이 맞춘 LRCLIB 가사가 먼저, 없으면 my-lyrics
    const lrc = myLyrics(track, '.lrc'), text = myLyrics(track, '.txt');
    try { const found = await fetchLyrics(track);
      return { ok: true, lrc: found.synced || lrc, plain: text || found.plain, mine: !found.synced && !!text }; } catch (err) {
      return lrc || text ? { ok: true, lrc, plain: text, mine: !!text } : { ok: false, message: err.message };
    }
  });
  ipcMain.handle('transcribe', async (e, buffer, offset, duration, text) => {
    if (!whisper.ready()) return { ok: false, message: '음성 인식이 설치돼 있지 않아' };
    try { return { ok: true, lrc: await whisper.transcribe(buffer, offset, duration, text) }; } catch (err) { return { ok: false, message: err.message }; }
  });
  ipcMain.handle('fullscreen', () => win.setFullScreen(!win.isFullScreen()));
  ipcMain.handle('wallpaper', () => setTimeout(() => setWallpaper(true), 100));

  if (!SHOT) {
    try { wallpaper = !!JSON.parse(fs.readFileSync(prefsFile())).wallpaper; } catch { /* 처음 실행 */ }
  }
  if (!SHOT) media.start();
  createWindow();
  if (!SHOT) buildTray();
  // 배경화면 모드에서 해상도·모니터가 바뀌면 다시 붙여 화면에 맞춘다
  let refit = null;
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, () => {
    clearTimeout(refit);
    refit = setTimeout(() => { if (wallpaper) setWallpaper(true); }, 1500);
  });
  // 스포티파이를 따로 켜지 않아도 되게, 꺼져 있으면 최소화해서 같이 켠다 (소리는 스포티파이가 낸다)
  if (!SHOT && spotify.loggedIn()) spotify.launch().catch(() => {});
});

app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
