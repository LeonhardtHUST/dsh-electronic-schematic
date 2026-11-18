import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import YAML from 'yaml';

// Read only the bundled reference specification, never host configuration.
export const readSpec = (path) =>
  readFileSync(new URL(`../../spec/dsh-schematic-spec/${path}`, import.meta.url), 'utf8');
export const loadRegistry = (name) => YAML.parse(readSpec(`registry/${name}.yaml`));
export const irSchema = JSON.parse(readSpec('schema/schematic-ir.schema.json'));
export const routingSchema = JSON.parse(readSpec('schema/model-routing.schema.json'));
const ajv = new Ajv({ allErrors: true, strict: false, ownProperties: true });
export const irValidator = ajv.compile(irSchema);
export const routingValidator = ajv.compile(routingSchema);
export const has = (object, key) => Object.hasOwn(object, key);

// Reject non-JSON input, inherited data and magic keys before any lookup/merge.
export function assertSafeData(value, path = '$', seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (!value || typeof value !== 'object') throw new Error(`${path}: expected JSON data`);
  if (seen.has(value)) throw new Error(`${path}: cyclic/shared object reference`);
  seen.add(value);
  const proto = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    if (proto !== Array.prototype) throw new Error(`${path}: non-JSON array prototype`);
    for (let i = 0; i < value.length; i++)
      if (!has(value, String(i))) throw new Error(`${path}: sparse array forbidden`);
  } else if (proto !== Object.prototype && proto !== null)
    throw new Error(`${path}: non-JSON object prototype`);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') throw new Error(`${path}: symbol key forbidden`);
    if (Array.isArray(value) && key === 'length') continue;
    if (['__proto__', 'constructor', 'prototype'].includes(key))
      throw new Error(`${path}: unsafe object key ${key}`);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable)
      throw new Error(`${path}.${key}: expected JSON property`);
    assertSafeData(descriptor.value, `${path}.${key}`, seen);
  }
  seen.delete(value);
}
export function schemaResult(validator, value) {
  try {
    assertSafeData(value);
  } catch (error) {
    return { valid: false, errors: [error.message] };
  }
  const valid = validator(value);
  return {
    valid,
    errors: valid ? [] : validator.errors.map((e) => `${e.instancePath || '/'} ${e.message}`),
  };
}
export const validateIR = (ir) => schemaResult(irValidator, ir);
export const validateRoutingConfig = (config) => schemaResult(routingValidator, config);
export const defaultModelRouting = () => loadRegistry('model-routing');
export function requireRecord(value, label) {
  assertSafeData(value);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label}: expected object`);
  return value;
}
export function uniqueIds(items, label) {
  const ids = new Set();
  for (const item of items) {
    if (
      typeof item.id !== 'string' ||
      !item.id ||
      ['__proto__', 'constructor', 'prototype'].includes(item.id)
    )
      throw new Error(`invalid ${label} id`);
    if (ids.has(item.id)) throw new Error(`duplicate ${label} id: ${item.id}`);
    ids.add(item.id);
  }
  return ids;
}
