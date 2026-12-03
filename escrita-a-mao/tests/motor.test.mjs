import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as hb from '../vendor/index.mjs';
import { compose, createFont, pageSvg } from '../motor.mjs';

async function load(key, connected) {
  const bytes = await readFile(new URL(`../fontes/${key}.ttf`, import.meta.url));
  return createFont(hb, Uint8Array.from(bytes).buffer, connected);
}

const options = { format: 'note', paper: 'transparent', size: 56, leading: 145, variation: 46, ink: '#263c78', align: 'left', seed: 7 };
const fallback = await load('caveat', .53);

test('desenha pontuação, números e acentos em cada fonte e normaliza sinais combinados', async () => {
  const text = 'Às 20h, João pôs chá, açúcar e pão à mesa. “É café?” — Não; R$ 12,50.';
  const fonts = await Promise.all([load('kalam', .25), load('dancingscript', 1), load('patrickhand', 0)]);
  for (const font of [fallback, ...fonts]) {
    const settings = { ...options, text };
    const primary = compose(hb, font, font, settings);
    const decomposed = compose(hb, font, font, { ...settings, text: text.normalize('NFD') });
    assert.deepEqual([...primary.missing], []);
    assert.match(pageSvg(primary, 0, settings), /<path d="M/);
    assert.equal(pageSvg(primary, 0, settings), pageSvg(decomposed, 0, settings));
  }
});

test('a quebra nunca corta grafemas e a variação funciona com a mesma semente', () => {
  const settings = { ...options, text: 'ação'.repeat(90) + '\n\n' + 'última página\n'.repeat(10) };
  const layout = compose(hb, fallback, fallback, settings);
  const svg = pageSvg(layout, 0, settings);
  assert.ok(layout.pageCount > 1);
  assert.ok(layout.lines.every(({ width }) => width <= layout.format.width - layout.format.margin * 2));
  assert.equal(svg, pageSvg(layout, 0, settings));
  assert.notEqual(svg, pageSvg(layout, 0, { ...settings, seed: 8 }));
  assert.equal(pageSvg(layout, 0, { ...settings, variation: 0 }), pageSvg(layout, 0, { ...settings, variation: 0, seed: 8 }));
  assert.doesNotMatch(svg, /<rect/);
  assert.deepEqual([...compose(hb, fallback, fallback, { ...settings, text: 'olá 🪷' }).missing], ['🪷']);
});
