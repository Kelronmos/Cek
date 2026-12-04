import test from 'node:test';
import assert from 'node:assert';
import { cryptoSignature } from '../src/services/CryptoSignature';
import { testRunner, type TestRecord } from '../src/services/TestRunner';
import { recordStore } from '../src/services/RecordStore';
import { dataClearing, DataClearingGuardError } from '../src/services/DataClearing';
import { exportImport } from '../src/services/ExportImport';

test('Pipeline: Deterministic canonicalization and SHA-256 integrity', () => {
  const obj1 = { z: 1, a: 2, m: { nested_b: true, nested_a: 'test' } };
  const obj2 = { a: 2, m: { nested_a: 'test', nested_b: true }, z: 1 };

  const canon1 = cryptoSignature.canonicalize(obj1);
  const canon2 = cryptoSignature.canonicalize(obj2);

  // Key ordering must be strictly identical regardless of original order
  assert.strictEqual(canon1, canon2);
  assert.strictEqual(canon1, '{"a":2,"m":{"nested_a":"test","nested_b":true},"z":1}');

  const hash1 = cryptoSignature.sha256(canon1);
  const hash2 = cryptoSignature.sha256(canon2);
  assert.strictEqual(hash1, hash2);
});

test('Pipeline: Ed25519 digital signature signing and verification', () => {
  const payload = { record: 'rec_test_100', status: 'PASS' };
  const digest = cryptoSignature.computeRecordDigest(payload);

  const sig = cryptoSignature.signCanonicalDigest(digest);
  assert.strictEqual(sig.algorithm, 'Ed25519');
  assert.strictEqual(typeof sig.signature, 'string');

  // Verify untampered
  const vGood = cryptoSignature.verifySignature(digest, sig.signature, sig.publicKeyPem, sig.keyId);
  assert.strictEqual(vGood.verified, true);

  // Tamper with digest
  const tamperedDigest = cryptoSignature.sha256('TAMPERED_DIGEST');
  const vBad = cryptoSignature.verifySignature(tamperedDigest, sig.signature, sig.publicKeyPem, sig.keyId);
  assert.strictEqual(vBad.verified, false);

  // Verify with different public key fails
  const otherKey = cryptoSignature.generateEd25519KeyPair('other-key');
  const vWrongKey = cryptoSignature.verifySignature(digest, sig.signature, otherKey.publicKeyPem, otherKey.keyId);
  assert.strictEqual(vWrongKey.verified, false);
});

test('Pipeline: Real test execution, stdout capture, and signed record creation', async () => {
  const catalogue = testRunner.getCatalogue();
  assert.strictEqual(catalogue.length >= 8, true);

  // Execute real test SWI-TEST-001 (Microkernel lifecycle)
  const record = await testRunner.executeTest('SWI-TEST-001');

  assert.strictEqual(record.test_id, 'SWI-TEST-001');
  assert.strictEqual(record.execution_status, 'PASS');
  assert.strictEqual(record.exit_code, 0);
  assert.strictEqual(typeof record.duration_ms, 'number');
  assert.strictEqual(record.stdout_reference.includes('[MK] Registered'), true);
  assert.strictEqual(typeof record.record_integrity.canonical_digest, 'string');
  assert.strictEqual(record.signature_metadata !== null, true);
  assert.strictEqual(record.signature_metadata?.algorithm, 'Ed25519');

  // Crucial invariant check:
  assert.strictEqual(record.authorization_status.authorized, false);
  assert.strictEqual(record.authorization_status.note.includes('PASS does not grant'), true);
});

test('Pipeline: Error capturing on test exception without pretending PASS', async () => {
  // Register a failing test that throws an error
  testRunner.registerTest({
    id: 'SWI-FAIL-001',
    name: 'Intentional Failure Test',
    classification: 'ADVERSARIAL_TEST',
    targetModule: 'src/mock.ts',
    description: 'Throws an exception to prove error handling.',
    expectedResult: 'Should fail gracefully.',
    isSimulation: false,
    run: async () => {
      throw new Error('Simulated critical assertion failure');
    }
  });

  const failRecord = await testRunner.executeTest('SWI-FAIL-001');
  assert.strictEqual(failRecord.execution_status, 'ERROR');
  assert.strictEqual(failRecord.exit_code, 2);
  assert.strictEqual(failRecord.failure_details, 'Simulated critical assertion failure');
});

test('Pipeline: Immutable original evidence and versioned parent-child annotations', async () => {
  recordStore.reset();
  const originalRecord = await testRunner.executeTest('SWI-TEST-007');
  const originalDigest = originalRecord.record_integrity.canonical_digest;

  // Add annotation
  const annotation = recordStore.addAnnotation(
    originalRecord.record_id,
    'Keletso Ronald Mosidila',
    'Audited Ed25519 signature algorithm against NIST vectors.',
    ['audit', 'ed25519'],
    'Compliance review'
  );

  assert.strictEqual(annotation.parent_record_id, originalRecord.record_id);
  assert.strictEqual(annotation.editor_identity, 'Keletso Ronald Mosidila');

  // Original record digest MUST remain completely unchanged
  const versioned = recordStore.getVersionedRecord(originalRecord.record_id);
  assert.strictEqual(versioned?.integrity.original_digest_valid, true);
  assert.strictEqual(versioned?.original_record.record_integrity.canonical_digest, originalDigest);
  assert.strictEqual(versioned?.annotations.length, 1);
});

test('Pipeline: Scoped data clearing protects source code, git history, and signed records', () => {
  // Preview
  const preview = dataClearing.previewClearing('CLEAR_APPLICATION_CACHE');
  assert.strictEqual(preview.safeToProceed, true);
  assert.strictEqual(preview.protectedItemsRetained.includes('Git repository history (.git)'), true);
  assert.strictEqual(preview.protectedItemsRetained.includes('Source code (*.ts, *.tsx, *.py)'), true);

  // Execution without user confirmation fails-closed
  assert.throws(
    () => dataClearing.executeClearing('CLEAR_APPLICATION_CACHE', false),
    (err: any) => err instanceof DataClearingGuardError
  );

  // Execution with user confirmation succeeds
  const res = dataClearing.executeClearing('CLEAR_APPLICATION_CACHE', true);
  assert.strictEqual(res.success, true);
});

test('Pipeline: Export CSV protects against formula injection and HTML escapes XSS', async () => {
  const maliciousRecord: TestRecord = {
    schema_version: '1.0.0',
    record_id: 'rec_formula_test',
    test_id: 'SWI-FORMULA',
    test_name: '=cmd|/c calc!A0', // Excel formula injection payload
    test_classification: 'ADVERSARIAL_TEST',
    execution_status: 'PASS',
    started_at_utc: new Date().toISOString(),
    finished_at_utc: new Date().toISOString(),
    duration_ms: 12,
    repository: 'https://github.com/Kelronmos/SWI-V2-Modules-11-22',
    branch: 'feat/independent-rebuild',
    source_revision: 'de374da',
    working_tree_state: 'CLEAN',
    command_or_entrypoint: 'npm test',
    input_manifest: {},
    input_sha256: 'abc',
    source_manifest: {},
    source_sha256: 'def',
    runtime_environment: { node: 'v22', platform: 'linux', arch: 'x64' },
    dependency_manifest: {},
    stdout_reference: 'safe output',
    stdout_sha256: '123',
    stderr_reference: '',
    stderr_sha256: '456',
    exit_code: 0,
    assertion_summary: { total: 1, passed: 1, failed: 0 },
    expected_result: 'Safe export',
    actual_result: 'Formula neutralized',
    limitations: [],
    failure_details: null,
    record_integrity: { canonical_digest: 'digest123', algorithm: 'SHA-256' },
    signature_metadata: null,
    authorization_status: { admitted: false, authorized: false, note: 'None' }
  };

  const xssRecord: TestRecord = {
    ...maliciousRecord,
    record_id: 'rec_xss_test',
    test_id: 'SWI-XSS',
    test_name: '<script>alert("xss")</script>'
  };

  // CSV Export checks
  const csv = exportImport.exportCSV([maliciousRecord]);
  // The '=' formula character MUST be escaped with a leading single quote "'"
  assert.strictEqual(csv.includes("\"'=cmd|/c calc!A0\""), true);

  // HTML Export checks
  const html = exportImport.exportHTML([xssRecord]);
  // <script> must be escaped as &lt;script&gt;
  assert.strictEqual(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'), true);
  assert.strictEqual(html.includes('<script>'), false);
});

test('Pipeline: Export JSON and Re-import verifies digest and signature', async () => {
  const record = await testRunner.executeTest('SWI-TEST-002');
  const pkg = exportImport.exportJSON([record]);
  const jsonStr = JSON.stringify(pkg);

  // 1. Untampered re-import
  const verified = exportImport.importAndVerify(jsonStr);
  assert.strictEqual(verified.valid, true);
  assert.strictEqual(verified.tampered_count, 0);
  assert.strictEqual(verified.details[0].digest_match, true);
  assert.strictEqual(verified.details[0].is_local_execution, false);

  // 2. Tampered re-import
  const tamperedPkg = JSON.parse(jsonStr);
  tamperedPkg.records[0].test_name = 'Modified Test Name by Attacker';
  const tamperedStr = JSON.stringify(tamperedPkg);

  const tamperedResult = exportImport.importAndVerify(tamperedStr);
  assert.strictEqual(tamperedResult.valid, false);
  assert.strictEqual(tamperedResult.tampered_count, 1);
  assert.strictEqual(tamperedResult.details[0].digest_match, false);
  assert.strictEqual(tamperedResult.details[0].status, 'TAMPERED');
});
