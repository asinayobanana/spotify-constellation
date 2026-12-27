// LRC 문자열 → [{ start, end, words: [{ text, t }] }]
// 대부분의 가사는 줄 시작 시간만 있어서, 단어 시간은 글자 수로 나눠 추정한다.
(function (root) {
  const stamp = (m, s) => Number(m) * 60 + Number(s);

  // 괄호 친 추임새도 한 단어씩 나오되, 괄호는 떼고 다른 글꼴로 보여주게 표시만 한다
  function asides(words) {
    let inside = false;
    return words.map((w) => {
      if (/^[(（]/.test(w.text)) inside = true;
      const aside = inside;
      if (/[)）][,.!?]*$/.test(w.text)) inside = false;
      return aside ? { text: w.text.replace(/[()（）]/g, ''), t: w.t, aside: true } : w;
    }).filter((w) => w.text);
  }

  function parseLrc(lrc) {
    const rows = [];
    for (const raw of String(lrc || '').split(/\r?\n/)) {
      const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      if (!tags.length) continue;
      const text = raw.replace(/\[[^\]]*\]/g, '').trim();
      for (const t of tags) rows.push({ start: stamp(t[1], t[2]), text });
    }
    rows.sort((a, b) => a.start - b.start);

    const lines = [];
    rows.forEach((row, i) => {
      if (!row.text) return;
      const next = rows[i + 1] ? rows[i + 1].start : row.start + 5;
      const tagged = [...row.text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)/g)];
      let words;
      if (tagged.length) {
        words = tagged.filter((w) => w[3].trim()).map((w) => ({ text: w[3].trim(), t: stamp(w[1], w[2]) }));
      } else {
        const parts = row.text.split(/\s+/);
        const weight = parts.map((p) => {
          const hangul = (p.match(/[가-힣぀-ヿ一-鿿]/g) || []).length;
          return 1 + hangul * 0.9 + (p.length - hangul) * 0.3;
        });
        const total = weight.reduce((a, b) => a + b, 0);
        // 간주가 긴 줄에서 단어가 늘어지지 않게 부르는 시간에 상한을 둔다.
        const sing = Math.min((next - row.start) * 0.9, total * 0.22);
        let used = 0;
        words = parts.map((text, k) => {
          const t = row.start + (sing * used) / total;
          used += weight[k];
          return { text, t };
        });
      }
      if (words.length) lines.push({ start: row.start, end: next, words: asides(words) });
    });
    return lines;
  }

  root.parseLrc = parseLrc;
  if (typeof module !== 'undefined') module.exports = { parseLrc };
})(typeof window !== 'undefined' ? window : globalThis);
