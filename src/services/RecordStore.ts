import { cryptoSignature } from './CryptoSignature.ts';
import { type TestRecord, testRunner } from './TestRunner.ts';

/**
 * SWI Record Store and Immutable Evidence Manager
 *
 * INVARIANTS:
 * - Original execution evidence is IMMUTABLE.
 * - Annotations and user corrections create distinct, versioned parent-child records.
 * - Editing annotations never modifies the original SHA-256 digest or Ed25519 signature.
 */

export interface RecordAnnotation {
  edit_id: string;
  parent_record_id: string;
  editor_identity: string;
  edit_timestamp_utc: string;
  notes: string;
  tags: string[];
  reason_for_change: string;
  annotation_sha256: string;
  signed: boolean;
}

export interface VersionedRecordView {
  original_record: TestRecord;
  annotations: RecordAnnotation[];
  integrity: {
    original_digest_valid: boolean;
    signature_valid: boolean;
    computed_digest: string;
  };
}

export class RecordStoreService {
  private static _instance: RecordStoreService;
  private annotations: Map<string, RecordAnnotation[]> = new Map();

  constructor() {
    if (RecordStoreService._instance) {
      return RecordStoreService._instance;
    }
    RecordStoreService._instance = this;
  }

  public static getInstance(): RecordStoreService {
    if (!RecordStoreService._instance) {
      RecordStoreService._instance = new RecordStoreService();
    }
    return RecordStoreService._instance;
  }

  /**
   * Adds an annotation to an existing test record.
   * Does NOT alter the original record.
   */
  public addAnnotation(
    parentRecordId: string,
    editorIdentity: string,
    notes: string,
    tags: string[] = [],
    reason: string = 'Human review annotation'
  ): RecordAnnotation {
    const original = testRunner.getRecord(parentRecordId);
    if (!original) {
      throw new Error(`Parent test record '${parentRecordId}' not found`);
    }

    if (!editorIdentity || editorIdentity.trim().length === 0) {
      throw new Error('Editor identity is required for audit trail');
    }

    const editId = `edit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const editPayload = {
      editId,
      parentRecordId,
      editorIdentity,
      notes,
      tags,
      reason
    };
    const annotationSha256 = cryptoSignature.sha256(JSON.stringify(editPayload));

    const annotation: RecordAnnotation = {
      edit_id: editId,
      parent_record_id: parentRecordId,
      editor_identity: editorIdentity,
      edit_timestamp_utc: new Date().toISOString(),
      notes,
      tags,
      reason_for_change: reason,
      annotation_sha256: annotationSha256,
      signed: false
    };

    const existing = this.annotations.get(parentRecordId) || [];
    existing.push(annotation);
    this.annotations.set(parentRecordId, existing);

    return annotation;
  }

  public getAnnotations(parentRecordId: string): RecordAnnotation[] {
    return [...(this.annotations.get(parentRecordId) || [])];
  }

  /**
   * Retrieves a full versioned view of a test record with verification status.
   */
  public getVersionedRecord(recordId: string): VersionedRecordView | undefined {
    const record = testRunner.getRecord(recordId);
    if (!record) return undefined;

    // Verify original digest
    const computedDigest = cryptoSignature.computeRecordDigest(record as unknown as Record<string, unknown>);
    const originalDigestValid = computedDigest === record.record_integrity.canonical_digest;

    // Verify signature if present
    let signatureValid = false;
    if (record.signature_metadata) {
      const sigCheck = cryptoSignature.verifySignature(
        record.record_integrity.canonical_digest,
        record.signature_metadata.signature,
        record.signature_metadata.public_key_pem,
        record.signature_metadata.key_id
      );
      signatureValid = sigCheck.verified;
    }

    return {
      original_record: record,
      annotations: this.getAnnotations(recordId),
      integrity: {
        original_digest_valid: originalDigestValid,
        signature_valid: signatureValid,
        computed_digest: computedDigest
      }
    };
  }

  public listAllVersionedRecords(): VersionedRecordView[] {
    return testRunner.listRecords().map(rec => this.getVersionedRecord(rec.record_id)!);
  }

  public reset(): void {
    this.annotations.clear();
  }
}

export const recordStore = RecordStoreService.getInstance();
