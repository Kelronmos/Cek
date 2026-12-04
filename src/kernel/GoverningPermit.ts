import crypto from 'crypto';

/**
 * SWI V2 Governing Authorization Predicate & Module 11 Foundation Admission Gate
 *
 * Faithful TypeScript implementation aligned 1:1 with:
 *   - https://github.com/Kelronmos/SWI-V2-Modules-11-22
 *   - swi_v2/kernel/governing_permit.py (contract id: governing_permit_v0)
 *   - swi_v2/kernel/admission.py + swi_v2/module11/foundation_admission.py
 *   - swi_v2/kernel/canonical.py (contract id: canonicalization_v0)
 *
 * Governing formula:
 *   Permit(a) ⟺ ∀L,G,S,H: C(a) ⊆ L ∩ G ∩ S ∩ H  ∧  E(a) ≠ ∅
 *
 * Distinctions preserved:
 *   DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION
 *   TESTED ≠ PROVEN
 *   PROVEN ≠ SEALED
 *   SEALED ≠ PRODUCTION AUTHORIZED
 *   UNKNOWN ≠ PERMITTED
 *   SIGNATURE ≠ AUTHORIZATION
 *   OBSERVATION ≠ AUTHORITY
 */

export const PermitOutcome = {
  PERMITTED: 'PERMITTED',
  REJECTED: 'REJECTED',
  UNKNOWN: 'UNKNOWN'
} as const;

export type PermitOutcome = (typeof PermitOutcome)[keyof typeof PermitOutcome];

export type LayerStatusValue = 'ok' | 'fail' | 'unknown';

export interface GoverningEvaluation {
  outcome: PermitOutcome;
  reason: string;
  conditions: string[];
  layer_status: {
    L: LayerStatusValue;
    G: LayerStatusValue;
    S: LayerStatusValue;
    H: LayerStatusValue;
  };
  evidence_present: boolean;
  failed_layers: string[];
  contract_id: 'governing_permit_v0';
  proven: false;
  sealed: false;
  production_authorized: false;
}

export interface GoverningPermitInput {
  conditions: Iterable<string>;
  L?: Iterable<string> | null;
  G?: Iterable<string> | null;
  S?: Iterable<string> | null;
  H?: Iterable<string> | null;
  evidence?: unknown;
}

function asSet(value: Iterable<string> | null | undefined): Set<string> | null {
  if (value === null || value === undefined) {
    return null;
  }
  return new Set(value);
}

function isSubset(subset: Set<string>, superset: Set<string>): boolean {
  for (const item of subset) {
    if (!superset.has(item)) {
      return false;
    }
  }
  return true;
}

function evidenceExists(evidence: unknown): boolean {
  if (evidence === null || evidence === undefined || evidence === false) {
    return false;
  }
  if (typeof evidence === 'string') {
    return evidence.length > 0;
  }
  if (Buffer.isBuffer(evidence) || evidence instanceof Uint8Array) {
    return evidence.byteLength > 0;
  }
  if (Array.isArray(evidence)) {
    return evidence.length > 0;
  }
  if (evidence instanceof Set || evidence instanceof Map) {
    return evidence.size > 0;
  }
  if (typeof evidence === 'object') {
    return Object.keys(evidence).length > 0;
  }
  return true;
}

export function evaluateGoverningPermit(input: GoverningPermitInput): GoverningEvaluation {
  const C = new Set(input.conditions);
  const sortedConditions = Array.from(C).sort();

  const layers: Record<'L' | 'G' | 'S' | 'H', Set<string> | null> = {
    L: asSet(input.L),
    G: asSet(input.G),
    S: asSet(input.S),
    H: asSet(input.H)
  };

  const layerStatus: Record<'L' | 'G' | 'S' | 'H', LayerStatusValue> = {
    L: 'unknown',
    G: 'unknown',
    S: 'unknown',
    H: 'unknown'
  };

  const failed: string[] = [];
  const unknownLayers: string[] = [];

  for (const name of ['L', 'G', 'S', 'H'] as const) {
    const layer = layers[name];
    if (layer === null) {
      layerStatus[name] = 'unknown';
      unknownLayers.push(name);
      continue;
    }
    if (!isSubset(C, layer)) {
      layerStatus[name] = 'fail';
      failed.push(name);
    } else {
      layerStatus[name] = 'ok';
    }
  }

  const evidencePresent = evidenceExists(input.evidence);

  if (unknownLayers.length > 0) {
    return {
      outcome: PermitOutcome.UNKNOWN,
      reason: `required_layer_unknown:${unknownLayers.sort().join(',')}`,
      conditions: sortedConditions,
      layer_status: layerStatus,
      evidence_present: evidencePresent,
      failed_layers: failed.sort(),
      contract_id: 'governing_permit_v0',
      proven: false,
      sealed: false,
      production_authorized: false
    };
  }

  if (failed.length > 0) {
    return {
      outcome: PermitOutcome.REJECTED,
      reason: `condition_not_subset_of:${failed.sort().join(',')}`,
      conditions: sortedConditions,
      layer_status: layerStatus,
      evidence_present: evidencePresent,
      failed_layers: failed.sort(),
      contract_id: 'governing_permit_v0',
      proven: false,
      sealed: false,
      production_authorized: false
    };
  }

  if (!evidencePresent) {
    return {
      outcome: PermitOutcome.REJECTED,
      reason: 'evidence_empty',
      conditions: sortedConditions,
      layer_status: layerStatus,
      evidence_present: false,
      failed_layers: [],
      contract_id: 'governing_permit_v0',
      proven: false,
      sealed: false,
      production_authorized: false
    };
  }

  return {
    outcome: PermitOutcome.PERMITTED,
    reason: 'all_layers_satisfied_and_evidence_present',
    conditions: sortedConditions,
    layer_status: layerStatus,
    evidence_present: true,
    failed_layers: [],
    contract_id: 'governing_permit_v0',
    proven: false,
    sealed: false,
    production_authorized: false
  };
}

// =========================================================================
// Lane B — canonicalization_v0 & Module 11 Foundation Admission Gate
// =========================================================================

export const CANONICALIZATION_VERSION = 'canonicalization_v0';
export const SUPPORTED_FOUNDATION_VERSIONS = new Set(['1.0-proposed']);
export const SUPPORTED_EVIDENCE_SCHEMA_VERSIONS = new Set(['1.0-proposed']);
export const ACCEPTED_VERIFICATION_STATUS = new Set([
  'foundation_verified_test_fixture',
  'v1_trainer_pipeline_completed'
]);

export class FoundationAdmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FoundationAdmissionError';
  }
}

export class InvalidFoundationEvidence extends FoundationAdmissionError {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFoundationEvidence';
  }
}

export class UnexpectedFieldError extends FoundationAdmissionError {
  constructor(message: string) {
    super(message);
    this.name = 'UnexpectedFieldError';
  }
}

export class UnsupportedFoundationVersion extends FoundationAdmissionError {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedFoundationVersion';
  }
}

export class IntegrityVerificationError extends FoundationAdmissionError {
  constructor(message: string) {
    super(message);
    this.name = 'IntegrityVerificationError';
  }
}

function rejectNonFinite(obj: unknown, path: string = '$'): void {
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) {
      throw new ValueError(`non-finite float at ${path} is not allowed in canonical material`);
    }
    return;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      rejectNonFinite(obj[i], `${path}[${i}]`);
    }
    return;
  }
  if (obj !== null && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      rejectNonFinite(v, `${path}.${k}`);
    }
  }
}

class ValueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValueError';
  }
}

export function canonicalDumpsV0(obj: unknown): string {
  rejectNonFinite(obj);
  return serializeCanonicalV0(obj);
}

function serializeCanonicalV0(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => serializeCanonicalV0(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    const pairs = sortedKeys.map((k) => `${JSON.stringify(k)}:${serializeCanonicalV0(obj[k])}`);
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

export function computeFoundationIntegrityReference(params: {
  payload: unknown;
  foundation_version: string;
  evidence_schema_version: string;
  evidence_id: string;
  source_reference: string;
}): string {
  const material = {
    payload: params.payload,
    foundation_version: params.foundation_version,
    evidence_schema_version: params.evidence_schema_version,
    evidence_id: params.evidence_id,
    source_reference: params.source_reference
  };
  const canonical = canonicalDumpsV0(material);
  return crypto.createHash('sha256').update(Buffer.from(canonical, 'utf-8')).digest('hex');
}

export interface FoundationEvidenceEnvelope {
  payload: unknown;
  foundation_version: string;
  evidence_schema_version: string;
  evidence_id: string;
  integrity_reference: string;
  verification_status: string;
  source_reference: string;
  created_at?: string;
}

export interface AdmittedInput {
  payload: unknown;
  foundation_version: string;
  evidence_schema_version: string;
  evidence_id: string;
  integrity_reference: string;
  source_reference: string;
  admitted_by: 'module_11_foundation_admission';
}

export function admitFoundationInput(candidate: unknown): AdmittedInput {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new FoundationAdmissionError(
      `raw input rejected: expected evidence envelope, got ${candidate === null ? 'null' : typeof candidate}`
    );
  }

  const record = candidate as Record<string, unknown>;
  const required = [
    'payload',
    'foundation_version',
    'evidence_schema_version',
    'evidence_id',
    'integrity_reference',
    'verification_status',
    'source_reference'
  ];
  const knownOptional = new Set(['created_at']);

  const missing = required.filter((field) => !(field in record));
  if (missing.length > 0) {
    throw new InvalidFoundationEvidence(`missing required evidence fields: ${JSON.stringify(missing.sort())}`);
  }

  const requiredSet = new Set(required);
  const extra = Object.keys(record).filter((k) => !requiredSet.has(k) && !knownOptional.has(k));
  if (extra.length > 0) {
    throw new UnexpectedFieldError(
      `evidence envelope contains fields outside the declared contract: ${JSON.stringify(extra.sort())}`
    );
  }

  const foundationVersion = String(record.foundation_version);
  const evidenceSchemaVersion = String(record.evidence_schema_version);
  const evidenceId = String(record.evidence_id);
  const integrityReference = String(record.integrity_reference);
  const verificationStatus = String(record.verification_status);
  const sourceReference = String(record.source_reference);

  if (!SUPPORTED_FOUNDATION_VERSIONS.has(foundationVersion)) {
    throw new UnsupportedFoundationVersion(`unsupported foundation_version: ${JSON.stringify(foundationVersion)}`);
  }

  if (!SUPPORTED_EVIDENCE_SCHEMA_VERSIONS.has(evidenceSchemaVersion)) {
    throw new UnsupportedFoundationVersion(
      `unsupported evidence_schema_version: ${JSON.stringify(evidenceSchemaVersion)}`
    );
  }

  if (!ACCEPTED_VERIFICATION_STATUS.has(verificationStatus)) {
    throw new InvalidFoundationEvidence(
      `verification_status not acceptable for current V2 build: ${JSON.stringify(verificationStatus)}`
    );
  }

  const expected = computeFoundationIntegrityReference({
    payload: record.payload,
    foundation_version: foundationVersion,
    evidence_schema_version: evidenceSchemaVersion,
    evidence_id: evidenceId,
    source_reference: sourceReference
  });

  if (integrityReference !== expected) {
    throw new IntegrityVerificationError(
      'integrity_reference does not match computed foundation evidence digest'
    );
  }

  return {
    payload: record.payload,
    foundation_version: foundationVersion,
    evidence_schema_version: evidenceSchemaVersion,
    evidence_id: evidenceId,
    integrity_reference: integrityReference,
    source_reference: sourceReference,
    admitted_by: 'module_11_foundation_admission'
  };
}
