import crypto from 'crypto';

/**
 * SWI Cryptographic Integrity and Digital Signature Module
 *
 * Implements:
 * 1. Deterministic canonical serialization (RFC-8785 inspired)
 * 2. SHA-256 byte-accurate artifact hashing
 * 3. Ed25519 digital signing and verification
 * 4. Strict separation of:
 *    - Content digest (proves byte match)
 *    - Digital signature (proves key match)
 *    - Key trust status (proves key validity)
 *    - Test outcome (proves execution result)
 *    - SWI authorization (requires governing permit; never inferred from hash or signature)
 */

export interface CanonicalSerializationOptions {
  excludeKeys?: string[];
}

export interface KeyPairDescriptor {
  publicKeyPem: string;
  privateKeyPem?: string;
  keyId: string;
  algorithm: 'Ed25519';
  createdAtUtc: string;
}

export interface SignatureVerificationResult {
  verified: boolean;
  algorithm: string;
  contentDigest: string;
  keyId: string;
  publicKeyThumbprint: string;
  error?: string;
}

export class CryptoSignatureService {
  private static _instance: CryptoSignatureService;
  private systemKeyPair: KeyPairDescriptor;

  constructor() {
    if (CryptoSignatureService._instance) {
      return CryptoSignatureService._instance;
    }
    CryptoSignatureService._instance = this;
    this.systemKeyPair = this.generateEd25519KeyPair('swi-test-authority-01');
  }

  public static getInstance(): CryptoSignatureService {
    if (!CryptoSignatureService._instance) {
      CryptoSignatureService._instance = new CryptoSignatureService();
    }
    return CryptoSignatureService._instance;
  }

  /**
   * Deterministic JSON Canonicalization:
   * - Alphabetical sorting of object keys
   * - Strict handling of nulls, booleans, and numbers
   * - Excludes designated self-referential keys (e.g. record_integrity, signature_metadata)
   */
  public canonicalize(value: unknown, excludeKeys: string[] = ['record_integrity', 'signature_metadata']): string {
    return this.serializeCanonical(value, new Set(excludeKeys));
  }

  private serializeCanonical(value: unknown, excludeKeys: Set<string>): string {
    if (value === null || value === undefined) {
      return 'null';
    }

    if (typeof value === 'boolean' || typeof value === 'number') {
      return JSON.stringify(value);
    }

    if (typeof value === 'string') {
      return JSON.stringify(value);
    }

    if (Array.isArray(value)) {
      const items = value.map(item => this.serializeCanonical(item, excludeKeys));
      return `[${items.join(',')}]`;
    }

    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const sortedKeys = Object.keys(obj)
        .filter(k => !excludeKeys.has(k))
        .sort();

      const pairs = sortedKeys.map(key => {
        const valStr = this.serializeCanonical(obj[key], excludeKeys);
        return `${JSON.stringify(key)}:${valStr}`;
      });

      return `{${pairs.join(',')}}`;
    }

    return JSON.stringify(String(value));
  }

  /**
   * Computes SHA-256 digest over exact bytes or canonical string.
   */
  public sha256(data: string | Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Computes canonical record digest, excluding self-referential signature/integrity fields.
   */
  public computeRecordDigest(record: Record<string, unknown>): string {
    const canonical = this.canonicalize(record);
    return this.sha256(canonical);
  }

  /**
   * Generates a new Ed25519 keypair for signing test evidence.
   */
  public generateEd25519KeyPair(keyId: string): KeyPairDescriptor {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    return {
      publicKeyPem: publicKey,
      privateKeyPem: privateKey,
      keyId,
      algorithm: 'Ed25519',
      createdAtUtc: new Date().toISOString()
    };
  }

  public getSystemPublicKey(): KeyPairDescriptor {
    return {
      publicKeyPem: this.systemKeyPair.publicKeyPem,
      keyId: this.systemKeyPair.keyId,
      algorithm: 'Ed25519',
      createdAtUtc: this.systemKeyPair.createdAtUtc
    };
  }

  /**
   * Signs a canonical digest using Ed25519.
   */
  public signCanonicalDigest(
    canonicalDigest: string,
    keyPair: KeyPairDescriptor = this.systemKeyPair
  ): { signature: string; keyId: string; algorithm: string; publicKeyPem: string } {
    if (!keyPair.privateKeyPem) {
      throw new Error('Private key is required to sign evidence');
    }

    // In ed25519 in Node, crypto.sign with null algorithm:
    const signature = crypto.sign(null, Buffer.from(canonicalDigest, 'utf-8'), keyPair.privateKeyPem).toString('base64');

    return {
      signature,
      keyId: keyPair.keyId,
      algorithm: 'Ed25519',
      publicKeyPem: keyPair.publicKeyPem
    };
  }

  /**
   * Verifies an Ed25519 signature against the canonical content digest and public key.
   */
  public verifySignature(
    canonicalDigest: string,
    signatureBase64: string,
    publicKeyPem: string,
    keyId: string
  ): SignatureVerificationResult {
    const thumbprint = this.sha256(publicKeyPem);

    try {
      const verified = crypto.verify(
        null,
        Buffer.from(canonicalDigest, 'utf-8'),
        publicKeyPem,
        Buffer.from(signatureBase64, 'base64')
      );

      return {
        verified,
        algorithm: 'Ed25519',
        contentDigest: canonicalDigest,
        keyId,
        publicKeyThumbprint: thumbprint,
        error: verified ? undefined : 'Signature verification failed (digest mismatch or tampered payload)'
      };
    } catch (err: any) {
      return {
        verified: false,
        algorithm: 'Ed25519',
        contentDigest: canonicalDigest,
        keyId,
        publicKeyThumbprint: thumbprint,
        error: `Cryptographic error during verification: ${err.message}`
      };
    }
  }
}

export const cryptoSignature = CryptoSignatureService.getInstance();
