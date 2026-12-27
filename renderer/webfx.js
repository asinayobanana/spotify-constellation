// 속사포 때 거미줄과 별자리의 중간: 살이 확 뻗고, 매듭의 별들이 군데군데 곧은 선으로 이어진다. 단어의 별은 살 위에 있다. 가사 뒤에 그린다.
// app.js 의 g, chain, current, burst, lines 를 쓴다.
(() => {
  const rand = (a, b) => a + Math.random() * (b - a);
  const out = (v) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 4; // 확 나갔다가 멈춘다
  let web = null;
  // 속사포에는 다른 연출(여러 갈래, 튀어나오기)도 있다. 거미줄은 가끔만: 한 번 나오면 40초는 쉬고, 그 뒤에도 셋 중 하나꼴
  const REST = 40000, CHANCE = 0.35;
  let lastAt = -1e9, asked = null;

  // 거미줄 구조: 앨범 가운데에서 살(방사선)이 뻗고, 살과 살 사이를 겹겹이 잇는다. 단어의 별은 살 위에 놓인다
  // 반지름은 화면 높이 단위의 타원 거리 (가로를 1.6배로 늘린다)
  const RINGS = [0.27, 0.39, 0.54];

  function make(now, nodes) {
    // 거미줄일 때는 단어를 앨범 둘레에 고르게 돌려 놓는다 (읽는 순서대로, 안쪽·바깥쪽 번갈아)
    const from = rand(-Math.PI, Math.PI), turn = Math.random() < 0.5 ? -1 : 1;
    nodes.forEach((n, i) => {
      const a = from + turn * ((i + rand(-0.12, 0.12)) / nodes.length) * Math.PI * 2, far = i % 2;
      n.tx = Math.cos(a) * (far ? 0.68 : 0.5);
      n.ty = Math.sin(a) * (far ? 0.34 : 0.265) + 0.02;
      n.x = n.tx * 0.75; n.y = n.ty * 0.75; // 가운데 쪽에서 밀려 나온다
    });
    // 단어가 있는 방향은 그 별을 지나는 살, 빈 방향은 빈 살을 채운다
    const way = nodes.map((n) => Math.atan2(n.ty, n.tx / 1.6));
    const extra = [];
    const near = (a, list, lim) => list.some((w) => Math.abs(Math.atan2(Math.sin(w - a), Math.cos(w - a))) < lim);
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI + ((k + 0.5 + rand(-0.3, 0.3)) / 9) * Math.PI * 2;
      if (!near(a, way, 0.45)) extra.push([Math.cos(a) * 0.45 * 1.6, Math.sin(a) * 0.45]);
    }
    const all = way.concat(extra.map(([x, y]) => Math.atan2(y, x / 1.6)));
    // 살은 각도 순서. 거의 같은 방향이 겹치면 하나만 둔다
    const spokes = [];
    all.map((_, i) => i).sort((p, q) => all[p] - all[q]).forEach((i) => { if (!spokes.length || all[i] - all[spokes[spokes.length - 1]] > 0.3) spokes.push(i); });
    const knots = spokes.map(() => RINGS.map((r) => ({ r: r * rand(0.82, 1.18), link: Math.random() < 0.62, cross: Math.random() < 0.18 })));
    web = { born: now, line: current, nodes, extra, spokes, knots, gone: 0 };
  }

  // pts: chain 과 같은 순서의 화면 좌표. 돌려주는 값은 거미줄이 켜진 정도(원래 잇는 선을 숨기는 데 쓴다)
  window.drawWeb = (now, pts, W, H) => {
    if (burst && current >= 0 && asked !== lines[current]) {
      const nodes = chain.filter((n) => n.line === current);
      if (nodes.length > 2) { // 줄마다 한 번만 정한다
        asked = lines[current];
        if (now - lastAt > REST && Math.random() < (window.__webChance ?? CHANCE)) { make(now, nodes); lastAt = now; }
      }
    }
    if (!web) return { line: null, amount: 0 };
    if (web.line !== current && !web.gone) web.gone = now;
    const amount = web.gone ? 1 - (now - web.gone) / 450 : 1;
    if (amount <= 0) { web = null; return { line: null, amount: 0 }; }
    // 별 하나가 빠지면 마지막 자리를 기억해 둔다
    const stars = web.nodes.map((n, i) => pts[chain.indexOf(n)] || web.last?.[i]);
    if (stars.every(Boolean)) web.last = stars.concat(web.extra.map(([x, y]) => [W / 2 + x * H, H * 0.54 + y * H]));
    if (!web.last) return { line: web.line, amount };

    g.save();
    g.lineCap = 'round';
    g.strokeStyle = g.fillStyle = '#f2f0ec';
    const cx = W / 2, cy = H * 0.54, t = now - web.born;
    const rho = (p) => Math.max(0.05, Math.hypot((p[0] - cx) / 1.6, p[1] - cy) / H);
    // 살 i 위에서 가운데로부터 r 만큼 떨어진 점
    const on = (i, r) => { const p = web.last[web.spokes[i]], k = r / rho(p); return [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]; };
    const line = (a, b, sag, alpha, width) => {
      g.globalAlpha = alpha * amount; g.lineWidth = Math.max(1, H * 0.0015 * width);
      g.beginPath(); g.moveTo(a[0], a[1]);
      g.quadraticCurveTo((a[0] + b[0]) / 2 + (cx - (a[0] + b[0]) / 2) * sag, (a[1] + b[1]) / 2 + (cy - (a[1] + b[1]) / 2) * sag, b[0], b[1]);
      g.stroke();
    };
    const n = web.spokes.length;
    const shake = Math.exp(-Math.max(0, t - 420) / 220) * Math.sin(t / 32) * Math.min(1, Math.max(0, (t - 320) / 90)); // 다 펴질 때 한 번 출렁
    const reach = out(t / 340); // 살이 가운데에서 화면 끝까지 확 뻗는다
    for (let i = 0; i < n; i++) {
      const edge = on(i, 0.175), end = on(i, 1.1);
      line(edge, [edge[0] + (end[0] - edge[0]) * reach, edge[1] + (end[1] - edge[1]) * reach], 0, 0.36, 1);
    }
    RINGS.forEach((_, k) => { // 안쪽 겹부터 차례로 걸린다
      const open = out((t - 110 - k * 75) / 260);
      if (open <= 0) return;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const q = web.knots[i][k], grow = 0.55 + 0.45 * open;
        if (q.link) line(on(i, q.r * grow), on(j, web.knots[j][k].r * grow), shake * 0.05, (0.56 - k * 0.1) * open, 1);
        if (q.cross && k + 1 < RINGS.length) line(on(i, q.r * grow), on(j, web.knots[j][k + 1].r * grow), 0, 0.26 * open, 0.8);
      }
    });
    // 겹과 살이 만나는 곳 몇 군데에 작은 별
    web.knots.forEach((list, i) => list.forEach((q, k) => {
      const shown = out((t - 200 - k * 75) / 260);
      if (shown <= 0) return;
      const [x, y] = on(i, q.r), r = H * (0.0055 + 0.0035 * ((i * 7 + k * 3) % 5) / 4) * shown;
      g.globalAlpha = 0.9 * amount;
      g.beginPath(); g.moveTo(x, y - r);
      for (const [dx, dy] of [[r, 0], [0, r], [-r, 0], [0, -r]]) g.quadraticCurveTo(x, y, x + dx, y + dy);
      g.fill();
    }));
    g.restore();
    return { line: web.line, amount };
  };
})();
