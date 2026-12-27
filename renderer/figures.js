// 가끔 별자리 기믹: 무작위 자리 대신, 다음 단어들의 별이 북두칠성·오리온·카시오페이아 자리에 차례로 생긴다.
// 선은 평소처럼 단어를 따라 이어지고, 다 모이면 남은 선을 마저 긋고 둘레가 은은하게 빛난다.
// app.js 의 g, accent, chain, trans, SCENE_KINDS, burst, dropAt 을 쓴다.
window.figures = (() => {
  const sized = (pts, s, dx, dy) => pts.map(([x, y]) => [dx + x * s, dy + y * s]);
  // 좌표: 화면 높이 단위, 모양 중심 기준. order: 별이 생기는 순서, jump: 앞 별과 잇지 않는 순번, extra: 다 모인 뒤 긋는 선
  const SHAPES = [
    { pts: sized([[-1, -0.42], [-0.62, -0.3], [-0.34, -0.1], [-0.02, 0.08], [0.06, 0.45], [0.66, 0.52], [0.82, 0.08]], 0.29, 0.02, -0.04), order: [0, 1, 2, 3, 4, 5, 6], jump: [], extra: [[6, 3]] }, // 북두칠성
    { pts: sized([[-0.55, -0.9], [0.5, -0.78], [0.02, -1.15], [-0.34, 0.13], [0, 0], [0.34, -0.13], [-0.48, 0.95], [0.6, 0.82]], 0.29, 0, 0.02), order: [6, 3, 0, 2, 1, 5, 4, 7], jump: [7], extra: [[4, 3], [5, 7]] }, // 오리온
    { pts: sized([[-1, -0.25], [-0.5, 0.35], [0, -0.1], [0.45, 0.42], [1, -0.35]], 0.29, 0, -0.04), order: [0, 1, 2, 3, 4], jump: [], extra: [] }, // 카시오페이아
  ];
  const HOLD = 4200;
  const rand = (v) => (Math.random() * 2 - 1) * v;
  const ramp = (v) => { const c = Math.min(1, Math.max(0, v)); return c * c * c * (c * (c * 6 - 15) + 10); };
  let fig = null, nextAt = 0, lastShape = -1, styles = [];

  const rest = (now) => { fig = null; nextAt = now + 28000 + Math.random() * 25000; };
  const scene = (now) => trans && SCENE_KINDS.includes(trans.kind) && now - trans.start < trans.dur;

  function start(style, shape) {
    if (!styles.length) styles = [0, 1, 2].sort(() => Math.random() - 0.5);
    if (shape === undefined) do { shape = Math.floor(Math.random() * SHAPES.length); } while (shape === lastShape);
    lastShape = shape;
    const S = SHAPES[shape];
    // 지금 별이 적은 쪽에 만든다
    const lean = chain.slice(-5).reduce((a, n) => a + Math.sign(n.tx), 0);
    const side = lean > 0 ? -1 : lean < 0 ? 1 : Math.random() < 0.5 ? -1 : 1;
    const tilt = rand(0.08), cos = Math.cos(tilt), sin = Math.sin(tilt);
    // 자로 잰 모양이 되지 않게 나올 때마다 조금씩 어긋나게
    const verts = S.pts.map(([x, y]) => [x * cos - y * sin + rand(0.018), x * sin + y * cos + rand(0.016)]);
    fig = { shape: S, style: style ?? styles.shift(), side, verts, nodes: [], done: 0 };
    trans = null; // 만드는 동안에는 큰 전환 없이
  }

  return {
    active: () => !!fig,
    count: () => (fig ? fig.nodes.length : 0),
    cancel: (now) => { if (fig) rest(now); },
    // 단어 별이 새로 생길 때 부른다. 기믹 중이면 그 별이 설 자리를 돌려준다
    spot(now, stageW, stageH) {
      if (!nextAt) nextAt = now + 12000 + Math.random() * 10000;
      if (!fig && now >= nextAt && !scene(now) && now - dropAt > 4000) start();
      if (!fig || fig.nodes.length >= fig.shape.order.length) return null;
      const k = fig.nodes.length, v = fig.shape.order[k];
      const tx = fig.side * 0.54 * Math.min(1, stageW / stageH / 1.78) + fig.verts[v][0], ty = fig.verts[v][1];
      return { x: tx, y: ty, tx, ty, fig: true, head: k === 0 || fig.shape.jump.includes(k) };
    },
    add(node) { if (fig && node.fig) fig.nodes.push(node); },
    // 빛과 마무리 선을 그린다. pts 는 chain 과 같은 순서의 화면 좌표
    draw(now, pts, H) {
      if (!fig) return;
      const at = fig.nodes.map((n) => pts[chain.indexOf(n)]);
      // 되감기·곡 바뀜·속사포·곡 전용 장면·드랍이 오면 그만둔다
      if (at.some((p) => !p) || fig.nodes.some((n) => n.line === -2) || burst || scene(now) || now - dropAt < 4000) return rest(now);
      if (fig.nodes.length < fig.shape.order.length) return;
      if (!fig.done) fig.done = now + 500; // 마지막 별이 자리 잡을 틈
      const t = now - fig.done;
      if (t < 0) return;
      if (t > HOLD) return rest(now);
      const where = (v) => at[fig.shape.order.indexOf(v)];
      const segs = [];
      for (let k = 1; k < at.length; k++) if (!fig.shape.jump.includes(k)) segs.push([at[k - 1], at[k]]);
      const own = segs.length;
      for (const [a, b] of fig.shape.extra) segs.push([where(a), where(b)]);
      const lerp = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
      const stroke = (p, q) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
      // 여러 굵기를 옅게 겹쳐 번지는 빛
      const halo = (p, q, amount) => {
        if (amount <= 0.004) return;
        for (const [w, a] of [[0.04, 0.035], [0.024, 0.06], [0.012, 0.11], [0.005, 0.22]]) {
          g.lineWidth = H * w; g.strokeStyle = `rgba(${accent.map((v) => Math.round(150 + v * 0.41))}, ${a * amount})`; stroke(p, q);
        }
      };
      const fade = 1 - ramp((t - HOLD + 900) / 900);
      const lit = ramp(t / 900) * fade;
      const grow = ramp(t / 500);
      const shown = segs.map(([p, q], i) => [p, i < own ? q : lerp(p, q, grow)]);
      g.save();
      g.lineCap = 'round';
      if (fig.style === 0) shown.forEach(([p, q]) => halo(p, q, lit * (0.75 + 0.25 * Math.sin(t / 520)))); // 은은한 숨
      else if (fig.style === 1) { // 빛 한 바퀴
        const len = shown.map(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1])), total = len.reduce((a, b) => a + b, 0);
        const head = ramp((t - 200) / 2800) * total * 1.35, tail = total * 0.35;
        let done = 0;
        shown.forEach(([p, q], i) => {
          halo(p, q, lit * 0.25);
          for (let k = 0; k < 10; k++) {
            const a = Math.max(0, (head - (tail * (k + 1)) / 10 - done) / len[i]), b = Math.min(1, (head - (tail * k) / 10 - done) / len[i]);
            if (b > a) halo(lerp(p, q, a), lerp(p, q, b), lit * (1 - k / 10) * 0.8);
          }
          done += len[i];
        });
      } else shown.forEach(([p, q], i) => halo(p, q, ramp((t - i * (1800 / shown.length)) / 500) * fade * 0.85)); // 차례로 켜기
      // 단어를 따라 생긴 선에 없는 나머지 선
      g.lineCap = 'butt'; g.lineWidth = Math.max(1, H * 0.0018); g.strokeStyle = '#f2f0ec'; g.globalAlpha = 0.55 * fade;
      shown.slice(own).forEach(([p, q]) => stroke(p, q));
      g.restore();
    },
    force(style, shape) { fig = null; nextAt = 1e15; start(style, shape); }, // 확인용
  };
})();
