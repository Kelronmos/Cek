import { type TestRecord } from './TestRunner.ts';
import { cryptoSignature, type SignatureVerificationResult } from './CryptoSignature.ts';

export interface EvidencePackageManifest {
  package_id: string;
  schema_version: '1.0.0';
  exported_at_utc: string;
  total_records: number;
  records_digest: string;
  algorithm: 'SHA-256';
  generator: string;
}

export interface CompleteEvidencePackage {
  manifest: EvidencePackageManifest;
  records: TestRecord[];
}

export interface ImportVerificationResult {
  valid: boolean;
  imported_count: number;
  tampered_count: number;
  details: Array<{
    record_id: string;
    test_id: string;
    digest_match: boolean;
    signature_check: SignatureVerificationResult | null;
    status: 'VERIFIED' | 'TAMPERED' | 'UNVERIFIED';
    is_local_execution: false;
  }>;
  summary: string;
}

export class ExportImportService {
  private static _instance: ExportImportService;

  constructor() {
    if (ExportImportService._instance) {
      return ExportImportService._instance;
    }
    ExportImportService._instance = this;
  }

  public static getInstance(): ExportImportService {
    if (!ExportImportService._instance) {
      ExportImportService._instance = new ExportImportService();
    }
    return ExportImportService._instance;
  }

  /**
   * Exports full JSON evidence package with canonical digests and signature metadata.
   */
  public exportJSON(records: TestRecord[]): CompleteEvidencePackage {
    const canonicalList = cryptoSignature.canonicalize(records);
    const recordsDigest = cryptoSignature.sha256(canonicalList);

    const manifest: EvidencePackageManifest = {
      package_id: `pkg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      schema_version: '1.0.0',
      exported_at_utc: new Date().toISOString(),
      total_records: records.length,
      records_digest: recordsDigest,
      algorithm: 'SHA-256',
      generator: 'SWI Independent Test & Evidence Engine'
    };

    return {
      manifest,
      records
    };
  }

  /**
   * Exports safe CSV, sanitizing cells against spreadsheet formula injection.
   * If a value begins with '=', '+', '-', '@', '\t', or '\r', prefix with single quote "'".
   */
  public exportCSV(records: TestRecord[]): string {
    const headers = [
      'Record ID',
      'Test ID',
      'Test Name',
      'Classification',
      'Status',
      'Exit Code',
      'Duration (ms)',
      'Started At (UTC)',
      'Canonical SHA-256',
      'Signature Status',
      'Key ID',
      'Authority Note'
    ];

    const escapeCell = (val: string | number | null | undefined): string => {
      if (val === null || val === undefined) return '""';
      let str = String(val);

      // Formula injection defense: neutralize formula triggers
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }

      // Escape quotes
      return `"${str.replace(/"/g, '""')}"`;
    };

    const rows = records.map(rec => [
      escapeCell(rec.record_id),
      escapeCell(rec.test_id),
      escapeCell(rec.test_name),
      escapeCell(rec.test_classification),
      escapeCell(rec.execution_status),
      escapeCell(rec.exit_code),
      escapeCell(rec.duration_ms),
      escapeCell(rec.started_at_utc),
      escapeCell(rec.record_integrity.canonical_digest),
      escapeCell(rec.signature_metadata ? 'SIGNED (Ed25519)' : 'NOT_SIGNED'),
      escapeCell(rec.signature_metadata?.key_id || 'NONE'),
      escapeCell(rec.authorization_status.note)
    ]);

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  }

  /**
   * Exports an offline-viewable standalone HTML report with strict HTML entity escaping.
   */
  public exportHTML(records: TestRecord[]): string {
    const escapeHTML = (str: string | number | null | undefined): string => {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };

    const tableRows = records
      .map(
        r => `
      <tr>
        <td class="font-mono">${escapeHTML(r.record_id)}</td>
        <td class="font-mono">${escapeHTML(r.test_id)}</td>
        <td>${escapeHTML(r.test_name)}</td>
        <td><span class="badge badge-classification">${escapeHTML(r.test_classification)}</span></td>
        <td><span class="badge badge-${r.execution_status.toLowerCase()}">${escapeHTML(r.execution_status)}</span></td>
        <td class="font-mono">${escapeHTML(r.duration_ms)}ms</td>
        <td class="font-mono text-xs">${escapeHTML(r.record_integrity.canonical_digest.substring(0, 16))}...</td>
        <td><span class="badge ${r.signature_metadata ? 'badge-signed' : 'badge-unsigned'}">${r.signature_metadata ? 'SIGNED (Ed25519)' : 'NOT_SIGNED'}</span></td>
      </tr>
      `
      )
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>SWI Evidence Package Verification Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #0a0a0a; color: #ededed; margin: 0; padding: 32px; }
    h1, h2, h3 { font-family: monospace; text-transform: uppercase; letter-spacing: 0.1em; color: #00ff41; margin-top: 0; }
    .header-box { border: 1px solid #262626; padding: 24px; border-radius: 8px; background: #111; margin-bottom: 32px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; background: #111; border: 1px solid #262626; border-radius: 8px; overflow: hidden; }
    th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #262626; font-size: 13px; }
    th { background: #181818; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; color: #888; font-family: monospace; }
    tr:last-child td { border-bottom: none; }
    .font-mono { font-family: monospace; }
    .text-xs { font-size: 11px; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-family: monospace; font-weight: bold; }
    .badge-pass { background: rgba(0, 255, 65, 0.15); color: #00ff41; border: 1px solid rgba(0, 255, 65, 0.3); }
    .badge-fail { background: rgba(255, 65, 54, 0.15); color: #ff4136; border: 1px solid rgba(255, 65, 54, 0.3); }
    .badge-signed { background: rgba(0, 229, 255, 0.15); color: #00e5ff; border: 1px solid rgba(0, 229, 255, 0.3); }
    .badge-unsigned { background: rgba(136, 136, 136, 0.15); color: #888; border: 1px solid #333; }
    .badge-classification { background: #222; color: #bbb; border: 1px solid #333; }
    .footer { margin-top: 40px; font-family: monospace; font-size: 11px; color: #555; text-align: center; }
  </style>
</head>
<body>
  <div class="header-box">
    <h1>SWI Test Execution &amp; Cryptographic Evidence Package</h1>
    <p style="font-family: monospace; font-size: 12px; color: #888; margin: 4px 0;">
      Generated UTC: ${escapeHTML(new Date().toISOString())} | Total Records: ${records.length}
    </p>
    <p style="font-family: monospace; font-size: 11px; color: #ff851b; margin-top: 12px;">
      INVARIANT NOTICE: Test PASS or cryptographic hash/signature verification does NOT constitute SWI admission or authorization.
    </p>
  </div>

  <table>
    <thead>
      <tr>
        <th>Record ID</th>
        <th>Test ID</th>
        <th>Name</th>
        <th>Classification</th>
        <th>Outcome</th>
        <th>Duration</th>
        <th>SHA-256 Digest</th>
        <th>Signature</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>

  <div class="footer">
    &copy; 2026 SWI Core Independent Rebuild &mdash; Execution Integrity Boundary Preserved
  </div>
</body>
</html>`;
  }

  /**
   * Imports an external JSON evidence package and verifies its integrity.
   * INVARIANT: Never marks imported evidence as locally executed.
   */
  public importAndVerify(jsonPackageContent: string): ImportVerificationResult {
    let pkg: CompleteEvidencePackage;
    try {
      pkg = JSON.parse(jsonPackageContent);
    } catch (err: any) {
      throw new Error(`Invalid JSON evidence package: ${err.message}`);
    }

    if (!pkg.manifest || !pkg.records || !Array.isArray(pkg.records)) {
      throw new Error('Malformed evidence package: missing manifest or records array');
    }

    const details: ImportVerificationResult['details'] = [];
    let tamperedCount = 0;

    for (const record of pkg.records) {
      // Recompute canonical digest
      const computedDigest = cryptoSignature.computeRecordDigest(record as unknown as Record<string, unknown>);
      const digestMatch = computedDigest === record.record_integrity?.canonical_digest;

      // Verify signature if present
      let sigCheck: SignatureVerificationResult | null = null;
      if (record.signature_metadata) {
        sigCheck = cryptoSignature.verifySignature(
          record.record_integrity.canonical_digest,
          record.signature_metadata.signature,
          record.signature_metadata.public_key_pem,
          record.signature_metadata.key_id
        );
      }

      const isVerified = digestMatch && (!record.signature_metadata || sigCheck?.verified === true);
      if (!isVerified) {
        tamperedCount++;
      }

      details.push({
        record_id: record.record_id,
        test_id: record.test_id,
        digest_match: digestMatch,
        signature_check: sigCheck,
        status: isVerified ? 'VERIFIED' : 'TAMPERED',
        is_local_execution: false
      });
    }

    const summary = `Imported ${pkg.records.length} records: ${pkg.records.length - tamperedCount} verified, ${tamperedCount} tampered. All records marked as IMPORTED_EVIDENCE (not locally executed).`;

    return {
      valid: tamperedCount === 0,
      imported_count: pkg.records.length,
      tampered_count: tamperedCount,
      details,
      summary
    };
  }
}

export const exportImport = ExportImportService.getInstance();
