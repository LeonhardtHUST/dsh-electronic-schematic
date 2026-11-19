import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { types } from 'node:util';

import { compareTerminalReadback } from '../core/connectivity-readback.js';
import { assertSafeData } from '../core/data.js';
import { executionPolicy } from './executor.js';

const VERSION = 'schematic-readback/1.0';
const EVIDENCE_FIELDS = ['schema_version', 'backend', 'source_sha256', 'artifact_sha256', 'groups'];
const SHA256 = /^[0-9a-f]{64}$/u;
const { backends, sourceLimitBytes, artifactLimitBytes } = executionPolicy();

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function invalid(message) {
  fail('READBACK_EVIDENCE_INVALID', message);
}

function isSha256(value) {
  return typeof value === 'string' && value.length === 64 && SHA256.test(value);
}

function validateEvidence(evidence) {
  try {
    assertSafeData(evidence);
  } catch {
    invalid('Readback evidence must contain JSON data');
  }
  if (
    !evidence ||
    typeof evidence !== 'object' ||
    Array.isArray(evidence) ||
    Object.keys(evidence).length !== EVIDENCE_FIELDS.length ||
    !EVIDENCE_FIELDS.every((field) => Object.hasOwn(evidence, field)) ||
    evidence.schema_version !== VERSION ||
    !backends.includes(evidence.backend) ||
    !isSha256(evidence.source_sha256) ||
    !isSha256(evidence.artifact_sha256) ||
    !Array.isArray(evidence.groups)
  ) {
    invalid('Invalid readback evidence version, backend, digests or groups');
  }
}

/**
 * Compare caller-supplied groups only after checking the accompanying byte digests.
 * This does not open the artifact or establish how the groups were obtained.
 */
export function verifyReadbackEvidence({ ir, backend, source, artifact, evidence } = {}) {
  if (!backends.includes(backend)) invalid('Unknown render backend');
  if (
    typeof source !== 'string' ||
    source.length === 0 ||
    Buffer.byteLength(source, 'utf8') > sourceLimitBytes
  )
    invalid('Source must be a nonempty UTF-8 string within the render source limit');
  if (
    !types.isUint8Array(artifact) ||
    artifact.byteLength === 0 ||
    artifact.byteLength > artifactLimitBytes
  )
    invalid('Artifact must contain a nonempty byte array within the render artifact limit');
  validateEvidence(evidence);
  if (evidence.backend !== backend)
    fail(
      'READBACK_EVIDENCE_MISMATCH',
      'Readback backend differs from the rendered artifact backend',
    );
  const source_sha256 = createHash('sha256').update(source, 'utf8').digest('hex');
  const artifact_sha256 = createHash('sha256').update(artifact).digest('hex');
  if (evidence.source_sha256 !== source_sha256 || evidence.artifact_sha256 !== artifact_sha256)
    fail(
      'READBACK_EVIDENCE_MISMATCH',
      'Readback digests differ from the supplied source or artifact',
    );
  return {
    backend,
    source_sha256,
    artifact_sha256,
    ...compareTerminalReadback(ir, evidence.groups),
  };
}
