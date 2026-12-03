import { accelerate, mulberry, npz, Pen } from './vendor/pengpt.mjs';

let loading;
let revision = 0;
let paused = false;
let wake;
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

export function loadPen(bytes) {
  return npz(bytes).then(async (data) => {
    const pen = new Pen(data);
    return accelerate(pen).catch(() => pen);
  });
}

export function* predict(pen, text, writer, temperature, rng, readLetter = null) {
  for (const token of pen.raw(text, writer, [], temperature, 12, rng, null, null, null, null, readLetter)) {
    if (token === pen.END || token === pen.WORD) break;
    if (token < pen.PAD) yield token;
  }
}

async function model() {
  loading ??= fetch(new URL('./vendor/hand.npz', import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error('Modelo indisponível.');
      return response.arrayBuffer();
    })
    .then(loadPen)
    .catch((error) => {
      loading = undefined;
      throw error;
    });
  return loading;
}

function report(job, kind, detail = {}, transfer = []) {
  postMessage({ job, kind, ...detail }, transfer);
}

async function write({ job, words, writer, temperature, seed }) {
  const run = ++revision;
  paused = false;
  wake?.();
  try {
    report(job, 'loading');
    const pen = await model();
    if (run !== revision) return;
    report(job, 'ready');
    const rng = mulberry(seed);
    for (const [index, { base, accented }] of words.entries()) {
      const tokens = [];
      const anchors = accented ? Array.from(base, () => []) : [];
      let candidate;
      let down = false;
      const readLetter = accented ? (weights, total, x, y) => {
        let best = 0;
        for (let letter = 1; letter < weights.length - 1; letter += 1) {
          if (weights[letter] > weights[best]) best = letter;
        }
        candidate = best && weights[best] / total > .29 ? { index: best - 1, x, y } : null;
      } : null;
      let changed = performance.now();
      for (const token of predict(pen, base, writer, temperature, rng, readLetter)) {
        tokens.push(token);
        if (token === 8) down = true;
        if (token === 9) down = false;
        if (down && candidate) {
          const trail = pen.paths[token];
          for (const [dx, dy] of trail) {
            anchors[candidate.index].push([(candidate.x + dx) * pen.grid, (candidate.y + dy) * pen.grid]);
          }
        }
        if (performance.now() - changed < 32) continue;
        const points = pen.decode(tokens);
        if (points.length) report(job, 'trace', { index, points, done: false }, [points.buffer]);
        await breathe();
        while (paused && run === revision) await new Promise((resume) => { wake = resume; });
        if (run !== revision) return;
        changed = performance.now();
      }
      let points = pen.decode(tokens);
      if (points.length === 0) points = pen.decode([...predict(pen, base, writer, 0, rng)]);
      report(job, 'trace', { index, points, anchors, done: true }, [points.buffer]);
      await breathe();
      while (paused && run === revision) await new Promise((resume) => { wake = resume; });
      if (run !== revision) return;
    }
    report(job, 'done');
  } catch {
    if (run === revision) report(job, 'error');
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    if (data.type === 'write') void write(data);
    if (data.type === 'cancel') { revision += 1; paused = false; wake?.(); }
    if (data.type === 'pause') { paused = data.paused; if (!paused) wake?.(); }
  };
}
