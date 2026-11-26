import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const marker = JSON.parse(readFileSync(new URL('markers.json', import.meta.url), 'utf8'));
const arms = { idle: 't16-idle', auto: 't16-auto', always: 't16-always' };
const requests = [];
for (const [mode, dir] of Object.entries(arms)) {
  const observations = JSON.parse(
    readFileSync(new URL(`../${dir}/observations.json`, import.meta.url), 'utf8'),
  );
  const info = marker.arms[mode];
  assert.equal(observations.requests.length, 10, `${mode} must have ten turns`);
  for (const row of observations.requests) {
    requests.push({
      ...row,
      schematic_tools: info.observed_tools,
      schematic_prompt_present: info.schematic_prompt_present,
      reader_prompt_present: info.reader_prompt_present,
      schematic_skill_present: info.schematic_skill_present,
      symbol_inventory_present: info.symbol_inventory_present,
      schematic_tool_schema_tokens: null,
      schematic_prompt_tokens: null,
      measurement_source: 'provider-usage',
      missing_reason: 'not-observed',
    });
  }
}
assert.equal(requests.length, 30);
const combined = {
  schema_version: 'schematic-token-observations/1.0',
  requests,
};
writeFileSync(new URL('observations.json', import.meta.url), JSON.stringify(combined, null, 2));
console.log(JSON.stringify({ modes: Object.keys(arms), requests: requests.length }, null, 2));
