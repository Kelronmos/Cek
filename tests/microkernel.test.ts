import test from 'node:test';
import assert from 'node:assert';
import { Microkernel, ModuleState, MicrokernelError } from '../src/kernel/Microkernel';

test('Microkernel: module lifecycle and state transitions', () => {
  const kernel = new Microkernel();
  kernel.reset();

  const manifest = {
    id: 'test-module-01',
    name: 'Integrity Probe',
    version: '1.0.0',
    fingerprint: '0xabc123',
    capabilities: ['telemetry', 'probe'],
    dependencies: []
  };

  // 1. Register module
  const entry = kernel.registerModule(manifest);
  assert.strictEqual(entry.state, ModuleState.REGISTERED);
  assert.strictEqual(kernel.listModules().length, 1);

  // 2. Reject duplicate registration
  assert.throws(
    () => kernel.registerModule(manifest),
    (err: any) => err instanceof MicrokernelError && err.message.includes('already registered')
  );

  // 3. Admission directly from REGISTERED should fail (must be VERIFIED)
  assert.throws(
    () => kernel.admitModule('test-module-01'),
    (err: any) => err instanceof MicrokernelError && err.message.includes('must be VERIFIED')
  );

  // 4. Load module
  kernel.loadModule('test-module-01');
  assert.strictEqual(kernel.getModule('test-module-01')?.state, ModuleState.LOADED);

  // 5. Verification failure suspends module
  const verifiedBad = kernel.verifyModule('test-module-01', '0xwrong_fingerprint');
  assert.strictEqual(verifiedBad, false);
  assert.strictEqual(kernel.getModule('test-module-01')?.state, ModuleState.SUSPENDED);

  // 6. Reload and verify with correct fingerprint
  kernel.loadModule('test-module-01');
  const verifiedGood = kernel.verifyModule('test-module-01', '0xabc123');
  assert.strictEqual(verifiedGood, true);
  assert.strictEqual(kernel.getModule('test-module-01')?.state, ModuleState.VERIFIED);

  // 7. Admit module
  const admitted = kernel.admitModule('test-module-01');
  assert.strictEqual(admitted.state, ModuleState.ADMITTED);
});

test('Microkernel: registered or admitted module DOES NOT imply execution authority', () => {
  const kernel = new Microkernel();
  kernel.reset();

  kernel.registerModule({
    id: 'audit-core',
    name: 'Audit Core',
    version: '1.0.0',
    fingerprint: '0x123',
    capabilities: ['execute-all'],
    dependencies: []
  });
  kernel.loadModule('audit-core');
  kernel.verifyModule('audit-core', '0x123');
  const entry = kernel.admitModule('audit-core');

  // Admitted state is verified
  assert.strictEqual(entry.state, ModuleState.ADMITTED);

  // Verify invariant: CAPABILITY != PERMISSION
  // The manifest declares capability 'execute-all', but the microkernel does NOT grant execution permits.
  assert.strictEqual(entry.manifest.capabilities.includes('execute-all'), true);
  // Microkernel has no execute() or permit() method
  assert.strictEqual((kernel as any).executeAction, undefined);
  assert.strictEqual((kernel as any).issuePermit, undefined);
});
