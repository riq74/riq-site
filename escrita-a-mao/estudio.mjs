import { compose, materialize, pageStrokes, pageSvg, paperMarkup, parseText, pathData } from './caneta.mjs';

const get = (id) => document.getElementById(id);
const fields = Object.fromEntries(
  ['text', 'writer', 'legibility', 'speed', 'format', 'paper', 'weight', 'size', 'leading', 'align', 'ink']
    .map((id) => [id, get(id)]),
);
const defaults = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
const sheet = get('sheet');
const paperLayer = get('paper-layer');
const inkLayer = get('ink-layer');
const pointer = get('pen-tip');
const message = get('desk-message');
const desk = get('desk');
const notice = get('notice');
const activity = get('activity');
const printPages = get('print-pages');
const printStyle = document.createElement('style');
const exportButtons = ['download-svg', 'download-png', 'print'].map(get);
const storageKey = 'riq-escrita-a-mao-v2';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const number = new Intl.NumberFormat('pt-BR');
const svgNs = 'http://www.w3.org/2000/svg';
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

let worker;
let runId = 0;
let run;
let page = 0;
let layout;
let displayedPage = -1;
let lastPaper = '';
let paths = [];
let saveTimer;
let frame;
let lastTime = 0;
let manualPage = false;
let newLayout = true;

const empty = parseText('');
const randomParts = [
  [
    ['O cheiro do café', 'O silêncio da manhã', 'O primeiro sol do dia', 'O vento na janela'],
    ['me fez escrever mais devagar.', 'merecia uma página inteira.', 'trouxe de volta uma lembrança.', 'coube em duas linhas do caderno.'],
  ],
  [
    ['Se sobrar um pouco de tempo,', 'Antes de apagar a luz,', 'Quando a cidade acalmar,', 'Se o dia pedir uma pausa,'],
    ['escreva uma coisa boa que aconteceu.', 'deixe um bilhete para amanhã.', 'anote o que você quase esqueceu.', 'guarde três palavras para depois.'],
  ],
];

function readSettings() {
  const values = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
  for (const key of ['legibility', 'speed', 'weight', 'size', 'leading']) values[key] = fields[key].valueAsNumber;
  return { ...values, seed: run?.seed ?? 0 };
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem('riq-escrita-a-mao-v1'));
    if (!saved || typeof saved !== 'object') return;
    for (const [key, field] of Object.entries(fields)) {
      if (typeof saved[key] !== 'string') continue;
      if (field instanceof HTMLSelectElement && !Array.from(field.options).some((option) => option.value === saved[key])) continue;
      field.value = key === 'text' ? saved[key].slice(0, field.maxLength) : saved[key];
    }
  } catch {
    // The browser can disable storage.
  }
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(
      Object.entries(fields).map(([key, field]) => [key, field.value]),
    )));
  } catch {
    // The current page remains available.
  }
}

function showNotice(text = '') {
  if (notice.textContent !== text) notice.textContent = text;
  notice.hidden = !text;
}

function status(text) {
  if (activity.textContent !== text) activity.textContent = text;
}

function changed() {
  return run && ['text', 'writer', 'legibility'].some((key) => run.source[key] !== fields[key].value);
}

function finished() {
  return run?.phase === 'done' && !changed() && layout?.pages.some((words) => words.some(({ strokes }) => strokes.length));
}

function syncControls() {
  get('count').textContent = number.format(fields.text.value.length);
  get('clear').disabled = !fields.text.value;
  get('write').disabled = !fields.text.value.trim();
  for (const [key, suffix] of Object.entries({ legibility: '%', speed: '×', weight: '', size: '', leading: '%' })) {
    get(`${key}-value`).value = number.format(fields[key].valueAsNumber) + suffix;
  }
  for (const button of document.querySelectorAll('[data-color]')) {
    button.setAttribute('aria-pressed', String(fields.ink.value === button.dataset.color));
  }
  const active = run && (run.phase === 'writing' || (run.phase === 'done' && run.animating));
  const pause = get('pause');
  pause.hidden = !active;
  pause.textContent = run?.paused ? 'Continuar' : 'Pausar';
  get('reroll').hidden = !run || active || !fields.text.value.trim() || run.phase === 'loading';
  for (const button of exportButtons) button.disabled = !finished();
}

function queueFrame(recompose = false) {
  newLayout ||= recompose;
  frame ??= requestAnimationFrame(draw);
}

function workerMessage({ data }) {
  if (run?.id !== data.job) return;
  if (data.kind === 'error') { fail(); return; }
  if (data.kind === 'ready') {
    run.phase = 'writing';
    message.hidden = true;
    status('Escrevendo…');
  }
  if (data.kind === 'trace') {
    run.results[data.index] = materialize(data.points, run.project.words[data.index], run.seed + data.index, data.done, data.anchors);
    if (data.done && !data.points.length) run.omitted.add(run.project.words[data.index].base);
    if (data.done && data.index > 0 && (data.index + 1) % 10 === 0 && !run.paused) {
      status(`Escrevendo · ${data.index + 1} de ${run.project.words.length} palavras`);
    }
    queueFrame(true);
  }
  if (data.kind === 'done') {
    run.phase = 'done';
    queueFrame(true);
  }
  syncControls();
}

function fail() {
  if (!run) return;
  run.phase = 'error';
  run.animating = false;
  run.paused = false;
  message.hidden = run.results.length > 0;
  message.textContent = 'O modelo não carregou.';
  status('Não consegui concluir a escrita. Use Escrever para tentar novamente.');
  syncControls();
  queueFrame(true);
}

function start() {
  const source = { text: fields.text.value, writer: fields.writer.value, legibility: fields.legibility.value };
  const project = parseText(source.text);
  if (!source.text.trim()) return;
  run = { id: ++runId, seed: randomSeed(), phase: 'loading', project, results: [], omitted: new Set(), source,
    paused: false, animating: true, progress: [] };
  page = 0;
  lastTime = 0;
  manualPage = false;
  message.textContent = 'Preparando a caneta…';
  message.hidden = !project.words.length;
  status(project.words.length ? 'Carregando o modelo de escrita (5,8 MB)…' : '');
  showNotice();
  syncControls();
  queueFrame(true);
  try {
    worker ??= new Worker(new URL('./inferencia.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = workerMessage;
    worker.onerror = () => {
      worker?.terminate();
      worker = undefined;
      fail();
    };
    if (project.words.length) {
      worker.postMessage({
        type: 'write', job: run.id, writer: source.writer,
        words: project.words.map(({ base, letters }) => ({ base, accented: letters.some(({ marks }) => marks.length) })),
        temperature: .14 + (1 - fields.legibility.valueAsNumber / 100) * .58, seed: run.seed,
      });
    } else {
      worker.postMessage({ type: 'cancel' });
      run.phase = 'done';
    }
  } catch {
    fail();
  }
}

function refreshGeometry(settings) {
  layout = compose(run?.project ?? empty, run?.results ?? [], settings);
  if (run?.phase === 'writing' && !manualPage && layout.pages.length > page + 1) {
    const count = layout.pages[page].reduce((sum, { strokes }) =>
      sum + strokes.reduce((p, stroke) => p + stroke.length / 2, 0), 0);
    if (motion.matches || (run.progress[page] ?? 0) >= count) page += 1;
  }
  page = Math.min(page, layout.pages.length - 1);
  const { width, height, label } = layout.format;
  const paper = [settings.paper, width, height, layout.step, layout.first, page].join();
  if (paper !== lastPaper) {
    sheet.setAttribute('viewBox', `0 0 ${width} ${height}`);
    sheet.setAttribute('width', width);
    sheet.setAttribute('height', height);
    paperLayer.innerHTML = paperMarkup(layout, settings.paper, `live-${page}`);
    lastPaper = paper;
  }
  if (displayedPage !== page) {
    inkLayer.replaceChildren();
    paths = [];
    displayedPage = page;
  }
  inkLayer.setAttribute('stroke', settings.ink);
  inkLayer.setAttribute('stroke-width', settings.weight);
  pointer.setAttribute('fill', settings.ink);
  desk.dataset.paper = settings.paper;
  desk.dataset.format = settings.format;
  get('sheet-format').textContent = label;

  const strokes = pageStrokes(layout, page);
  while (paths.length > strokes.length) paths.pop().node.remove();
  for (const [index, points] of strokes.entries()) {
    if (!paths[index]) {
      const node = document.createElementNS(svgNs, 'path');
      inkLayer.append(node);
      paths[index] = { node };
    }
    Object.assign(paths[index], { points, drawn: -1 });
  }
  const labelText = `Página ${page + 1} de ${layout.pages.length}`;
  if (get('page-status').textContent !== labelText) get('page-status').textContent = labelText;
  sheet.setAttribute('aria-label', `Prévia manuscrita. ${labelText}`);
  get('pagination').hidden = layout.pages.length <= 1;
  get('previous').disabled = page === 0;
  get('next').disabled = page + 1 === layout.pages.length;
}

function draw(now) {
  frame = undefined;
  const settings = readSettings();
  if (newLayout) { refreshGeometry(settings); newLayout = false; }
  const total = paths.reduce((sum, { points }) => sum + points.length / 2, 0);
  const elapsed = Math.min(lastTime && now - lastTime || 16, 40);
  lastTime = now;
  let progress = run?.progress[page] ?? 0;
  if (motion.matches || (run && !run.animating)) progress = total;
  else if (!run?.paused) progress = Math.min(total, progress + elapsed * settings.speed * Math.max(.24, (total - progress) / 2500));
  if (run) run.progress[page] = progress;
  let left = Math.floor(progress);
  let tip;
  for (const path of paths) {
    const count = Math.min(left, path.points.length / 2);
    if (count !== path.drawn) {
      path.node.setAttribute('d', pathData(path.points, count));
      path.drawn = count;
    }
    if (count) tip = [path.points[count * 2 - 2], path.points[count * 2 - 1]];
    left -= count;
  }
  const inMotion = progress < total || run?.phase === 'writing';
  pointer.toggleAttribute('hidden', !tip || !inMotion || motion.matches || run?.paused);
  if (tip) {
    pointer.setAttribute('cx', tip[0]);
    pointer.setAttribute('cy', tip[1]);
  }
  if (run?.phase === 'done' && progress >= total) {
    if (!manualPage && page + 1 < layout.pages.length) {
      page += 1;
      queueFrame(true);
      return;
    }
    run.animating = false;
    syncControls();
    status(changed() ? 'Texto ou estilo alterado. Use Escrever para atualizar.' : 'Escrita concluída.');
    const symbols = [...run.project.missing];
    const omitted = [...run.omitted];
    const warning = [
      symbols.length && `Caracteres sem suporte: ${symbols.slice(0, 8).join(' ')}${symbols.length > 8 ? '…' : ''}.`,
      omitted.length && `O modelo pulou ${omitted.slice(0, 5).join(', ')}.`,
    ].filter(Boolean).join(' ');
    showNotice(warning);
  }
  if (progress < total && !run?.paused) queueFrame();
}

function clear() {
  if (!run) return;
  worker?.postMessage({ type: 'cancel' });
  run = null;
  page = 0;
  message.textContent = 'Escreva ou sorteie uma frase para começar.';
  message.hidden = false;
  showNotice();
  status('');
  queueFrame(true);
}

function draftChanged(key) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 140);
  syncControls();
  if (['text', 'writer', 'legibility'].includes(key)) {
    if (!fields.text.value.trim()) clear();
    else if (run?.phase === 'done' && changed()) status('Texto ou estilo alterado. Use Escrever para atualizar.');
    else if (run?.phase === 'done' && !run.animating) status('Escrita concluída.');
    return;
  }
  queueFrame(true);
}

get('write').addEventListener('click', start);
get('reroll').addEventListener('click', start);
get('pause').addEventListener('click', () => {
  if (!run) return;
  run.paused = !run.paused;
  worker?.postMessage({ type: 'pause', paused: run.paused });
  status(run.paused ? 'Escrita pausada.' : 'Escrevendo…');
  lastTime = 0;
  syncControls();
  queueFrame();
});

get('clear').addEventListener('click', () => {
  fields.text.value = '';
  fields.text.focus();
  draftChanged('text');
});

get('generate').addEventListener('click', () => {
  const choose = (options) => options[randomSeed() % options.length];
  const [subjects, predicates] = choose(randomParts);
  const phrase = `${choose(subjects)} ${choose(predicates)}`;
  const text = fields.text.value.trimEnd();
  const combined = !text || text === defaults.text ? phrase : `${text}\n\n${phrase}`;
  if (combined.length > fields.text.maxLength) { showNotice('Remova um trecho para inserir outra frase.'); return; }
  fields.text.value = combined;
  draftChanged('text');
  start();
});

fields.text.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    start();
  }
});

get('reset').addEventListener('click', () => {
  for (const [key, field] of Object.entries(fields)) if (key !== 'text') field.value = defaults[key];
  draftChanged('paper');
  if (fields.text.value.trim() && changed()) start();
});

for (const button of document.querySelectorAll('[data-color]')) {
  button.addEventListener('click', () => { fields.ink.value = button.dataset.color; draftChanged('ink'); });
}
for (const [key, field] of Object.entries(fields)) field.addEventListener('input', () => draftChanged(key));

function goTo(next) {
  if (!layout?.pages[next]) return;
  manualPage = true;
  if (run?.phase === 'done') run.progress[next] = Infinity;
  page = next;
  queueFrame(true);
}
get('previous').addEventListener('click', () => goTo(page - 1));
get('next').addEventListener('click', () => goTo(page + 1));

const blob = (svg) => new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });

function download(file, extension, index) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `escrita-a-mao-${String(index + 1).padStart(2, '0')}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

function forExport() {
  if (!finished()) return null;
  const settings = readSettings();
  const current = compose(run.project, run.results, settings);
  return { settings, current, index: Math.min(current.pages.length - 1, page) };
}

get('download-svg').addEventListener('click', () => {
  const job = forExport();
  if (job) download(blob(pageSvg(job.current, job.index, job.settings)), 'svg', job.index);
});

get('download-png').addEventListener('click', async () => {
  const job = forExport();
  if (!job) return;
  const url = URL.createObjectURL(blob(pageSvg(job.current, job.index, job.settings)));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = job.current.format.width * 2;
    canvas.height = job.current.format.height * 2;
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!result) throw new Error('PNG');
    download(result, 'png', job.index);
  } catch {
    showNotice('O PNG não pôde ser gerado. Tente exportar em SVG.');
  } finally {
    URL.revokeObjectURL(url);
  }
});

function preparePrint() {
  const job = forExport();
  if (!job || printPages.childElementCount) return;
  const { current, settings } = job;
  const { width, height } = current.format;
  const printWidth = settings.format === 'note' ? 180 : 210;
  const dimensions = settings.format === 'a4' ? 'A4 portrait' : `${printWidth}mm ${(printWidth * height / width).toFixed(2)}mm`;
  printStyle.textContent = `@page { size: ${dimensions}; margin: 0; }`;
  printPages.innerHTML = current.pages.map((_, index) => pageSvg(current, index, settings)).join('');
}

document.head.append(printStyle);
addEventListener('beforeprint', preparePrint);
addEventListener('afterprint', () => {
  printPages.replaceChildren();
  printStyle.textContent = '';
});
get('print').addEventListener('click', () => {
  if (finished()) { preparePrint(); window.print(); }
});
addEventListener('pagehide', () => { if (saveTimer) persist(); });
motion.addEventListener('change', () => queueFrame());
restore();
syncControls();
if (fields.text.value.trim()) start();
else {
  message.textContent = 'Escreva ou sorteie uma frase para começar.';
  queueFrame(true);
}
