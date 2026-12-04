import { AuthorityHalt } from '../kernel/ExecutionIntegrity.ts';

/**
 * SMS Adapter Boundary (Sovereign Mesh System)
 *
 * STATUS: CONTRACT / TEST DOUBLE
 * REPOSITORY STATUS: BLOCKED. Original target 'https://github.com/Kelronmos/SMS' returned HTTP 404.
 * No original repository source could be recovered.
 * This adapter is explicitly a CONTRACT DOUBLE and must not be represented as original source.
 *
 * ARCHITECTURAL INVARIANTS:
 * - "SMS DOES NOT GRANT AUTHORITY"
 * - "CAPABILITY ≠ PERMISSION"
 * - Network presence, peer health, or mesh connectivity does NOT authorize actions.
 * - All messages arriving from SMS peers are classified as DATA, requiring full evidence attestation,
 *   admission, and human governing permits before execution.
 */

export interface MeshNodeDescriptor {
  nodeId: string;
  meshAddress: string;
  isReachable: boolean;
  latencyMs: number;
  lastHeartbeat: number;
}

export interface MeshMessageEnvelope {
  sourceNodeId: string;
  targetNodeId: string;
  payload: Record<string, unknown>;
  hopCount: number;
  timestamp: number;
}

export class SMSAdapter {
  private static _instance: SMSAdapter;
  private knownNodes: Map<string, MeshNodeDescriptor> = new Map();

  constructor() {
    if (SMSAdapter._instance) {
      return SMSAdapter._instance;
    }
    SMSAdapter._instance = this;

    // Seed test double nodes
    this.knownNodes.set('node-botswana-edge-01', {
      nodeId: 'node-botswana-edge-01',
      meshAddress: 'sms://bw-edge-01.mesh.local',
      isReachable: true,
      latencyMs: 14,
      lastHeartbeat: Date.now()
    });
  }

  public static getInstance(): SMSAdapter {
    if (!SMSAdapter._instance) {
      SMSAdapter._instance = new SMSAdapter();
    }
    return SMSAdapter._instance;
  }

  public getAdapterStatus(): { status: 'CONTRACT_TEST_DOUBLE'; originalRepo: string; blocker: string } {
    return {
      status: 'CONTRACT_TEST_DOUBLE',
      originalRepo: 'https://github.com/Kelronmos/SMS',
      blocker: 'HTTP 404 Not Found on GitHub repository; local test double used.'
    };
  }

  public listMeshNodes(): MeshNodeDescriptor[] {
    return Array.from(this.knownNodes.values());
  }

  public pingNode(nodeId: string): { reachable: boolean; latencyMs: number } {
    const node = this.knownNodes.get(nodeId);
    if (!node) {
      return { reachable: false, latencyMs: -1 };
    }
    return { reachable: node.isReachable, latencyMs: node.latencyMs };
  }

  /**
   * INVARIANT: SMS network signals are raw DATA only.
   */
  public receiveMeshMessage(envelope: MeshMessageEnvelope): { layer: 'data'; payload: Record<string, unknown> } {
    return {
      layer: 'data',
      payload: envelope.payload
    };
  }

  /**
   * Fail-closed check: SMS cannot grant authority.
   */
  public grantAuthority(): never {
    throw new AuthorityHalt(
      'SMS boundary violation: SMS is a mesh communication transport and CANNOT grant authority.'
    );
  }
}

export const smsAdapter = SMSAdapter.getInstance();
