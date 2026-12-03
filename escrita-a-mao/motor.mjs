export const formats = {
  a4: { width: 794, height: 1123, margin: 74, label: 'A4' },
  note: { width: 900, height: 540, margin: 64, label: 'Bilhete' },
  square: { width: 900, height: 900, margin: 76, label: 'Quadrado' },
  story: { width: 900, height: 1600, margin: 94, label: 'Story' },
};

const graphemeSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })
  : null;
const noOutline = /^[\p{White_Space}\p{Cf}\uFE0E\uFE0F]+$/u;
const missingPath = [
  { type: 'M', values: [80, 0] }, { type: 'L', values: [570, 0] },
  { type: 'L', values: [570, 660] }, { type: 'L', values: [80, 660] }, { type: 'Z', values: [] },
  { type: 'M', values: [130, 50] }, { type: 'L', values: [130, 610] },
  { type: 'L', values: [520, 610] }, { type: 'L', values: [520, 50] }, { type: 'Z', values: [] },
];

function graphemes(text) {
  if (!graphemeSegmenter) return text.match(/\P{Mark}\p{Mark}*|\p{Mark}+/gu) ?? [];
  return Array.from(graphemeSegmenter.segment(text), ({ segment }) => segment);
}

export function createFont(hb, bytes, connected = false) {
  const face = new hb.Face(new hb.Blob(bytes));
  const font = new hb.Font(face);
  const hasOutline = [65, 97, 48, 0x00e7].some((point) => {
    const id = font.nominalGlyph(point);
    return id && font.glyphToJson(id).length;
  });
  if (!face.upem || !hasOutline) throw new Error('A fonte precisa ter contornos vetoriais e caracteres latinos.');

  return { font, upem: face.upem, connected, paths: new Map() };
}

function glyphPath(typeface, id) {
  if (!typeface.paths.has(id)) {
    if (typeface.paths.size >= 1500) typeface.paths.clear();
    typeface.paths.set(id, typeface.font.glyphToJson(id));
  }
  return typeface.paths.get(id);
}

function shapeTools(hb, typeface, fallback, size) {
  const buffer = new hb.Buffer();
  const cache = new Map();
  const choices = new Map();
  const missing = new Set();

  function supports(candidate, segment) {
    return Array.from(segment).every((character) => noOutline.test(character)
      || candidate.font.nominalGlyph(character.codePointAt(0)));
  }

  function pickFont(segment) {
    if (choices.has(segment)) return choices.get(segment);
    let selected = typeface;
    if (!supports(typeface, segment)) {
      selected = fallback !== typeface && supports(fallback, segment) ? fallback : null;
    }
    choices.set(segment, selected);
    return selected;
  }

  function word(text) {
    if (cache.has(text)) return cache.get(text);
    const runs = [];
    for (const segment of graphemes(text)) {
      const selected = pickFont(segment);
      const previous = runs.at(-1);
      if (selected && previous?.selected === selected) previous.text += segment;
      else runs.push({ selected, text: segment });
    }

    const glyphs = [];
    let width = 0;
    let cluster = 0;
    for (const run of runs) {
      if (!run.selected) {
        missing.add(run.text);
        glyphs.push({ commands: missingPath, x: width, y: 0, scale: size / 1000, cluster });
        width += size * .65;
      } else {
        const scale = size / run.selected.upem;
        buffer.reset();
        buffer.addText(run.text);
        buffer.guessSegmentProperties();
        buffer.setLanguage('pt-br');
        hb.shape(run.selected.font, buffer);
        for (const glyph of buffer.getGlyphInfosAndPositions()) {
          const commands = glyphPath(run.selected, glyph.codepoint);
          if (commands.length) {
            glyphs.push({
              commands,
              x: width + glyph.xOffset * scale,
              y: glyph.yOffset * scale,
              scale,
              cluster: cluster + glyph.cluster,
            });
          }
          width += glyph.xAdvance * scale;
        }
      }
      cluster += run.text.length;
    }
    const shaped = { width, glyphs };
    cache.set(text, shaped);
    return shaped;
  }

  const space = typeface.font.nominalGlyph(32);
  const spaceWidth = space ? typeface.font.glyphHAdvance(space) * size / typeface.upem : size * .25;
  return { word, spaceWidth, missing };
}

export function compose(hb, typeface, fallback, settings) {
  const format = formats[settings.format];
  const { width, height, margin } = format;
  const { size } = settings;
  const step = size * settings.leading / 100;
  const firstBaseline = margin + size * .79;
  const rows = Math.max(1, Math.floor((height - margin - size * .4 - firstBaseline) / step) + 1);
  const maxWidth = width - margin * 2;
  const { word, spaceWidth, missing } = shapeTools(hb, typeface, fallback, size);
  const text = settings.text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').trimEnd();
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = { words: [], width: 0 };
    let gap = 0;
    function nextLine() {
      lines.push(line);
      line = { words: [], width: 0 };
      gap = 0;
    }
    function add(shaped) {
      const x = line.width + gap;
      line.words.push({ ...shaped, x });
      line.width = x + shaped.width;
      gap = 0;
    }

    for (const token of paragraph.match(/[^\S\u00a0\u202f]+|(?:\S|[\u00a0\u202f])+/gu) ?? []) {
      if (/^[^\S\u00a0\u202f]/u.test(token)) {
        gap = Math.min(token.length * spaceWidth, maxWidth / 3);
        continue;
      }
      const shaped = word(token);
      if (shaped.width <= maxWidth) {
        if (line.width + gap + shaped.width > maxWidth) nextLine();
        add(shaped);
        continue;
      }

      if (line.words.length) nextLine();
      const pieces = graphemes(token);
      for (let start = 0; start < pieces.length;) {
        let end = start;
        let estimated = gap;
        do {
          estimated += word(pieces[end]).width;
          end += 1;
        } while (end < pieces.length && estimated + word(pieces[end]).width <= maxWidth);
        let part = word(pieces.slice(start, end).join(''));
        while (end - start > 1 && gap + part.width > maxWidth) {
          end -= 1;
          part = word(pieces.slice(start, end).join(''));
        }
        add(part);
        start = end;
        if (start < pieces.length) nextLine();
      }
    }
    nextLine();
  }

  return {
    format, firstBaseline, step, rows, lines, missing,
    pageCount: Math.ceil(lines.length / rows),
    connected: typeof typeface.connected === 'number' ? typeface.connected : Number(typeface.connected),
  };
}

function noise(seed, index) {
  let value = Math.imul(seed ^ index, 0x9e3779b1);
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  return ((value ^ (value >>> 13)) >>> 0) / 0x80000000 - 1;
}

function rounded(number) {
  return Math.round(number * 100) / 100;
}

function paperMarkup(layout, paper, pageIndex) {
  if (paper === 'transparent') return '';
  const { width, height, margin } = layout.format;
  const base = '<rect width="100%" height="100%" fill="#fffcf5"/>';
  if (paper === 'plain') return base;
  if (paper === 'ruled') {
    const rules = [];
    for (let y = layout.firstBaseline + 5; y < height - margin / 2; y += layout.step) {
      rules.push(`M0 ${rounded(y)}H${width}`);
    }
    const guide = rounded(margin * .73);
    return `${base}<path d="${rules.join('')}" stroke="#cbd7ec" fill="none"/>
      <path d="M${guide} 0V${height}" stroke="#e7aebb"/>`;
  }
  const mark = paper === 'grid'
    ? '<path d="M0 24V0H24" fill="none" stroke="#d6dfef"/>'
    : '<circle cx="3" cy="3" r="1.2" fill="#bfcbe2"/>';
  const guide = `guide-${pageIndex}`;
  return `${base}<defs><pattern id="${guide}" width="24" height="24" patternUnits="userSpaceOnUse">${mark}</pattern></defs>
    <rect width="100%" height="100%" fill="url(#${guide})"/>`;
}

export function pageSvg(layout, pageIndex, settings) {
  const { width, height, margin } = layout.format;
  const start = pageIndex * layout.rows;
  const strength = settings.variation / 100;
  const size = settings.size;
  const ink = /^#[\da-f]{6}$/i.test(settings.ink) ? settings.ink : '#263c78';
  const paths = [];

  for (const [row, line] of layout.lines.slice(start, start + layout.rows).entries()) {
    const slack = width - margin * 2 - line.width;
    const lineX = margin + (settings.align === 'center' ? slack / 2 : settings.align === 'right' ? slack : 0);
    const baseline = layout.firstBaseline + row * layout.step;
    const lineSeed = settings.seed ^ Math.imul(start + row + 1, 15485863);
    const drift = noise(lineSeed, 1) * size * .065 * strength;
    const slope = noise(lineSeed, 2) * .014 * strength;

    for (const [index, shaped] of line.words.entries()) {
      const seed = lineSeed ^ Math.imul(index + 1, 2654435761);
      const wordY = baseline + drift + shaped.x * slope + noise(seed, 1) * size * .055 * strength;
      const phase = noise(seed, 2) * Math.PI;
      const sweep = noise(seed, 3) * .14 * strength;
      const stretch = 1 + noise(seed, 4) * .09 * strength;
      const lift = (1 - layout.connected) * strength;
      const pressure = Math.max(0, noise(seed, 5)) * size * .018 * strength;
      const opacity = 1 - Math.abs(noise(seed, 6)) * .09 * strength;
      const outlines = [];

      for (const glyph of shaped.glyphs) {
        const bounce = noise(seed, glyph.cluster + 7) * size * .065 * lift;
        const tilt = noise(seed, glyph.cluster + 89) * .07 * lift;
        const heightShift = 1 + noise(seed, glyph.cluster + 193) * .13 * lift;
        const commands = glyph.commands.map(({ type, values }) => {
          const points = [];
          for (let point = 0; point < values.length; point += 2) {
            const x = glyph.x + values[point] * glyph.scale;
            const y = glyph.y + values[point + 1] * glyph.scale;
            // Adjacent cursive letters share the same displacement at their join.
            const wave = Math.sin(x / (size * .76) + phase) * size * .048 * strength;
            points.push(
              rounded(lineX + shaped.x + x + y * (sweep + tilt)),
              rounded(wordY - y * stretch * heightShift + x * slope + wave + bounce),
            );
          }
          return type + points.join(' ');
        }).join('');
        outlines.push(`<path d="${commands}"/>`);
      }
      const stroke = pressure >= .01 ? ` stroke="${ink}" stroke-width="${rounded(pressure)}" stroke-linejoin="round"` : '';
      paths.push(`<g opacity="${rounded(opacity)}"${stroke}>${outlines.join('')}</g>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <title>Escrita à mão · página ${pageIndex + 1}</title>${paperMarkup(layout, settings.paper, pageIndex)}
    <g fill="${ink}">${paths.join('')}</g>
  </svg>`;
}
