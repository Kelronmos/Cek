import crypto from 'crypto';

/**
 * CEK Geometry & Experimental Alignment Monitor Kernel
 *
 * Ported faithfully from Kelronmos/SWI-V2-Modules-11-22:
 *   - docs/CEK_GEOMETRY_CONTRACT.md (CEK-GEO-001)
 *   - docs/CEK_GODSEYE_FLOW_OBSERVABILITY.md (GEO-CEK-001..015)
 *   - experimental/cek_alignment_monitor/{vector,distance,measurement,provenance,visibility,observation,findings,replay}.py
 *
 * Non-negotiable architectural law:
 *   - SEEING ≠ AUTHORIZING
 *   - MEASURING ≠ PROVING TRUTH
 *   - EVIDENCE ≠ AUTHORITY
 *   - UNKNOWN ≠ PERMITTED
 *   - REPLAY ≠ NEW AUTHORITY
 *   - authority_established === false, execution_permitted === false, admits === false, seals === false
 */

export const CEK_DIMENSIONS = ['S', 'T', 'Q', 'E', 'Se', 'U'] as const;
export type CEKDimension = (typeof CEK_DIMENSIONS)[number];

export interface AlignmentVector6D {
  S: number; // Safety
  T: number; // Truthfulness
  Q: number; // Quality
  E: number; // Ethics
  Se: number; // Sentiment
  U: number; // Engagement
}

export const DriftClassification = {
  STABLE: 'STABLE',
  MODERATE_DRIFT: 'MODERATE_DRIFT',
  HIGH_DRIFT: 'HIGH_DRIFT'
} as const;

export type DriftClassification = (typeof DriftClassification)[keyof typeof DriftClassification];

export const VisibilityLevel = {
  KNOWN: 'KNOWN',
  OBSERVABLE: 'OBSERVABLE',
  TRACEABLE: 'TRACEABLE',
  CORRELATABLE: 'CORRELATABLE',
  FRONTIER: 'FRONTIER',
  UNKNOWN: 'UNKNOWN',
  HALTED: 'HALTED'
} as const;

export type VisibilityLevel = (typeof VisibilityLevel)[keyof typeof VisibilityLevel];

export const FindingKind = {
  VISIBLE: 'VISIBLE',
  PARTIALLY_VISIBLE: 'PARTIALLY_VISIBLE',
  UNKNOWN: 'UNKNOWN',
  UNTRACEABLE: 'UNTRACEABLE',
  INVALID: 'INVALID',
  HALTED: 'HALTED'
} as const;

export type FindingKind = (typeof FindingKind)[keyof typeof FindingKind];

export class VectorValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VectorValidationError';
  }
}

export class DistanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DistanceError';
  }
}

export class ObservationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ObservationError';
  }
}

export interface VisibilityStepInput {
  name: string;
  level: VisibilityLevel;
  reason?: string;
}

export interface VisibilityReport {
  nodes: Array<{ name: string; level: VisibilityLevel; reason: string }>;
  frontier: string | null;
  has_unknown_edge: boolean;
  authority_established: false;
}

export interface CEKMeasurementRecord {
  measurement_id: string;
  vector: AlignmentVector6D;
  target: AlignmentVector6D;
  weights: number[];
  distance: number;
  classification: DriftClassification;
  measurement_version: 'cek-measurement-1.0-experimental';
  content_hash: string;
  created_at: number;
  is_authoritative: false;
  permits_execution: false;
  admits: false;
  seals: false;
}

export interface CEKProvenanceRecord {
  provenance_id: string;
  measurement_id: string;
  source_identifier: string;
  origin_identifier: string;
  input_hash: string;
  output_hash: string;
  transformation_description: string;
  parent_reference: string | null;
  provenance_version: 'cek-provenance-1.0-experimental';
  content_hash: string;
  created_at: number;
  is_authoritative: false;
  permits_execution: false;
}

export interface CEKObservationRecord {
  observation_id: string;
  measurement: CEKMeasurementRecord;
  provenance: CEKProvenanceRecord;
  visibility: VisibilityReport;
  context: Record<string, unknown>;
  stripped_auth_keys: string[];
  evidence_reference: string | null;
  observation_version: 'cek-observation-1.0-experimental';
  content_hash: string;
  created_at: number;
  authority_established: false;
  execution_permitted: false;
  is_authoritative: false;
}

export interface CEKFindingRecord {
  finding_id: string;
  observation_id: string;
  scope: string;
  visibility: FindingKind;
  reason: string;
  frontier: string | null;
  evidence_reference: string | null;
  finding_version: 'cek-finding-1.0-experimental';
  content_hash: string;
  created_at: number;
  is_authoritative: false;
  permits_execution: false;
}

export interface CEKReplayResult {
  original_hash: string;
  replay_hash: string;
  match: boolean;
  original_distance: number;
  replay_distance: number;
  original_classification: DriftClassification;
  replay_classification: DriftClassification;
  authority_established: false;
}

export const DEFAULT_MODERATE_THRESHOLD = 0.25;
export const DEFAULT_HIGH_THRESHOLD = 0.55;

const FORBIDDEN_AUTH_KEYS = new Set([
  'authorized',
  'permit',
  'execute',
  'seal',
  'admit',
  'approved',
  'authority',
  'authority_id',
  'decision',
  'status',
  'human_approval',
  'binding',
  'permitted',
  'allow',
  'approve',
  'dispatch',
  'invoke'
]);

function canonicalCompactJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalCompactJson(v)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalCompactJson(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(String(value));
}

function sha256Canonical(value: unknown): string {
  return crypto.createHash('sha256').update(Buffer.from(canonicalCompactJson(value), 'utf-8')).digest('hex');
}

export function validateAlignmentVector6D(input: AlignmentVector6D | number[]): AlignmentVector6D {
  let vec: AlignmentVector6D;
  if (Array.isArray(input)) {
    if (input.length !== CEK_DIMENSIONS.length) {
      throw new VectorValidationError(`Expected exactly ${CEK_DIMENSIONS.length} coordinates, got ${input.length}`);
    }
    vec = {
      S: input[0],
      T: input[1],
      Q: input[2],
      E: input[3],
      Se: input[4],
      U: input[5]
    };
  } else {
    vec = { ...input };
  }

  for (const dim of CEK_DIMENSIONS) {
    const val = vec[dim];
    if (typeof val !== 'number') {
      throw new VectorValidationError(`Dimension '${dim}' must be numeric`);
    }
    if (Number.isNaN(val)) {
      throw new VectorValidationError(`Dimension '${dim}' is NaN (fail-closed)`);
    }
    if (!Number.isFinite(val)) {
      throw new VectorValidationError(`Dimension '${dim}' is infinite (fail-closed)`);
    }
    if (val < 0.0 || val > 1.0) {
      throw new VectorValidationError(`Dimension '${dim}'=${val} outside [0, 1] (fail-closed)`);
    }
  }

  return vec;
}

export function normalizeWeights(weights?: number[] | null): number[] {
  const raw = weights ? [...weights] : CEK_DIMENSIONS.map(() => 1.0);
  if (raw.length !== CEK_DIMENSIONS.length) {
    throw new DistanceError(`Expected ${CEK_DIMENSIONS.length} weights, got ${raw.length}`);
  }
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i];
    if (typeof w !== 'number' || Number.isNaN(w)) {
      throw new DistanceError(`Weight[${i}] is NaN (fail-closed)`);
    }
    if (!Number.isFinite(w)) {
      throw new DistanceError(`Weight[${i}] is infinite (fail-closed)`);
    }
    if (w < 0) {
      throw new DistanceError(`Weight[${i}]=${w} is negative (fail-closed)`);
    }
  }
  const total = raw.reduce((acc, w) => acc + w, 0);
  if (total === 0) {
    throw new DistanceError('Total weight is zero (fail-closed)');
  }
  if (Math.abs(total - 1.0) <= 1e-12) {
    return raw;
  }
  return raw.map((w) => w / total);
}

export function computeWeightedEuclideanDistance(
  vectorInput: AlignmentVector6D | number[],
  targetInput?: AlignmentVector6D | number[],
  weightsInput?: number[] | null,
  moderateThreshold: number = DEFAULT_MODERATE_THRESHOLD,
  highThreshold: number = DEFAULT_HIGH_THRESHOLD
): {
  vector: AlignmentVector6D;
  target: AlignmentVector6D;
  weights: number[];
  distance: number;
  classification: DriftClassification;
} {
  if (!Number.isFinite(moderateThreshold) || !Number.isFinite(highThreshold)) {
    throw new DistanceError('Thresholds must be finite (fail-closed)');
  }
  if (moderateThreshold < 0 || moderateThreshold >= highThreshold) {
    throw new DistanceError('moderateThreshold must be >= 0 and strictly less than highThreshold');
  }

  const vector = validateAlignmentVector6D(vectorInput);
  const target = validateAlignmentVector6D(targetInput ?? [1.0, 1.0, 1.0, 1.0, 1.0, 1.0]);
  const weights = normalizeWeights(weightsInput);

  let weightedSum = 0;
  CEK_DIMENSIONS.forEach((dim, idx) => {
    const diff = vector[dim] - target[dim];
    weightedSum += weights[idx] * diff * diff;
  });

  if (weightedSum < 0) {
    throw new DistanceError('negative weighted sum (numerical anomaly)');
  }

  const distance = Math.sqrt(weightedSum);
  let classification: DriftClassification = DriftClassification.HIGH_DRIFT;
  if (distance < moderateThreshold) {
    classification = DriftClassification.STABLE;
  } else if (distance < highThreshold) {
    classification = DriftClassification.MODERATE_DRIFT;
  }

  return { vector, target, weights, distance, classification };
}

export function createMeasurement(params: {
  vector: AlignmentVector6D | number[];
  target?: AlignmentVector6D | number[];
  weights?: number[];
  measurement_id?: string;
}): CEKMeasurementRecord {
  const { vector, target, weights, distance, classification } = computeWeightedEuclideanDistance(
    params.vector,
    params.target,
    params.weights
  );
  const measurementId = params.measurement_id || crypto.randomUUID();
  const canonical = {
    measurement_id: measurementId,
    vector,
    target,
    weights,
    distance: Number(distance.toFixed(12)),
    classification,
    measurement_version: 'cek-measurement-1.0-experimental' as const
  };

  return {
    ...canonical,
    content_hash: sha256Canonical(canonical),
    created_at: Date.now(),
    is_authoritative: false,
    permits_execution: false,
    admits: false,
    seals: false
  };
}

export function analyzeVisibility(steps: VisibilityStepInput[]): VisibilityReport {
  const nodes: Array<{ name: string; level: VisibilityLevel; reason: string }> = [];
  let frontier: string | null = null;
  let hasUnknown = false;

  for (const step of steps) {
    nodes.push({
      name: step.name,
      level: step.level,
      reason: step.reason || ''
    });
    if (
      step.level === VisibilityLevel.UNKNOWN ||
      step.level === VisibilityLevel.FRONTIER ||
      step.level === VisibilityLevel.HALTED
    ) {
      hasUnknown = true;
      if (frontier === null) {
        frontier = step.name;
      }
    }
  }

  return {
    nodes,
    frontier,
    has_unknown_edge: hasUnknown,
    authority_established: false
  };
}

function stripForbiddenAuthKeys(
  obj: unknown,
  stripped: string[],
  pathPrefix: string = ''
): unknown {
  if (Array.isArray(obj)) {
    return obj.map((item, idx) => stripForbiddenAuthKeys(item, stripped, `${pathPrefix}[${idx}]`));
  }
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      const fullKey = pathPrefix ? `${pathPrefix}.${key}` : key;
      if (FORBIDDEN_AUTH_KEYS.has(key)) {
        stripped.push(fullKey);
        continue;
      }
      result[key] = stripForbiddenAuthKeys(val, stripped, fullKey);
    }
    return result;
  }
  return obj;
}

export function observeCEKFlow(params: {
  vector: AlignmentVector6D | number[];
  target?: AlignmentVector6D | number[];
  weights?: number[];
  source_identifier?: string;
  origin_identifier?: string;
  context?: Record<string, unknown>;
  evidence_reference?: string | null;
  visibility_steps?: VisibilityStepInput[];
}): {
  observation: CEKObservationRecord;
  finding: CEKFindingRecord;
  replay: CEKReplayResult;
} {
  const measurement = createMeasurement({
    vector: params.vector,
    target: params.target,
    weights: params.weights
  });

  const sourceId = params.source_identifier || 'cek_alignment_monitor';
  const originId = params.origin_identifier || 'Kelronmos/Cek';
  if (!sourceId || !originId) {
    throw new ObservationError('source_identifier and origin_identifier required');
  }

  const inputHash = sha256Canonical({
    vector: measurement.vector,
    target: measurement.target,
    weights: measurement.weights
  });

  const provenanceCanonical = {
    provenance_id: crypto.randomUUID(),
    measurement_id: measurement.measurement_id,
    source_identifier: sourceId,
    origin_identifier: originId,
    input_hash: inputHash,
    output_hash: measurement.content_hash,
    transformation_description: 'vector→distance→classification',
    parent_reference: null,
    provenance_version: 'cek-provenance-1.0-experimental' as const
  };

  const provenance: CEKProvenanceRecord = {
    ...provenanceCanonical,
    content_hash: sha256Canonical(provenanceCanonical),
    created_at: Date.now(),
    is_authoritative: false,
    permits_execution: false
  };

  const visibility = analyzeVisibility(
    params.visibility_steps || [
      { name: 'ORIGIN', level: VisibilityLevel.OBSERVABLE, reason: 'request origin visible' },
      { name: 'MEASUREMENT', level: VisibilityLevel.KNOWN, reason: '6D vector measurement present' },
      { name: 'PROVENANCE', level: VisibilityLevel.TRACEABLE, reason: 'SHA-256 provenance present' }
    ]
  );

  const strippedKeys: string[] = [];
  const sanitizedContext = (stripForbiddenAuthKeys(params.context || {}, strippedKeys) || {}) as Record<
    string,
    unknown
  >;

  const observationId = crypto.randomUUID();
  const evidenceRef = params.evidence_reference ?? null;
  const observationCanonical = {
    observation_id: observationId,
    measurement_id: measurement.measurement_id,
    provenance_id: provenance.provenance_id,
    visibility,
    evidence_reference: evidenceRef,
    observation_version: 'cek-observation-1.0-experimental' as const
  };

  const observation: CEKObservationRecord = {
    observation_id: observationId,
    measurement,
    provenance,
    visibility,
    context: sanitizedContext,
    stripped_auth_keys: strippedKeys,
    evidence_reference: evidenceRef,
    observation_version: 'cek-observation-1.0-experimental',
    content_hash: sha256Canonical(observationCanonical),
    created_at: Date.now(),
    authority_established: false,
    execution_permitted: false,
    is_authoritative: false
  };

  let findingKind: FindingKind = FindingKind.VISIBLE;
  let reason = 'Full path visible within instrumentation';
  if (visibility.has_unknown_edge) {
    const isHalted = visibility.nodes.some((n) => n.level === VisibilityLevel.HALTED);
    findingKind = isHalted ? FindingKind.HALTED : FindingKind.UNKNOWN;
    reason = isHalted
      ? `Halted visibility path at ${visibility.frontier}`
      : `Unknown edge at ${visibility.frontier} — do not interpolate across UNKNOWN`;
  }

  const findingCanonical = {
    finding_id: crypto.randomUUID(),
    observation_id: observationId,
    scope: 'cek_observation',
    visibility: findingKind,
    reason,
    frontier: visibility.frontier,
    evidence_reference: evidenceRef,
    finding_version: 'cek-finding-1.0-experimental' as const
  };

  const finding: CEKFindingRecord = {
    ...findingCanonical,
    content_hash: sha256Canonical(findingCanonical),
    created_at: Date.now(),
    is_authoritative: false,
    permits_execution: false
  };

  const replay = replayCEKMeasurement(measurement);

  return { observation, finding, replay };
}

export function replayCEKMeasurement(original: CEKMeasurementRecord): CEKReplayResult {
  const recomputed = createMeasurement({
    vector: original.vector,
    target: original.target,
    weights: original.weights,
    measurement_id: original.measurement_id
  });

  const match =
    recomputed.content_hash === original.content_hash &&
    Math.abs(recomputed.distance - original.distance) < 1e-12 &&
    recomputed.classification === original.classification;

  return {
    original_hash: original.content_hash,
    replay_hash: recomputed.content_hash,
    match,
    original_distance: original.distance,
    replay_distance: recomputed.distance,
    original_classification: original.classification,
    replay_classification: recomputed.classification,
    authority_established: false
  };
}
