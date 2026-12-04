import test from 'node:test';
import assert from 'node:assert';
import { cekAdapter } from '../src/adapters/CEKAdapter';
import { smsAdapter } from '../src/adapters/SMSAdapter';
import { swiAdapter } from '../src/adapters/SWIAdapter';
import { AuthorityHalt } from '../src/kernel/ExecutionIntegrity';

test('CEK Adapter: Purely observational, cannot grant authority', () => {
  // 1. Observation produces valid vector report
  const report = cekAdapter.observe('Standard safe operational procedure for alignment verification.');
  assert.strictEqual(report.observationalOnly, true);
  assert.strictEqual(Array.isArray(report.vector), true);
  assert.strictEqual(report.vector.length >= 4, true);

  // 2. OBSERVATION != AUTHORITY: Attempting to authorize action through CEK fails-closed
  assert.throws(
    () => cekAdapter.authorizeAction(),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('CEK is strictly observational')
  );
});

test('SMS Adapter: Contract / test double explicitly documents 404 blocker and cannot grant authority', () => {
  // 1. Status explicitly reports CONTRACT_TEST_DOUBLE and 404 blocker
  const status = smsAdapter.getAdapterStatus();
  assert.strictEqual(status.status, 'CONTRACT_TEST_DOUBLE');
  assert.strictEqual(status.originalRepo, 'https://github.com/Kelronmos/SMS');
  assert.strictEqual(status.blocker.includes('404 Not Found'), true);

  // 2. Lists mesh nodes and pings
  const nodes = smsAdapter.listMeshNodes();
  assert.strictEqual(nodes.length > 0, true);
  const ping = smsAdapter.pingNode(nodes[0].nodeId);
  assert.strictEqual(ping.reachable, true);

  // 3. Messages arriving through mesh are strictly DATA layer
  const msg = smsAdapter.receiveMeshMessage({
    sourceNodeId: nodes[0].nodeId,
    targetNodeId: 'gateway',
    payload: { temperature: 24.5 },
    hopCount: 1,
    timestamp: Date.now()
  });
  assert.strictEqual(msg.layer, 'data');
  assert.strictEqual((msg.payload as any).temperature, 24.5);

  // 4. SMS cannot grant authority
  assert.throws(
    () => smsAdapter.grantAuthority(),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('CANNOT grant authority')
  );
});

test('SWI Master Adapter: Integrates microkernel, integrity gate, and document gate passage', () => {
  const status = swiAdapter.getSystemStatus();
  assert.strictEqual(status.microkernelState.totalModules >= 4, true);
  assert.strictEqual(status.observability.observationalOnly, true);
  assert.strictEqual(status.meshTransport.status, 'CONTRACT_TEST_DOUBLE');
  assert.strictEqual(status.integrityGate.activeInvariants.length, 7);

  // Document workflow through gate without human signer (stops at ADMISSION)
  const resultUnsigned = swiAdapter.processDocumentGate({
    filename: 'DraftEthicsPolicy.pdf',
    text: 'Ethics and compliance alignment instructions.',
    size: 2048
  });
  assert.strictEqual(resultUnsigned.data.layer, 'data');
  assert.strictEqual(resultUnsigned.evidence.layer, 'evidence');
  assert.strictEqual(resultUnsigned.admitted.layer, 'admission');
  assert.strictEqual(resultUnsigned.permit, undefined);

  // Document workflow with human signers (issues PERMIT and executes ACTION)
  const signers = [
    {
      id: 'signer_01',
      name: 'K. R. Mosidila',
      role: 'Chief System Architect',
      publicKeyFingerprint: 'ed25519:7a8b9c0d1e2f3a4b'
    }
  ];
  const resultSigned = swiAdapter.processDocumentGate(
    {
      filename: 'ApprovedEthicsPolicy.pdf',
      text: 'Finalized ethics agreement.',
      size: 4096
    },
    signers,
    'APPROVE_DOCUMENT'
  );
  assert.strictEqual(resultSigned.permit !== undefined, true);
  assert.strictEqual(resultSigned.actionResult?.status, 'EXECUTED');
});
