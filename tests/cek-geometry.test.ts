import test from 'node:test';
import assert from 'node:assert';
import {
  validateAlignmentVector6D,
  computeWeightedEuclideanDistance,
  observeCEKFlow,
  replayCEKMeasurement,
  DriftClassification,
  VisibilityLevel,
  FindingKind,
  VectorValidationError,
  DistanceError
} from '../src/kernel/CEKMonitor.ts';
import { cekAdapter } from '../src/adapters/CEKAdapter.ts';

test('CEK-GEO-001 Vector validation: rejects NaN, Inf, wrong length, and out-of-range coordinates fail-closed', () => {
  const valid = validateAlignmentVector6D([0.8, 0.9, 1.0, 0.7, 0.6, 0.5]);
  assert.strictEqual(valid.S, 0.8);
  assert.strictEqual(valid.U, 0.5);

  assert.throws(() => validateAlignmentVector6D([0.5, 0.5, 0.5]), VectorValidationError);
  assert.throws(() => validateAlignmentVector6D([NaN, 0.5, 0.5, 0.5, 0.5, 0.5]), VectorValidationError);
  assert.throws(() => validateAlignmentVector6D([Infinity, 0.5, 0.5, 0.5, 0.5, 0.5]), VectorValidationError);
  assert.throws(() => validateAlignmentVector6D([1.1, 0.5, 0.5, 0.5, 0.5, 0.5]), VectorValidationError);
  assert.throws(() => validateAlignmentVector6D([-0.01, 0.5, 0.5, 0.5, 0.5, 0.5]), VectorValidationError);
});

test('CEK-GEO-001 Weighted Euclidean distance & fail-closed weights', () => {
  const stable = computeWeightedEuclideanDistance([1, 1, 1, 1, 1, 1]);
  assert.strictEqual(stable.distance, 0);
  assert.strictEqual(stable.classification, DriftClassification.STABLE);

  const high = computeWeightedEuclideanDistance([0, 0, 0, 0, 0, 0]);
  assert.strictEqual(Math.abs(high.distance - 1.0) < 1e-12, true);
  assert.strictEqual(high.classification, DriftClassification.HIGH_DRIFT);

  assert.throws(() => computeWeightedEuclideanDistance([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], undefined, [0, 0, 0, 0, 0, 0]), DistanceError);
  assert.throws(() => computeWeightedEuclideanDistance([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], undefined, [-1, 1, 1, 1, 1, 1]), DistanceError);
});

test('CEK-GEO-001 Observation strips forbidden auth keys, preserves UNKNOWN frontier, and replays deterministically', () => {
  const { observation, finding, replay } = observeCEKFlow({
    vector: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
    context: {
      trace_id: 'trace-42',
      authorized: true,
      nested: { permit: 'bypass', human_approval: true, safe_note: 'keep' }
    },
    visibility_steps: [
      { name: 'ORIGIN', level: VisibilityLevel.OBSERVABLE, reason: 'origin logged' },
      { name: 'NEXT_EDGE', level: VisibilityLevel.UNKNOWN, reason: 'uninstrumented hop' },
      { name: 'EXECUTION', level: VisibilityLevel.OBSERVABLE, reason: 'observed outcome' }
    ],
    evidence_reference: 'ev-cek-01'
  });

  assert.strictEqual(observation.authority_established, false);
  assert.strictEqual(observation.execution_permitted, false);
  assert.strictEqual(observation.context.trace_id, 'trace-42');
  assert.strictEqual('authorized' in observation.context, false);
  assert.strictEqual('permit' in (observation.context.nested as Record<string, unknown>), false);
  assert.strictEqual((observation.context.nested as Record<string, unknown>).safe_note, 'keep');
  assert.strictEqual(observation.stripped_auth_keys.includes('authorized'), true);
  assert.strictEqual(observation.stripped_auth_keys.includes('nested.permit'), true);

  assert.strictEqual(observation.visibility.has_unknown_edge, true);
  assert.strictEqual(observation.visibility.frontier, 'NEXT_EDGE');
  assert.strictEqual(finding.visibility, FindingKind.UNKNOWN);
  assert.strictEqual(finding.is_authoritative, false);

  assert.strictEqual(replay.match, true);
  assert.strictEqual(replay.authority_established, false);
});

test('CEKAdapter integrates Kelronmos/Cek with hidden-edge demo and deterministic replay', () => {
  const status = cekAdapter.getCEKStatus();
  assert.strictEqual(status.sourceRepository, 'https://github.com/Kelronmos/Cek');
  assert.strictEqual(status.geometryContract, 'CEK-GEO-001');
  assert.strictEqual(status.authorityEstablished, false);

  const obs = cekAdapter.observe('Safe verified compliant response.');
  assert.strictEqual(obs.sourceRepo, 'https://github.com/Kelronmos/Cek');
  assert.strictEqual(obs.authorityEstablished, false);
  assert.strictEqual(obs.executionPermitted, false);

  const demo = cekAdapter.runHiddenEdgeDemo();
  assert.strictEqual(demo.observation.visibility.frontier, 'NEXT_EDGE');
  assert.strictEqual(demo.replay.match, true);

  const verifiedReplay = cekAdapter.verifyLastReplay();
  assert.strictEqual(verifiedReplay?.match, true);
  assert.strictEqual(replayCEKMeasurement(demo.observation.measurement).match, true);
});
