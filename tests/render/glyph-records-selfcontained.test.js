import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const records = () =>
  parse(
    readFileSync(new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url), 'utf8'),
  ).records;

// A machine-readable record must stand on its own: no "同上/同左" and no text copied
// from a different element.
test('every record is self-contained', () => {
  for (const record of records()) {
    for (const field of ['clause_or_shape', 'normative', 'notes', 'our_geometry']) {
      const value = String(record[field] ?? '');
      assert.doesNotMatch(value, /^(同上|同左)/u, `${record.id}.${field} uses shorthand`);
    }
  }
});

test('a device-level record never borrows another element description', () => {
  const devices = records().filter(({ id }) => id.startsWith('device.'));
  assert.equal(devices.length, 3);
  const geometry = new Map(devices.map(({ id, our_geometry }) => [id, our_geometry]));
  assert.match(geometry.get('device.ads8681w.adc'), /16 引脚/u);
  assert.match(geometry.get('device.sn74hc00n.quad-nand'), /14 脚/u);
  assert.match(geometry.get('device.lm393p.comparator'), /双比较器/u);
  for (const record of devices) assert.doesNotMatch(record.notes, /A00348|IEEE 91/u);
});

test('device records name the functional standard entry instead of denying one', () => {
  const devices = records().filter(({ id }) => id.startsWith('device.'));
  for (const record of devices) {
    assert.doesNotMatch(record.standard, /无对应标准图元条目/u, record.id);
    assert.match(record.standard, /S0\d{4}/u, `${record.id}: cite the functional entry`);
    assert.match(record.notes, /器件级预览/u, record.id);
    assert.match(record.notes, /不得据此声称型号合规/u, record.id);
  }
});
