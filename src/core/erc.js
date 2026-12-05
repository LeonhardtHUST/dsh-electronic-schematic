import { assertSafeData, has, validateIR, uniqueIds } from './data.js';
import { analyzeIR } from './topology.js';
import { checkPowerIntegrity } from './policies.js';
import { checkAds8681wRoles } from './ads8681w-roles.js';

export { checkAds8681wRoles } from './ads8681w-roles.js';

function finding(code, severity, message, target = null) {
  return { code, severity, message, ...(target === null ? {} : { target }) };
}

/**
 * Deterministic electrical sanity checks. This is not a standards-certified ERC
 * implementation: it reports explicit checks and never invents component rules.
 */
export function runERC(ir, { diagram_context = 'engineering_schematic' } = {}) {
  assertSafeData(ir);
  const findings = [];
  const schema = validateIR(ir);
  if (!schema.valid) {
    findings.push(...schema.errors.map((message) => finding('SCHEMA_INVALID', 'error', message)));
    return { erc_version: 'dsh-schematic-erc/1.0', certified: false, valid: false, findings };
  }
  try {
    uniqueIds(ir.components, 'component');
  } catch (error) {
    findings.push(
      finding('DUPLICATE_OR_INVALID_COMPONENT_ID', 'error', error.message, 'components'),
    );
  }
  const netUse = new Map();
  for (const component of ir.components) {
    findings.push(...checkAds8681wRoles(component, ir.nets));
    const tables = [
      ['terminals', component.terminals ?? {}],
      ['power_terminals', component.power_terminals ?? {}],
      ['power_unit_connections', component.power_unit_connections ?? {}],
    ];
    const pins = new Set();
    for (const [tableName, table] of tables) {
      for (const [pin, net] of Object.entries(table)) {
        const target = `${component.id}.${tableName}.${pin}`;
        if (pins.has(pin))
          findings.push(
            finding(
              'DUPLICATE_PIN_ASSIGNMENT',
              'error',
              `${target}: pin appears in more than one terminal table`,
              target,
            ),
          );
        pins.add(pin);
        if (net === null || net === '') {
          findings.push(
            finding('FLOATING_PIN', 'error', `${target}: terminal has no network`, target),
          );
          continue;
        }
        if (!has(ir.nets, net)) {
          findings.push(
            finding(
              'UNDECLARED_NET',
              'error',
              `${target}: network ${String(net)} is not declared`,
              target,
            ),
          );
          continue;
        }
        netUse.set(net, (netUse.get(net) ?? 0) + 1);
      }
    }
    if (
      component.device_class === 'independently_powered_ic' &&
      !Object.keys(component.power_terminals ?? {}).length &&
      !Object.keys(component.power_unit_connections ?? {}).length
    )
      findings.push(
        finding(
          'SUPPLY_CONNECTION_MISSING',
          'error',
          `${component.id}: no explicit supply terminal mapping`,
          component.id,
        ),
      );
  }
  for (const net of Object.keys(ir.nets)) {
    if (!netUse.has(net))
      findings.push(
        finding(
          'UNUSED_NET',
          'warning',
          `network ${net} has no mapped component terminal`,
          `nets.${net}`,
        ),
      );
  }
  try {
    const analysis = analyzeIR(ir);
    if (analysis.topology?.ambiguous_crossings?.length)
      findings.push(
        finding(
          'AMBIGUOUS_CROSSING',
          'warning',
          `unconfirmed crossings: ${analysis.topology.ambiguous_crossings.join(', ')}`,
          'observations.crossings',
        ),
      );
    // The shared analysis can return errors with a partial topology or none.
    // Preserve the existing issue code for group issues without reporting them twice.
    for (const issue of new Set(analysis.topology?.issues ?? []))
      findings.push(finding('TOPOLOGY_ISSUE', 'error', issue, 'observations'));
    const reported = new Set(
      findings.filter(({ severity }) => severity === 'error').map(({ message }) => message),
    );
    for (const error of analysis.errors) {
      if (!reported.has(error)) findings.push(finding('TOPOLOGY_INVALID', 'error', error));
    }
  } catch (error) {
    findings.push(finding('TOPOLOGY_INVALID', 'error', error.message, 'observations'));
  }
  for (const message of checkPowerIntegrity(ir, { diagram_context }))
    findings.push(
      finding(
        'POWER_INTEGRITY',
        diagram_context === 'engineering_schematic' ? 'error' : 'warning',
        message,
        'components',
      ),
    );
  if (!['verified', 'author-confirmed', 'born-digital'].includes(ir.read_status))
    findings.push(
      finding(
        'CONFIRMATION_REQUIRED',
        'warning',
        `read_status ${ir.read_status} is not confirmed`,
        'read_status',
      ),
    );
  return {
    erc_version: 'dsh-schematic-erc/1.0',
    certified: false,
    valid: findings.every((item) => item.severity !== 'error'),
    findings,
    checked_context: diagram_context,
    note: 'Deterministic sanity checks only; this report is not a standards-certified ERC and does not execute simulation.',
  };
}
