export const formats = {
  a4: { width: 794, height: 1123, margin: 63, label: 'A4' },
  note: { width: 900, height: 540, margin: 60, label: 'Bilhete' },
  square: { width: 900, height: 900, margin: 72, label: 'Quadrado' },
  story: { width: 900, height: 1600, margin: 88, label: 'Story' },
};

const accentShapes = {
  '\u0301': [[-.04,.01, .005,-.035, .06,-.091]],
  '\u0300': [[-.06,-.091, -.008,-.031, .037,.01]],
  '\u0302': [[-.087,.012, -.008,-.082, .08,.008]],
  '\u0303': [[-.10,.005, -.065,-.046, -.025,-.049, .021,-.013, .065,-.012, .10,-.053]],
  '\u0308': [[-.061,-.032, -.056,-.039], [.060,-.029, .065,-.037]],
  '\u0327': [[.012,0, -.024,.045, .038,.06, .051,.102, .012,.137, -.054,.132]],
};

const punctuation = {
  '.': [[0,-.012,.007,-.008]], ',': [[.016,-.026,.012,.012,-.012,.042]],
  ':': [[0,-.14,.008,-.138],[0,-.016,.009,-.009]],
  ';': [[0,-.14,.008,-.138],[.02,-.024,.012,.014,-.01,.046]],
  '!': [[.018,-.30,.007,-.085],[0,-.014,.008,-.009]],
  '?': [[0,-.24,.024,-.29,.084,-.311,.14,-.287,.146,-.239,.109,-.19,.063,-.146,.056,-.085],[.056,-.017,.064,-.012]],
  '-': [[0,-.11,.113,-.11]], '–': [[0,-.11,.219,-.11]], '—': [[0,-.10,.35,-.105]],
  '…': [[0,-.012,.007,-.01],[.077,-.013,.083,-.01],[.158,-.012,.165,-.01]],
  '(': [[.08,-.34,.029,-.27,.006,-.173,.023,-.066,.078,.017]],
  ')': [[0,-.34,.051,-.268,.073,-.172,.056,-.068,.008,.017]],
  '/': [[0,.035,.155,-.32]], "'": [[.025,-.30,.022,-.247,.001,-.213]],
  '’': [[.025,-.30,.022,-.246,0,-.213]], '‘': [[.025,-.296,.007,-.258,0,-.226]],
  '"': [[.016,-.32,0,-.24],[.074,-.32,.058,-.24]],
  '“': [[.027,-.32,.006,-.287,0,-.246],[.09,-.32,.069,-.287,.063,-.246]],
  '”': [[.02,-.32,.017,-.278,0,-.245],[.083,-.32,.08,-.278,.063,-.245]],
  '&': [[.22,-.006,.12,-.109,.029,-.197,.055,-.27,.123,-.287,.146,-.223,.094,-.165,.011,-.108,.008,-.05,.053,-.007,.124,-.046,.195,-.136]],
  '+': [[0,-.134,.18,-.134],[.09,-.224,.09,-.044]],
  '=': [[0,-.175,.171,-.175],[0,-.09,.171,-.09]],
  '$': [[.155,-.243,.072,-.278,.015,-.254,.004,-.216,.041,-.17,.106,-.139,.146,-.111,.15,-.065,.105,-.028,.025,-.045],[.091,-.318,.062,.001]],
  '%': [[.008,-.013,.176,-.296],[.015,-.222,0,-.261,.031,-.294,.067,-.271,.065,-.233,.015,-.222],[.127,-.015,.116,-.054,.148,-.089,.181,-.06,.18,-.025,.127,-.015]],
  'º': [[.015,-.231,0,-.269,.027,-.303,.068,-.298,.078,-.267,.05,-.229,.015,-.231]],
  'ª': [[.059,-.286,.033,-.305,.005,-.275,.009,-.239,.036,-.244,.061,-.28,.055,-.236,.078,-.238]],
};

export function parseText(text) {
  const words = [];
  const items = [];
  const missing = new Set();
  const input = text.normalize('NFC').replace(/\r\n?/g, '\n').trimEnd();
  for (const token of input.match(/[\p{Letter}\p{Number}\p{Mark}]+|[^\S\n]+|[^]/gu) ?? []) {
    if (token === '\n') { items.push({ newline: true }); continue; }
    if (/^\s/u.test(token)) { items.push({ gap: Math.min(8, token.replace(/\t/g, '    ').length) }); continue; }
    if (Object.hasOwn(punctuation, token)) { items.push({ mark: token }); continue; }
    let word = [];
    const add = () => {
      if (!word.length) return;
      const index = words.length;
      words.push({ base: word.map(({ base }) => base).join(''), letters: word });
      items.push({ index });
      word = [];
    };
    for (const character of token) {
      if (Object.hasOwn(punctuation, character)) {
        add();
        items.push({ mark: character });
        continue;
      }
      const [base, ...marks] = character.normalize('NFD');
      if (!/^[A-Za-z0-9]$/.test(base) || marks.some((mark) => !accentShapes[mark])) {
        add();
        missing.add(character);
        items.push({ gap: 1 });
        continue;
      }
      word.push({ base, marks });
      if (word.length === 22) add();
    }
    add();
  }
  return { items, words, missing };
}

export function penStrokes(points) {
  const strokes = [];
  let current = [];
  for (let index = 0; index < points.length; index += 3) {
    if (!points[index + 2]) {
      if (current.length) strokes.push(current);
      current = [];
    } else {
      current.push(points[index], points[index + 1]);
    }
  }
  if (current.length) strokes.push(current);
  return strokes;
}

function measure(strokes) {
  let min = Infinity;
  let max = -Infinity;
  for (const points of strokes) {
    for (let i = 0; i < points.length; i += 2) {
      min = Math.min(min, points[i]);
      max = Math.max(max, points[i]);
    }
  }
  return Number.isFinite(min) ? { min, width: max - min } : { min: 0, width: 0 };
}

function letterWidth(letter) {
  if (/[ijlI1]/.test(letter)) return .55;
  if (/[mwMW]/.test(letter)) return 1.49;
  if (/[frst]/.test(letter)) return .78;
  return /[A-Z]/.test(letter) ? 1.2 : 1;
}

function markStrokes(strokes, word, metrics, seed, anchors = []) {
  if (!strokes.length || !word.letters.some(({ marks }) => marks.length)) return [];
  const widths = word.letters.map(({ base }) => letterWidth(base));
  const total = widths.reduce((a, b) => a + b, 0);
  const unit = metrics.width / total;
  let offset = 0;
  return word.letters.flatMap(({ base, marks }, index) => {
    const width = widths[index] * unit;
    const expected = metrics.min + offset + width * .55;
    offset += width;
    if (!marks.length) return [];
    const radius = Math.max(.06, width * .68);
    const aligned = (anchors[index] ?? []).filter(([x]) => Math.abs(x - expected) <= radius);
    const sortedX = aligned.map(([x]) => x).sort((a, b) => a - b);
    const x = sortedX.length >= 4 ? sortedX[sortedX.length >> 1] * .8 + expected * .2 : expected;
    const nearby = aligned.length >= 4 ? aligned.map(([, y]) => y) : [];
    if (!nearby.length) {
      for (const stroke of strokes) {
        for (let point = 0; point < stroke.length; point += 2) {
          if (Math.abs(stroke[point] - x) < Math.max(.023, width * .32)) nearby.push(stroke[point + 1]);
        }
      }
    }
    nearby.sort((a, b) => a - b);
    const low = nearby.at(Math.floor(nearby.length * .77)) ?? 0;
    let top = nearby.at(Math.floor(nearby.length * .12)) ?? -.18;
    if (base === 'i' && marks.some((mark) => mark !== '\u0327')) {
      for (let i = strokes.length - 1; i >= 0; i -= 1) {
        const points = strokes[i];
        const dx = points.filter((_, n) => n % 2 === 0);
        const dy = points.filter((_, n) => n % 2 === 1);
        if (Math.max(...dx) - Math.min(...dx) < .055 && Math.max(...dy) - Math.min(...dy) < .048
            && Math.abs(dx[0] - x) < Math.max(.035, width * .52) && Math.max(...dy) < -.08) {
          top = Math.max(top, Math.min(...dy) + .058);
          strokes.splice(i, 1);
        }
      }
    }
    return marks.flatMap((accent) => {
      const below = accent.codePointAt(0) === 0x327;
      const y = below ? Math.max(-.045, Math.min(low, .07)) + .012 : Math.min(top, /[A-Z]/.test(base) ? -.23 : -.12) - .022;
      const bend = Math.sin((seed + index * 193) * 13.14);
      const scale = Math.max(.64, Math.min(1.05, width * 5.8)) * (1 + bend * .1);
      return accentShapes[accent].map((stroke) => stroke.map((point, i) =>
        i % 2 ? y + point * scale : x + point * scale + bend * .007,
      ));
    });
  });
}

export function materialize(points, word, seed, done, anchors) {
  const strokes = penStrokes(points);
  const bounds = measure(strokes);
  if (done) strokes.push(...markStrokes(strokes, word, bounds, seed, anchors));
  return { strokes, ...bounds, done };
}

const rounded = (value) => Math.round(value * 100) / 100;

export function compose(project, results, settings) {
  const format = formats[settings.format];
  const { width, height, margin } = format;
  const scale = settings.size * 1.92;
  const step = settings.size * settings.leading / 100;
  const first = margin + settings.size * .78;
  const limit = width - margin * 2;
  const maxRows = Math.max(1, Math.floor((height - margin - first - settings.size * .43) / step) + 1);
  const lines = [];
  let line = { components: [], width: 0 };
  let gap = 0;
  const next = () => {
    lines.push(line);
    line = { components: [], width: 0 };
    gap = 0;
  };

  for (const [id, item] of project.items.entries()) {
    if (item.newline) { next(); continue; }
    if (item.gap) { gap = item.gap * scale * .13; continue; }
    let result = results[item.index];
    if (item.mark) {
      const strokes = punctuation[item.mark];
      result = { strokes, ...measure(strokes), done: true };
    }
    if (!result) break;
    const word = project.words[item.index];
    const planned = !result.done && word
      ? word.letters.reduce((sum, { base }) => sum + letterWidth(base) * .18, 0)
      : 0;
    const naturalWidth = Math.max(.05, result.width, planned) * scale;
    const advance = Math.min(naturalWidth, limit);
    if (line.components.length && line.width + gap + advance > limit && !item.mark) next();
    const x = Math.min(line.width + gap, limit - advance);
    line.components.push({ id, x, scale, squeeze: advance / naturalWidth, result });
    line.width = x + advance + (item.mark ? scale * .035 : scale * .027);
    gap = 0;
  }
  next();

  const pages = [];
  for (let i = 0; i < lines.length; i += maxRows) {
    const words = lines.slice(i, i + maxRows).flatMap((line, row) => {
      const rest = Math.max(0, limit - line.width);
      const start = margin + (settings.align === 'right' ? rest : settings.align === 'center' ? rest / 2 : 0);
      return line.components.map(({ id, x, scale: em, squeeze, result }) => {
        const baseline = first + row * step + Math.sin(id * 9.315 + settings.seed) * .011 * em;
        return {
          id,
          strokes: result.strokes,
          x: start + x - result.min * em * squeeze,
          y: baseline,
          scaleX: em * squeeze,
          scaleY: em,
        };
      });
    });
    pages.push(words);
  }
  return { format, step, first, pages };
}

export function pageStrokes(layout, index) {
  return layout.pages[index].flatMap((word) => word.strokes.map((stroke) =>
    stroke.map((point, i) => rounded(i % 2 ? word.y + point * word.scaleY : word.x + point * word.scaleX)),
  ));
}

export function pathData(points, count = points.length / 2) {
  if (!count) return '';
  if (count === 1) return `M${points[0]} ${points[1]}l.01 0`;
  let path = `M${points[0]} ${points[1]}`;
  for (let i = 1; i < count; i += 1) path += `L${points[i * 2]} ${points[i * 2 + 1]}`;
  return path;
}

export function paperMarkup(layout, paper, index) {
  if (paper === 'transparent') return '';
  const { width, height, margin } = layout.format;
  const base = '<rect width="100%" height="100%" fill="#fffcf5"/>';
  if (paper === 'plain') return base;
  if (paper === 'ruled') {
    const rules = [];
    for (let y = layout.first + 4; y < height - margin / 2; y += layout.step) rules.push(`M0 ${rounded(y)}H${width}`);
    const guide = rounded(margin * .72);
    return `${base}<path d="${rules.join('')}" stroke="#cbd7ec" fill="none"/><path d="M${guide} 0V${height}" stroke="#e7aebb"/>`;
  }
  const mark = paper === 'grid'
    ? '<path d="M0 24V0H24" fill="none" stroke="#d6dfef"/>'
    : '<circle cx="3" cy="3" r="1.2" fill="#bfcbe2"/>';
  return `${base}<defs><pattern id="guide-${index}" width="24" height="24" patternUnits="userSpaceOnUse">${mark}</pattern></defs>
    <rect width="100%" height="100%" fill="url(#guide-${index})"/>`;
}

export function pageSvg(layout, index, settings) {
  const { width, height } = layout.format;
  const ink = /^#[\da-f]{6}$/i.test(settings.ink) ? settings.ink : '#263c78';
  const paths = pageStrokes(layout, index).map((stroke) => `<path d="${pathData(stroke)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <title>Escrita à mão · página ${index + 1}</title>${paperMarkup(layout, settings.paper, index)}
    <g fill="none" stroke="${ink}" stroke-width="${settings.weight}" stroke-linejoin="round" stroke-linecap="round">${paths.join('')}</g>
  </svg>`;
}
