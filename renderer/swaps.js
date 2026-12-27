// 처음 틀 때 듣기만 하면서 "비트가 통째로 바뀌는 곳"을 곡마다 적어 둔다. 다음에 틀 때 거기서 낙하.
// 소리는 저장하지 않는다: 0.5초마다 12개 음역의 세기만 메모리에 두고, 남기는 것은 시간(초)뿐.
const swaps = (() => {
  const EDGES = [1, 2, 3, 4, 6, 9, 13, 20, 30, 46, 70, 105, 160]; // FFT 칸 (한 칸 약 47Hz)
  const W = 16; // 앞뒤 8초끼리 비교
  let id = null, slots = [], fresh = 0;

  const mean = (from) => {
    const sum = new Array(12).fill(0);
    let n = 0;
    for (let i = from; i < from + W; i++) {
      if (!slots[i]) continue;
      n++;
      slots[i].v.forEach((v, b) => { sum[b] += v / slots[i].n; });
    }
    return n < W * 0.8 ? null : sum.map((v) => v / n);
  };
  function find() {
    const nov = [];
    for (let i = W; i + W <= slots.length; i++) {
      const a = mean(i - W), b = mean(i);
      const loud = (m) => m.reduce((s, v) => s + v, 0) / 12 > 0.1; // 무음·끝부분은 제외
      nov[i] = a && b && loud(a) && loud(b) ? Math.hypot(...a.map((v, k) => v - b[k])) : 0;
    }
    const sorted = nov.filter((v) => v > 0).sort((x, y) => x - y);
    if (sorted.length < 40) return [];
    const med = sorted[sorted.length >> 1];
    const found = [];
    nov.forEach((v, i) => {
      if (i < 30 || v < 0.25 || v < med * 2.2) return; // 확실히 다른 비트만
      if (v === Math.max(...nov.slice(Math.max(0, i - W), i + W + 1).map((x) => x || 0))) found.push({ t: i / 2, s: +v.toFixed(3) });
    });
    return found;
  }
  const load = (key) => JSON.parse(localStorage.getItem('swaps:' + key) || '[]');
  function save() {
    if (!id) return;
    const all = [];
    for (const p of [...find(), ...load(id)].sort((x, y) => y.s - x.s)) if (all.length < 2 && !all.some((q) => Math.abs(q.t - p.t) < 8)) all.push(p);
    if (all.length) localStorage.setItem('swaps:' + id, JSON.stringify(all.sort((x, y) => x.t - y.t)));
  }
  let ready = [];
  return {
    // 곡이 바뀌면 지난 곡을 저장하고, 이번 곡에 적어 둔 지점을 꺼낸다
    open(next) {
      if (next === id) return;
      save();
      id = next; slots = []; fresh = 0;
      ready = id ? load(id).map((p) => p.t) : [];
    },
    hear(at, freq) {
      if (!id || at < 0 || at > 900) return;
      const i = Math.floor(at * 2), slot = slots[i] || (slots[i] = { v: new Array(12).fill(0), n: 0 });
      for (let b = 0; b < 12; b++) {
        let s = 0;
        for (let k = EDGES[b]; k < EDGES[b + 1]; k++) s += freq[k];
        slot.v[b] += s / (EDGES[b + 1] - EDGES[b]) / 255;
      }
      slot.n++;
      if (++fresh > 2000) { fresh = 0; save(); } // 중간에 넘겨도 남도록
    },
    ready: () => ready, // 이번에 틀 때 쓸 지점 (지난번에 들은 것)
    save,
    stored: () => (id ? load(id).map((p) => p.t) : []),
  };
})();
