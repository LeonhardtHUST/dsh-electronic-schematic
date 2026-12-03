import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveDrawingMarkup } from './archive-svg-markup.mjs';

const paint = '<g><text>visible</text></g>';

test('nested SVG definitions cannot provide drawing text after an inner closing tag', () => {
  const decoy = '<defs><defs id="inner"/><defs></defs><text>hidden reference</text></defs>';
  assert.equal(archiveDrawingMarkup(`<svg>${decoy}${paint}</svg>`), `<svg>${paint}</svg>`);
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
