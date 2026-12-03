import { compose, materialize, pageStrokes, parseText, pathData } from '../escrita-a-mao/caneta.mjs';

const panel = document.querySelector('#demo-escrita');
const text = panel.querySelector('#escrita-texto');
const writer = panel.querySelector('#escrita-estilo');
const paper = panel.querySelector('[data-writing-paper]');
const status = panel.querySelector('[data-writing-status]');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const svgNS = 'http://www.w3.org/2000/svg';
const speed = 3;
const legibility = 70;
const temperature = .14 + (1 - legibility / 100) * .58;
const settings = { format: 'note', size: 56, leading: 145, align: 'left' };

let worker;
let timer;
let job = 0;
let pending;
let animation;
let dirty = true;

function stop() {
  clearTimeout(timer);
  if (pending) worker?.postMessage({ type: 'cancel' });
  pending = undefined;
  if (animation) cancelAnimationFrame(animation.frame);
  animation = undefined;
}

function warn(message) {
  status.textContent = message;
}

function begin() {
  if (panel.hidden) return;
  dirty = false;
  paper.replaceChildren();
  if (!text.value.trim()) {
    warn('Digite para ver a escrita.');
    return;
  }

  const project = parseText(text.value);
  const current = { id: ++job, seed: crypto.getRandomValues(new Uint32Array(1))[0], project, results: [], omitted: new Set() };
  if (!project.words.length) {
    finish(current);
    return;
  }

  pending = current;
  warn('Preparando a escrita…');
  try {
    if (!worker) {
      worker = new Worker(new URL('../escrita-a-mao/inferencia.mjs', import.meta.url), { type: 'module' });
      worker.addEventListener('message', receive);
      worker.addEventListener('error', () => {
        worker?.terminate();
        worker = undefined;
        if (pending) fail();
      });
    }
    worker.postMessage({
      type: 'write',
      job: current.id,
      writer: writer.value,
      temperature,
      seed: current.seed,
      words: project.words.map(({ base, letters }) => ({
        base, accented: letters.some(letter => letter.marks.length),
      })),
    });
  } catch {
    fail();
  }
}

function fail() {
  pending = undefined;
  warn('Não foi possível preparar a escrita. Altere o texto para tentar novamente.');
}

function receive({ data }) {
  const current = pending;
  if (!current || current.id !== data.job) return;
  if (data.kind === 'error') fail();
  if (data.kind === 'trace' && data.done) {
    const word = current.project.words[data.index];
    current.results[data.index] = materialize(data.points, word, current.seed + data.index, true, data.anchors);
    if (!data.points.length) current.omitted.add(word.base);
  }
  if (data.kind === 'done') {
    pending = undefined;
    finish(current);
  }
}

function finish({ project, results, omitted, seed }) {
  const layout = compose(project, results, { ...settings, seed });
  const paths = [];
  for (const [index, words] of layout.pages.entries()) {
    const strokes = pageStrokes(layout, index);
    if (!strokes.length) continue;
    const svg = document.createElementNS(svgNS, 'svg');
    const height = Math.max(210, Math.ceil(Math.max(...words.map(word => word.y)) + 54));
    svg.setAttribute('viewBox', '0 0 ' + layout.format.width + ' ' + height);
    svg.setAttribute('aria-hidden', 'true');
    for (const points of strokes) {
      const node = document.createElementNS(svgNS, 'path');
      svg.append(node);
      paths.push({ points, node, shown: 0 });
    }
    paper.append(svg);
  }

  const unsupported = [...project.missing].slice(0, 8).join(' ');
  const notes = [
    unsupported && 'Caracteres sem suporte: ' + unsupported + '.',
    omitted.size && 'A caneta pulou parte do texto.',
  ].filter(Boolean).join(' ');
  warn(notes || (paths.length ? 'Escrevendo…' : 'Digite letras ou números para ver a escrita.'));
  if (!paths.length) return;
  animation = { paths, total: paths.reduce((sum, path) => sum + path.points.length / 2, 0),
    progress: 0, previous: 0, notes, frame: requestAnimationFrame(draw) };
}

function draw(now) {
  const run = animation;
  const elapsed = Math.min(run.previous ? now - run.previous : 16, 40);
  run.previous = now;
  run.progress = motion.matches ? run.total :
    Math.min(run.total, run.progress + elapsed * speed * Math.max(.24, (run.total - run.progress) / 2500));

  let remaining = Math.floor(run.progress);
  for (const path of run.paths) {
    const length = Math.min(remaining, path.points.length / 2);
    if (path.shown !== length) {
      path.node.setAttribute('d', pathData(path.points, length));
      path.shown = length;
    }
    remaining -= length;
  }

  if (run.progress < run.total) run.frame = requestAnimationFrame(draw);
  else {
    animation = undefined;
    warn(run.notes || 'Escrita concluída.');
  }
}

function update(delay) {
  stop();
  dirty = true;
  if (panel.hidden) return;
  if (delay && text.value.trim()) {
    warn('Preparando a escrita…');
    timer = setTimeout(begin, delay);
  } else begin();
}

text.addEventListener('input', event => { if (!event.isComposing) update(240); });
text.addEventListener('compositionend', () => update(240));
writer.addEventListener('change', () => update(0));

new MutationObserver(() => {
  if (panel.hidden) {
    if (pending || animation) dirty = true;
    stop();
  } else if (dirty) begin();
}).observe(panel, { attributes: true, attributeFilter: ['hidden'] });

if (!panel.hidden) begin();

