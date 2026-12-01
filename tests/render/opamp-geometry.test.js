import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(readFileSync(new URL('../fixtures/opamp-inverting.ir.json', import.meta.url), 'utf8'));

function render(extra = {}) {
  return renderSchematic(fixture(), {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show', supply_rails: 'show' },
    },
    ...extra,
  }).svg;
}

const triangle = (svg) => {
  const match = /<path d="M290 ([\d.]+) V([\d.]+) L([\d.]+) ([\d.]+) Z"/u.exec(svg);
  assert.ok(match, 'triangle outline present');
  const [, top, bottom, apex, y] = match.map(Number);
  return { top, bottom, apex, y, base: bottom - top, depth: apex - 290 };
};

test('the op-amp outline is equilateral', () => {
  const svg = render();
  const { base, depth } = triangle(svg);
  assert.ok(Math.abs(depth / base - Math.sqrt(3) / 2) < 0.001, `${depth}/${base}`);
});

test('supply stubs end exactly on the triangle outline, not short of it', () => {
  const svg = render();
  const { base, depth, y } = triangle(svg);
  const stubs = [
    ...svg.matchAll(
      /data-pin="(V_PLUS|V_MINUS)"[\s\S]*?<line x1="330" y1="([\d.]+)" x2="330" y2="([\d.]+)"/gu,
    ),
  ].map(([, pin, y1, y2]) => ({ pin, y1: Number(y1), y2: Number(y2) }));
  assert.equal(stubs.length, 2, 'both supply stubs are drawn when shown');
  const edge = (base / 2) * (1 - 40 / depth);
  for (const stub of stubs) {
    // Both stubs are emitted outer-to-inner, so the second endpoint is the outline contact.
    const offset = Math.abs(stub.y2 - y);
    assert.ok(Math.abs(offset - edge) < 0.02, `${stub.pin}: ${offset} vs ${edge}`);
  }
});

test('hiding supply pins removes both stubs and keeps the equilateral outline', () => {
  const shown = render().match(/data-pin="V_PLUS"/gu) ?? [];
  assert.equal(shown.length, 1);
  const hidden = renderSchematic(fixture(), { backend: 'svg', preset: 'default' }).svg;
  assert.equal((hidden.match(/data-pin="V_(PLUS|MINUS)"/gu) ?? []).length, 0);
  const { base, depth } = triangle(hidden);
  assert.ok(Math.abs(depth / base - Math.sqrt(3) / 2) < 0.001);
});
