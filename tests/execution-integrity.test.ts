import test from 'node:test';
import assert from 'node:assert';
import {
  ExecutionIntegrityEngine,
  AuthorityLayer,
  AuthorityError,
  AuthorityHalt
} from '../src/kernel/ExecutionIntegrity';

test('ExecutionIntegrity: Strict layer progression DATA -> EVIDENCE -> ADMISSION -> AUTHORIZATION -> ACTION', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  // 1. DATA
  const data = engine.receiveData({ documentName: 'PolicyDraft.pdf', content: 'Safe policy' }, 'WebUpload');
  assert.strictEqual(data.layer, AuthorityLayer.DATA);

  // 2. EVIDENCE
  const evidence = engine.buildEvidence(data, { integrityScore: 0.99 });
  assert.strictEqual(evidence.layer, AuthorityLayer.EVIDENCE);
  assert.strictEqual(evidence.dataId, data.id);

  // 3. ADMISSION
  const admitted = engine.admitToPipeline(evidence, 'DocumentPipeline');
  assert.strictEqual(admitted.layer, AuthorityLayer.ADMISSION);
  assert.strictEqual(admitted.evidenceId, evidence.id);

  // 4. AUTHORIZATION (Requires Human Signers)
  const signers = [
    {
      id: 'signer_01',
      name: 'K. R. Mosidila',
      role: 'Chief System Architect',
      publicKeyFingerprint: 'ed25519:7a8b9c0d1e2f3a4b'
    }
  ];
  const permit = engine.issuePermit(admitted, ['APPROVE_POLICY'], signers, 60000);
  assert.strictEqual(permit.layer, AuthorityLayer.AUTHORIZATION);
  assert.strictEqual(permit.authorizedScope.includes('APPROVE_POLICY'), true);

  // 5. ACTION
  const result = engine.executeAction(permit, 'APPROVE_POLICY');
  assert.strictEqual(result.layer, AuthorityLayer.ACTION);
  assert.strictEqual(result.status, 'EXECUTED');
});

test('ExecutionIntegrity: Permit denied without human authority signers', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const data = engine.receiveData({ test: true }, 'Test');
  const evidence = engine.buildEvidence(data);
  const admitted = engine.admitToPipeline(evidence, 'Stage1');

  assert.throws(
    () => engine.issuePermit(admitted, ['ACTION'], []),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('Human authority signature required')
  );
});

test('ExecutionIntegrity: Replay detection prevents executing the same permit twice', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const data = engine.receiveData({ test: true }, 'Test');
  const evidence = engine.buildEvidence(data);
  const admitted = engine.admitToPipeline(evidence, 'Stage1');
  const permit = engine.issuePermit(
    admitted,
    ['ACTION'],
    [{ id: 's1', name: 'Signer', role: 'Arch', publicKeyFingerprint: 'fp' }],
    60000
  );

  // First execution succeeds
  const res1 = engine.executeAction(permit, 'ACTION');
  assert.strictEqual(res1.status, 'EXECUTED');

  // Second execution with same nonce fails replay check
  assert.throws(
    () => engine.executeAction(permit, 'ACTION'),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('Replay detected')
  );
});

test('ExecutionIntegrity: PASS(t0) ≠ AUTHORIZATION(t1) - Expired permits fail-closed', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const data = engine.receiveData({ test: true }, 'Test');
  const evidence = engine.buildEvidence(data);
  const admitted = engine.admitToPipeline(evidence, 'Stage1');
  const permit = engine.issuePermit(
    admitted,
    ['ACTION'],
    [{ id: 's1', name: 'Signer', role: 'Arch', publicKeyFingerprint: 'fp' }],
    1000 // 1 second TTL
  );

  // Simulate execution 5 seconds later
  const simulatedTimeLater = permit.expiresAt + 5000;

  assert.throws(
    () => engine.executeAction(permit, 'ACTION', simulatedTimeLater),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('Authorization expired')
  );
});

test('ExecutionIntegrity: MATCH ≠ PERMIT ≠ EXECUTE - Action out of scope is rejected', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const data = engine.receiveData({ test: true }, 'Test');
  const evidence = engine.buildEvidence(data);
  const admitted = engine.admitToPipeline(evidence, 'Stage1');
  const permit = engine.issuePermit(
    admitted,
    ['READ_ONLY_ACCESS'],
    [{ id: 's1', name: 'Signer', role: 'Arch', publicKeyFingerprint: 'fp' }],
    60000
  );

  assert.throws(
    () => engine.executeAction(permit, 'DELETE_DATABASE'),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('not authorized in permit scope')
  );
});
