import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveDrawingMarkup } from './archive-svg-markup.mjs';

const paint = '<g><text>visible</text></g>';

test('nested SVG definitions cannot provide drawing text after an inner closing tag', () => {
  const decoy = '<defs><defs id="inner"/><defs></defs><text>hidden reference</text></defs>';
  assert.equal(archiveDrawingMarkup(`<svg>${decoy}${paint}</svg>`), `<svg>${paint}</svg>`);
});

test('uninstantiated SVG symbols and mixed definitions cannot provide drawing text', () => {
  const symbol =
    '<symbol id="template" viewBox="0 0 10 10"><defs><symbol/></defs><text>hidden</text></symbol>';
  assert.equal(archiveDrawingMarkup(`<svg>${symbol}${paint}</svg>`), `<svg>${paint}</svg>`);
  const use = '<use href="#template"/>';
  assert.equal(
    archiveDrawingMarkup(`<svg><defs>${symbol}</defs>${use}${paint}</svg>`),
    `<svg>${use}${paint}</svg>`,
  );
  const similar = '<symbolic>not a definition boundary</symbolic>';
  assert.equal(
    archiveDrawingMarkup(`<svg>${similar}${paint}</svg>`),
    `<svg>${similar}${paint}</svg>`,
  );
  for (const body of ['<symbol><defs></symbol></defs>', '<symbol><text>hidden</text>', '</symbol>'])
    assert.throws(() => archiveDrawingMarkup(`<svg>${body}</svg>`), /unbalanced SVG definitions/u);
});

test('comments and CDATA are opaque to definition scanning', () => {
  const decoy =
    '<defs data-info=">">' +
    '<!-- </defs> -->' +
    '<style><![CDATA[<defs><text>not drawing text</text></defs>]]></style>' +
    '<text>still hidden</text></defs>';
  assert.equal(archiveDrawingMarkup(`<svg>${decoy}${paint}</svg>`), `<svg>${paint}</svg>`);
  assert.equal(archiveDrawingMarkup(`<svg><defs/>${paint}</svg>`), `<svg>${paint}</svg>`);
  assert.equal(
    archiveDrawingMarkup(`<svg><![CDATA[<text>not an element</text>]]>${paint}</svg>`),
    `<svg>${paint}</svg>`,
  );
});

test('an unmatched definition boundary fails closed rather than exposing its text', () => {
  for (const body of ['<defs><text>hidden</text>', '</defs>', '<defs><defs></defs>'])
    assert.throws(() => archiveDrawingMarkup(`<svg>${body}</svg>`), /unbalanced SVG definitions/u);
});
