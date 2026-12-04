import { microkernel, ModuleState, type ModuleManifest } from '../kernel/Microkernel.ts';
import {
  executionIntegrity,
  AuthorityLayer,
  type RawDataEnvelope,
  type EvidenceArtifact,
  type AdmittedContext,
  type GoverningPermit,
  type ExecutionResult,
  type HumanSigner
} from '../kernel/ExecutionIntegrity.ts';
import { cekAdapter } from './CEKAdapter.ts';
import { smsAdapter } from './SMSAdapter.ts';
import { swiV2Connector } from './SWIV2Connector.ts';

/**
 * SWI Master Adapter
 * Coordinates Microkernel, Execution Integrity, CEK observability, and SMS transport.
 * Enforces fail-closed human authority gating.
 */

export interface SWIStatusReport {
  timestamp: number;
  microkernelState: {
    totalModules: number;
    admittedModules: number;
    modules: Array<{ id: string; state: ModuleState }>;
  };
  observability: {
    cekActive: boolean;
    observationalOnly: true;
    cekSourceRepo?: string;
    geometryContract?: string;
  };
  meshTransport: {
    status: string;
    nodesCount: number;
  };
  integrityGate: {
    activeInvariants: string[];
    ledgerCount: number;
  };
  swiV2Connection: {
    repositoryUrl: string;
    branch: string;
    baselineSha: string;
    connectionStatus: string;
    governingFormula: string;
    productionAuthorized: false;
  };
}

export class SWIAdapter {
  private static _instance: SWIAdapter;

  constructor() {
    if (SWIAdapter._instance) {
      return SWIAdapter._instance;
    }
    SWIAdapter._instance = this;
    this.bootstrapStandardModules();
  }

  public static getInstance(): SWIAdapter {
    if (!SWIAdapter._instance) {
      SWIAdapter._instance = new SWIAdapter();
    }
    return SWIAdapter._instance;
  }

  /**
   * Bootstraps the core SWI architectural modules into the Microkernel.
   */
  private bootstrapStandardModules(): void {
    const modules: ModuleManifest[] = [
      {
        id: 'module-00-trainer',
        name: 'Formation Path & Training Baseline',
        version: '4.7.0',
        fingerprint: '0x470000a1b2c3',
        capabilities: ['baseline-training', 'formation-path'],
        dependencies: []
      },
      {
        id: 'module-05-redaction',
        name: 'Kernel Redaction & PII Guard',
        version: '4.7.0',
        fingerprint: '0x470500d4e5f6',
        capabilities: ['redaction', 'pii-mask'],
        dependencies: ['module-00-trainer']
      },
      {
        id: 'module-08-access-auth',
        name: 'Execution Integrity & Access Authority Gate',
        version: '4.7.0',
        fingerprint: '0x4708007a8b9c',
        capabilities: ['authority-boundary', 'governing-permit-validation'],
        dependencies: ['module-05-redaction']
      },
      {
        id: 'module-11-continuity-lock',
        name: 'Continuity Lock & Replay Guard',
        version: '4.7.0',
        fingerprint: '0x4711001f2e3d',
        capabilities: ['replay-prevention', 'cryptographic-seal'],
        dependencies: ['module-08-access-auth']
      }
    ];

    for (const mod of modules) {
      try {
        microkernel.registerModule(mod);
        microkernel.loadModule(mod.id);
        microkernel.verifyModule(mod.id, mod.fingerprint);
        microkernel.admitModule(mod.id);
      } catch {
        // Module might already be registered in test loops
      }
    }
  }

  public getSystemStatus(): SWIStatusReport {
    const modules = microkernel.listModules();
    const admitted = modules.filter(m => m.state === ModuleState.ADMITTED).length;

    return {
      timestamp: Date.now(),
      microkernelState: {
        totalModules: modules.length,
        admittedModules: admitted,
        modules: modules.map(m => ({ id: m.manifest.id, state: m.state }))
      },
      observability: {
        cekActive: true,
        observationalOnly: true,
        cekSourceRepo: 'https://github.com/Kelronmos/Cek',
        geometryContract: 'CEK-GEO-001'
      },
      meshTransport: {
        status: smsAdapter.getAdapterStatus().status,
        nodesCount: smsAdapter.listMeshNodes().length
      },
      integrityGate: {
        activeInvariants: [
          'DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION',
          'OBSERVATION ≠ AUTHORITY',
          'CAPABILITY ≠ PERMISSION',
          'INSTRUCTION ≠ AUTHORIZATION',
          'PASS(t0) ≠ AUTHORIZATION(t1)',
          'MATCH ≠ PERMIT ≠ EXECUTE',
          'UNKNOWN ≠ FALSE'
        ],
        ledgerCount: executionIntegrity.getAuditLedger().length
      },
      swiV2Connection: {
        repositoryUrl: swiV2Connector.getStatus().repository.url,
        branch: swiV2Connector.getStatus().repository.branch,
        baselineSha: swiV2Connector.getStatus().repository.verifiedHeadSha,
        connectionStatus: swiV2Connector.getStatus().sync.connectionStatus,
        governingFormula: swiV2Connector.getStatus().governingFormula,
        productionAuthorized: false
      }
    };
  }

  /**
   * Complete verified passage from Document upload through to Human Authorization and Action.
   */
  public processDocumentGate(
    documentData: { filename: string; text: string; size: number },
    signers?: HumanSigner[],
    executeActionName?: string
  ): {
    data: RawDataEnvelope;
    evidence: EvidenceArtifact;
    admitted: AdmittedContext;
    permit?: GoverningPermit;
    actionResult?: ExecutionResult;
  } {
    // Stage 1: Receive raw DATA (scans for synthetic authority escalation)
    const data = executionIntegrity.receiveData(
      {
        filename: documentData.filename,
        textSnippet: documentData.text.substring(0, 500),
        size: documentData.size
      },
      'DocumentGateUpload'
    );

    // Stage 2: Observe with CEK (observational only) and build EVIDENCE
    const observation = cekAdapter.observe(documentData.text);
    const evidence = executionIntegrity.buildEvidence(data, {
      cekScores: observation.vector,
      driftDetected: observation.driftDetected
    });

    // Stage 3: ADMIT context to processing pipeline
    const admitted = executionIntegrity.admitToPipeline(evidence, 'DocumentReviewPipeline');

    // Stage 4: If human signers provided, issue AUTHORIZATION permit
    let permit: GoverningPermit | undefined;
    let actionResult: ExecutionResult | undefined;

    if (signers && signers.length > 0) {
      permit = executionIntegrity.issuePermit(
        admitted,
        executeActionName ? [executeActionName] : ['APPROVE_DOCUMENT'],
        signers,
        30000 // 30 second validity
      );

      // Stage 5: If action requested, execute within permit
      if (executeActionName) {
        actionResult = executionIntegrity.executeAction(permit, executeActionName);
      }
    }

    return {
      data,
      evidence,
      admitted,
      permit,
      actionResult
    };
  }
}

export const swiAdapter = SWIAdapter.getInstance();
