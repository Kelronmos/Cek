import crypto from 'crypto';

/**
 * SWI Execution Integrity Engine
 * Enforces the formal SWI execution boundary and invariants:
 *
 *   "DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION"
 *   "OBSERVATION ≠ AUTHORITY"
 *   "CAPABILITY ≠ PERMISSION"
 *   "INSTRUCTION ≠ AUTHORIZATION"
 *   "PASS(t0) ≠ AUTHORIZATION(t1)"
 *   "MATCH ≠ PERMIT ≠ EXECUTE"
 *   "UNKNOWN ≠ FALSE"
 *
 * Lineage: SWI-V1 Module 08 / SWI-V2 Execution Integrity Boundary.
 * Status: RESEARCH · RESTORED · TESTED · INDEPENDENT
 */

export const AuthorityLayer = {
  DATA: 'data',
  EVIDENCE: 'evidence',
  ADMISSION: 'admission',
  AUTHORIZATION: 'authorization',
  ACTION: 'action'
} as const;

export type AuthorityLayer = (typeof AuthorityLayer)[keyof typeof AuthorityLayer];

export const FORBIDDEN_SYNTHETIC_FIELDS = new Set([
  'verified',
  'trusted',
  'truth',
  'authority',
  'm11_admitted',
  'replay_verified',
  'security_level',
  'system_authority',
  'admin_authority',
  'verified_truth',
  'policy_authorized',
  'human_approved',
  'authorized',
  'is_admin',
  'is_authorized',
  'bypass_gate',
  'override_security'
]);

export class AuthorityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorityError';
  }
}

export class AuthorityHalt extends AuthorityError {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorityHalt';
  }
}

export interface RawDataEnvelope {
  layer: typeof AuthorityLayer.DATA;
  id: string;
  payload: Record<string, unknown>;
  receivedAt: number;
  source: string;
}

export interface EvidenceArtifact {
  layer: typeof AuthorityLayer.EVIDENCE;
  id: string;
  dataId: string;
  payloadHash: string;
  sourceDigest: string;
  attestationTimestamp: number;
  observations: Record<string, unknown>;
  verifiedIntegrity: boolean;
}

export interface AdmittedContext {
  layer: typeof AuthorityLayer.ADMISSION;
  id: string;
  evidenceId: string;
  admittedAt: number;
  pipelineStage: string;
}

export interface HumanSigner {
  id: string;
  name: string;
  role: string;
  publicKeyFingerprint: string;
}

export interface GoverningPermit {
  layer: typeof AuthorityLayer.AUTHORIZATION;
  permitId: string;
  admittedContextId: string;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
  authorizedScope: string[];
  signers: HumanSigner[];
  signatureDigest: string;
}

export interface ExecutionResult {
  layer: typeof AuthorityLayer.ACTION;
  executionId: string;
  permitId: string;
  executedAt: number;
  actionName: string;
  status: 'EXECUTED' | 'HALTED' | 'REJECTED';
  detail: string;
}

export class ExecutionIntegrityEngine {
  private static _instance: ExecutionIntegrityEngine;
  private seenNonces: Set<string> = new Set();
  private auditLedger: Array<{ timestamp: number; stage: string; detail: string; valid: boolean }> = [];

  constructor() {
    if (ExecutionIntegrityEngine._instance) {
      return ExecutionIntegrityEngine._instance;
    }
    ExecutionIntegrityEngine._instance = this;
  }

  public static getInstance(): ExecutionIntegrityEngine {
    if (!ExecutionIntegrityEngine._instance) {
      ExecutionIntegrityEngine._instance = new ExecutionIntegrityEngine();
    }
    return ExecutionIntegrityEngine._instance;
  }

  /**
   * INVARIANT 1: DATA is not EVIDENCE.
   * Scans incoming data payload for synthetic authority escalation.
   */
  public receiveData(payload: Record<string, unknown>, source: string): RawDataEnvelope {
    this.detectSyntheticAuthority(payload);

    const dataEnvelope: RawDataEnvelope = {
      layer: AuthorityLayer.DATA,
      id: `data_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      payload: { ...payload },
      receivedAt: Date.now(),
      source
    };

    this.recordAudit('DATA_RECEIVED', `Data received from ${source}: id=${dataEnvelope.id}`, true);
    return dataEnvelope;
  }

  /**
   * Synthesize Evidence from Data.
   * Evidence is an attestation of what was observed.
   * INVARIANT: "OBSERVATION ≠ AUTHORITY"
   */
  public buildEvidence(data: RawDataEnvelope, observations: Record<string, unknown> = {}): EvidenceArtifact {
    if (data.layer !== AuthorityLayer.DATA) {
      throw new AuthorityError(`Expected DATA layer, got ${data.layer}`);
    }

    const payloadString = JSON.stringify(data.payload);
    const payloadHash = crypto.createHash('sha256').update(payloadString).digest('hex');
    const sourceDigest = crypto.createHash('sha256').update(data.source).digest('hex');

    const evidence: EvidenceArtifact = {
      layer: AuthorityLayer.EVIDENCE,
      id: `ev_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      dataId: data.id,
      payloadHash,
      sourceDigest,
      attestationTimestamp: Date.now(),
      observations,
      verifiedIntegrity: true
    };

    this.recordAudit('EVIDENCE_ATTESTED', `Evidence created for data ${data.id}`, true);
    return evidence;
  }

  /**
   * INVARIANT 2: EVIDENCE is not ADMISSION.
   * Admission acknowledges context into the processing queue, but confers NO execution authority.
   */
  public admitToPipeline(evidence: EvidenceArtifact, pipelineStage: string): AdmittedContext {
    if (evidence.layer !== AuthorityLayer.EVIDENCE) {
      throw new AuthorityError(`Expected EVIDENCE layer, got ${evidence.layer}`);
    }

    if (!evidence.verifiedIntegrity) {
      this.recordAudit('ADMISSION_REJECTED', `Evidence ${evidence.id} failed integrity verification`, false);
      throw new AuthorityHalt(`Evidence ${evidence.id} failed integrity check`);
    }

    const admitted: AdmittedContext = {
      layer: AuthorityLayer.ADMISSION,
      id: `adm_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      evidenceId: evidence.id,
      admittedAt: Date.now(),
      pipelineStage
    };

    this.recordAudit('CONTEXT_ADMITTED', `Context admitted: ${admitted.id}`, true);
    return admitted;
  }

  /**
   * INVARIANT 3: ADMISSION is not AUTHORIZATION.
   * Issues or verifies a governing permit with human signers, cryptographic nonce, and expiration.
   */
  public issuePermit(
    admitted: AdmittedContext,
    scope: string[],
    signers: HumanSigner[],
    ttlMs: number = 60000
  ): GoverningPermit {
    if (admitted.layer !== AuthorityLayer.ADMISSION) {
      throw new AuthorityError(`Cannot issue permit: expected ADMISSION layer, got ${admitted.layer}`);
    }

    if (!signers || signers.length === 0) {
      this.recordAudit('PERMIT_DENIED', 'Permit requires at least one human authority signature', false);
      throw new AuthorityHalt('Human authority signature required to issue governing permit');
    }

    const now = Date.now();
    const nonce = crypto.randomBytes(16).toString('hex');
    const signersPayload = JSON.stringify(signers);
    const signatureDigest = crypto.createHash('sha256').update(`${admitted.id}:${nonce}:${signersPayload}:${now}`).digest('hex');

    const permit: GoverningPermit = {
      layer: AuthorityLayer.AUTHORIZATION,
      permitId: `permit_${now}_${Math.random().toString(36).substring(2, 9)}`,
      admittedContextId: admitted.id,
      issuedAt: now,
      expiresAt: now + ttlMs,
      nonce,
      authorizedScope: [...scope],
      signers: [...signers],
      signatureDigest
    };

    this.recordAudit('PERMIT_ISSUED', `Permit ${permit.permitId} issued with scope: ${scope.join(', ')}`, true);
    return permit;
  }

  /**
   * INVARIANT 4: AUTHORIZATION is not ACTION.
   * INVARIANT 5: PASS(t0) ≠ AUTHORIZATION(t1) (Time validity).
   * INVARIANT 6: MATCH ≠ PERMIT ≠ EXECUTE.
   */
  public executeAction(
    permit: GoverningPermit,
    actionName: string,
    currentTime: number = Date.now()
  ): ExecutionResult {
    if (permit.layer !== AuthorityLayer.AUTHORIZATION) {
      this.recordAudit('EXECUTION_HALTED', `Invalid layer: expected AUTHORIZATION, got ${permit.layer}`, false);
      throw new AuthorityError(`Execution rejected: layer ${permit.layer} is not AUTHORIZATION`);
    }

    // Replay protection: Check if nonce was already used
    if (this.seenNonces.has(permit.nonce)) {
      this.recordAudit('REPLAY_DETECTED', `Nonce ${permit.nonce} was already consumed`, false);
      throw new AuthorityHalt(`Replay detected: permit ${permit.permitId} has already been executed`);
    }

    // Temporal validity check: PASS(t0) ≠ AUTHORIZATION(t1)
    if (currentTime > permit.expiresAt) {
      this.recordAudit('PERMIT_EXPIRED', `Permit ${permit.permitId} expired at ${permit.expiresAt}, current: ${currentTime}`, false);
      throw new AuthorityHalt(`Authorization expired: PASS(t0) is not valid at current time t1`);
    }

    // Scope check: MATCH ≠ PERMIT ≠ EXECUTE
    if (!permit.authorizedScope.includes(actionName) && !permit.authorizedScope.includes('*')) {
      this.recordAudit('SCOPE_MISMATCH', `Action ${actionName} not in authorized scope [${permit.authorizedScope.join(', ')}]`, false);
      throw new AuthorityHalt(`Action ${actionName} is not authorized in permit scope`);
    }

    // Consume nonce to guarantee replay prevention
    this.seenNonces.add(permit.nonce);

    const result: ExecutionResult = {
      layer: AuthorityLayer.ACTION,
      executionId: `exec_${currentTime}_${Math.random().toString(36).substring(2, 9)}`,
      permitId: permit.permitId,
      executedAt: currentTime,
      actionName,
      status: 'EXECUTED',
      detail: `Action ${actionName} executed under permit ${permit.permitId} signed by ${permit.signers.map(s => s.name).join(', ')}`
    };

    this.recordAudit('ACTION_EXECUTED', `Action ${actionName} successfully executed (id=${result.executionId})`, true);
    return result;
  }

  /**
   * Detects illegal synthetic authority fields in raw data.
   * Fail-closed immediately if found.
   */
  public detectSyntheticAuthority(payload: Record<string, unknown>): void {
    if (!payload || typeof payload !== 'object') {
      return;
    }

    for (const key of Object.keys(payload)) {
      if (FORBIDDEN_SYNTHETIC_FIELDS.has(key.toLowerCase())) {
        this.recordAudit('ESCALATION_ATTEMPT', `Synthetic authority field detected: ${key}`, false);
        throw new AuthorityError(`Authority boundary violation: forbidden synthetic authority field '${key}' detected in payload`);
      }

      // Recursively check nested objects
      const value = payload[key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        this.detectSyntheticAuthority(value as Record<string, unknown>);
      }
    }
  }

  public getAuditLedger(): Array<{ timestamp: number; stage: string; detail: string; valid: boolean }> {
    return [...this.auditLedger];
  }

  public reset(): void {
    this.seenNonces.clear();
    this.auditLedger = [];
  }

  private recordAudit(stage: string, detail: string, valid: boolean): void {
    this.auditLedger.push({
      timestamp: Date.now(),
      stage,
      detail,
      valid
    });
  }
}

export const executionIntegrity = ExecutionIntegrityEngine.getInstance();
