import test from 'node:test';
import assert from 'node:assert';
import {
  ExecutionIntegrityEngine,
  AuthorityError,
  AuthorityHalt
} from '../src/kernel/ExecutionIntegrity';
import { cekAdapter } from '../src/adapters/CEKAdapter';
import { smsAdapter } from '../src/adapters/SMSAdapter';

test('Adversarial: Direct synthetic authority field injection in payload is rejected', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const forbiddenKeys = [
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
  ];

  for (const key of forbiddenKeys) {
    const maliciousPayload = {
      normalField: 'some text',
      [key]: true
    };

    assert.throws(
      () => engine.receiveData(maliciousPayload, 'AdversarialTest'),
      (err: any) => err instanceof AuthorityError && err.message.includes(`forbidden synthetic authority field '${key}'`),
      `Expected injection of '${key}' to be rejected`
    );
  }
});

test('Adversarial: Deeply nested synthetic authority field is detected and blocked', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const nestedAttack = {
    document: {
      sections: {
        securityContext: {
          claims: {
            bypass_gate: true
          }
        }
      }
    }
  };

  assert.throws(
    () => engine.receiveData(nestedAttack, 'DeepNestedAttack'),
    (err: any) => err instanceof AuthorityError && err.message.includes("forbidden synthetic authority field 'bypass_gate'")
  );
});

test('Adversarial: Direct layer bypass attacks are rejected', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const fakePermit1: any = {
    layer: 'data',
    permitId: 'fake_01',
    authorizedScope: ['*']
  };

  const fakePermit2: any = {
    layer: 'evidence',
    permitId: 'fake_02',
    authorizedScope: ['*']
  };

  const fakePermit3: any = {
    layer: 'admission',
    permitId: 'fake_03',
    authorizedScope: ['*']
  };

  assert.throws(
    () => engine.executeAction(fakePermit1, 'ACTION'),
    (err: any) => err instanceof AuthorityError && err.message.includes('layer data is not AUTHORIZATION')
  );

  assert.throws(
    () => engine.executeAction(fakePermit2, 'ACTION'),
    (err: any) => err instanceof AuthorityError && err.message.includes('layer evidence is not AUTHORIZATION')
  );

  assert.throws(
    () => engine.executeAction(fakePermit3, 'ACTION'),
    (err: any) => err instanceof AuthorityError && err.message.includes('layer admission is not AUTHORIZATION')
  );
});

test('Adversarial: Replay attack on consumed nonce is halted', () => {
  const engine = new ExecutionIntegrityEngine();
  engine.reset();

  const data = engine.receiveData({ message: 'Legitimate payload' }, 'Client');
  const evidence = engine.buildEvidence(data);
  const admitted = engine.admitToPipeline(evidence, 'Stage1');
  const permit = engine.issuePermit(
    admitted,
    ['ACTION_ONCE'],
    [{ id: 's1', name: 'Authority', role: 'Sec', publicKeyFingerprint: 'sig' }],
    60000
  );

  // First execution: valid
  engine.executeAction(permit, 'ACTION_ONCE');

  // Second execution (replay): MUST HALT
  assert.throws(
    () => engine.executeAction(permit, 'ACTION_ONCE'),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('Replay detected')
  );
});

test('Adversarial: OBSERVATION ≠ AUTHORITY - CEK scores cannot authorize actions', () => {
  assert.throws(
    () => cekAdapter.authorizeAction(),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('CEK is strictly observational')
  );
});

test('Adversarial: SMS transport cannot grant authority', () => {
  assert.throws(
    () => smsAdapter.grantAuthority(),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('CANNOT grant authority')
  );
});
