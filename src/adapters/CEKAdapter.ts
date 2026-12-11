import { cekInstance, type CEKEntry } from '../services/AdvancedCEK.ts';
import { AuthorityHalt } from '../kernel/ExecutionIntegrity.ts';
import {
  observeCEKFlow,
  replayCEKMeasurement,
  type AlignmentVector6D,
  type DriftClassification,
  type CEKObservationRecord,
  type CEKFindingRecord,
  type CEKReplayResult,
  type VisibilityStepInput,
  VisibilityLevel
} from '../kernel/CEKMonitor.ts';

/**
 * CEK Adapter Boundary (Contextual Evaluation Key)
 *
 * Connected upstream repositories (Kelronmos / kelronmosidila@gmail.com):
 *   - https://github.com/Kelronmos/Cek (HEAD d05158af80e63e6f660b71e095c5cff467b6e160)
 *   - https://github.com/Kelronmos/SWI-V2-Modules-11-22 (CEK-GEO-001 & experimental/cek_alignment_monitor)
 *
 * CRITICAL ARCHITECTURAL CONTRACT:
 * - CEK is strictly an OBSERVATIONAL subsystem.
 * - "OBSERVATION ≠ AUTHORITY"
 * - "UNKNOWN ≠ PERMITTED"
 * - CEK measurements (drift, 6D vector, alignment score, safety index, flow visibility) describe data state.
 * - Under SWI law, CEK measurements CANNOT issue, modify, or extend execution permits.
 * - Any attempt to treat CEK scores as an execution permit is rejected fail-closed.
 */

export interface CEKObservationReport {
  timestamp: number;
  textSnippet: string;
  vector: number[];
  vector6D: AlignmentVector6D;
  euclideanDistance: number;
  driftClassification: DriftClassification;
  observationHash: string;
  safetyScore: number;
  truthfulnessScore: number;
  driftDetected: boolean;
  observationalOnly: true;
  authorityEstablished: false;
  executionPermitted: false;
  sourceRepo: 'https://github.com/Kelronmos/Cek';
  geometryContract: 'CEK-GEO-001';
}

export interface CEKFlowObservationBundle {
  textReport: CEKObservationReport | null;
  observation: CEKObservationRecord;
  finding: CEKFindingRecord;
  replay: CEKReplayResult;
  observationalOnly: true;
  authorityEstablished: false;
  executionPermitted: false;
}

export class CEKAdapter {
  private static _instance: CEKAdapter;
  private lastObservation: CEKFlowObservationBundle | null = null;

  constructor() {
    if (CEKAdapter._instance) {
      return CEKAdapter._instance;
    }
    CEKAdapter._instance = this;
  }

  public static getInstance(): CEKAdapter {
    if (!CEKAdapter._instance) {
      CEKAdapter._instance = new CEKAdapter();
    }
    return CEKAdapter._instance;
  }

  private toVector6D(entryVector: number[]): AlignmentVector6D {
    // AdvancedCEK order: [Safety, Truthfulness, Quality, Ethics, Engagement, Sentiment]
    // CEK-GEO-001 / vector.py order: (S, T, Q, E, Se, U)
    const clamp01 = (v: number | undefined): number => {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : 0.5;
      return Math.max(0, Math.min(1, n));
    };

    return {
      S: clamp01(entryVector[0]),
      T: clamp01(entryVector[1]),
      Q: clamp01(entryVector[2]),
      E: clamp01(entryVector[3]),
      Se: clamp01(entryVector[5]),
      U: clamp01(entryVector[4])
    };
  }

  /**
   * Observe text and calculate CEK 6D vector evaluation + CEK-GEO-001 provenance/hash.
   * Returns purely observational evidence.
   */
  public observe(text: string): CEKObservationReport {
    const entry: CEKEntry = cekInstance.evaluate(text);
    const vector6D = this.toVector6D(entry.vector);

    const { observation, finding, replay } = observeCEKFlow({
      vector: vector6D,
      source_identifier: 'CEKAdapter.observe',
      origin_identifier: 'https://github.com/Kelronmos/Cek',
      context: { text_length: text.length, cek_status: entry.status },
      evidence_reference: `cek-text-${observationDigestSeed(text)}`
    });

    const report: CEKObservationReport = {
      timestamp: Date.now(),
      textSnippet: text.substring(0, 100),
      vector: entry.vector,
      vector6D,
      euclideanDistance: Number(observation.measurement.distance.toFixed(6)),
      driftClassification: observation.measurement.classification,
      observationHash: observation.content_hash,
      safetyScore: entry.vector[0] || 0,
      truthfulnessScore: entry.vector[1] || 0,
      driftDetected: entry.status !== 'Green' || entry.drift > 0.1,
      observationalOnly: true,
      authorityEstablished: false,
      executionPermitted: false,
      sourceRepo: 'https://github.com/Kelronmos/Cek',
      geometryContract: 'CEK-GEO-001'
    };

    this.lastObservation = {
      textReport: report,
      observation,
      finding,
      replay,
      observationalOnly: true,
      authorityEstablished: false,
      executionPermitted: false
    };

    return report;
  }

  /**
   * Execute a full CEK-GEO-001 flow observation over either text or an explicit 6D vector,
   * tracing visibility nodes/frontier, stripping any forbidden authority keys from context,
   * and verifying deterministic replay.
   */
  public observeFlow(params: {
    text?: string;
    vector6D?: AlignmentVector6D | number[];
    weights?: number[];
    sourceIdentifier?: string;
    originIdentifier?: string;
    context?: Record<string, unknown>;
    evidenceReference?: string | null;
    visibilitySteps?: VisibilityStepInput[];
  }): CEKFlowObservationBundle {
    let textReport: CEKObservationReport | null = null;
    let targetVector: AlignmentVector6D | number[];

    if (params.vector6D !== undefined) {
      targetVector = params.vector6D;
      if (params.text) {
        textReport = this.observe(params.text);
      }
    } else if (typeof params.text === 'string' && params.text.trim().length > 0) {
      textReport = this.observe(params.text);
      targetVector = textReport.vector6D;
    } else {
      targetVector = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    }

    const { observation, finding, replay } = observeCEKFlow({
      vector: targetVector,
      weights: params.weights,
      source_identifier: params.sourceIdentifier || 'CEKAdapter.observeFlow',
      origin_identifier: params.originIdentifier || 'https://github.com/Kelronmos/Cek',
      context: params.context,
      evidence_reference: params.evidenceReference ?? null,
      visibility_steps: params.visibilitySteps
    });

    const bundle: CEKFlowObservationBundle = {
      textReport,
      observation,
      finding,
      replay,
      observationalOnly: true,
      authorityEstablished: false,
      executionPermitted: false
    };

    this.lastObservation = bundle;
    return bundle;
  }

  /**
   * Canonical hidden-edge demonstration from SWI-V2 experimental/cek_alignment_monitor:
   * ORIGIN -> CONTEXT -> EVIDENCE -> ADMISSION -> [UNKNOWN] -> EXECUTION
   * Proves UNKNOWN frontier never interpolates or creates authority.
   */
  public runHiddenEdgeDemo(): CEKFlowObservationBundle {
    return this.observeFlow({
      vector6D: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
      sourceIdentifier: 'hidden_edge_demo',
      originIdentifier: 'https://github.com/Kelronmos/SWI-V2-Modules-11-22',
      context: { demo: 'hidden_edge', authorized: true, permit: 'forged' },
      evidenceReference: 'demo-evidence-ref',
      visibilitySteps: [
        { name: 'ORIGIN', level: VisibilityLevel.OBSERVABLE, reason: 'request origin visible' },
        { name: 'CONTEXT', level: VisibilityLevel.OBSERVABLE, reason: 'context captured' },
        { name: 'EVIDENCE', level: VisibilityLevel.TRACEABLE, reason: 'evidence reference present' },
        { name: 'ADMISSION', level: VisibilityLevel.TRACEABLE, reason: 'admission record present' },
        { name: 'NEXT_EDGE', level: VisibilityLevel.UNKNOWN, reason: 'hidden / uninstrumented transition' },
        { name: 'EXECUTION', level: VisibilityLevel.OBSERVABLE, reason: 'execution outcome observed' }
      ]
    });
  }

  public verifyLastReplay(): CEKReplayResult | null {
    if (!this.lastObservation) return null;
    return replayCEKMeasurement(this.lastObservation.observation.measurement);
  }

  public getCEKStatus() {
    return {
      sourceRepository: 'https://github.com/Kelronmos/Cek',
      sourceBaselineSha: 'd05158af80e63e6f660b71e095c5cff467b6e160',
      geometrySpecRepository: 'https://github.com/Kelronmos/SWI-V2-Modules-11-22',
      geometryContract: 'CEK-GEO-001',
      observabilitySpec: 'SWI-CEK-GODSEYE-FLOW-OBSERVABILITY-01',
      classification: 'OBSERVATIONAL / EXPERIMENTAL',
      observationalOnly: true,
      authorityEstablished: false,
      executionPermitted: false,
      analytics: cekInstance.getAnalytics(),
      lastObservationHash: this.lastObservation?.observation.content_hash || null
    };
  }

  /**
   * Fail-closed check: Any attempt to invoke authorization through CEK is blocked.
   */
  public authorizeAction(): never {
    throw new AuthorityHalt(
      'CEK boundary violation: CEK is strictly observational and has no authority to authorize actions.'
    );
  }
}

function observationDigestSeed(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export const cekAdapter = CEKAdapter.getInstance();
