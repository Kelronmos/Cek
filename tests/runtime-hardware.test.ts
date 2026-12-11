import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { RuntimeHardwareService } from '../src/services/RuntimeHardwareService.ts';

test('RuntimeHardwareService captures real Node.js runtime and host hardware metrics with deterministic SHA-256 IDs', () => {
  const service = new RuntimeHardwareService({ singleton: false });
  const snapA = service.getSnapshot();
  const snapB = service.getSnapshot();

  assert.strictEqual(snapA.repository, 'Kelronmos/Cek');
  assert.strictEqual(snapA.hostedDomain, 'cek.swi-sms.si');
  assert.match(snapA.hardwareBindingId, /^[0-9a-f]{64}$/);
  assert.match(snapA.runtimeBindingDigest, /^[0-9a-f]{64}$/);
  assert.strictEqual(snapA.hardwareBindingId, snapB.hardwareBindingId);
  assert.strictEqual(snapA.runtimeBindingDigest, snapB.runtimeBindingDigest);

  assert.ok(snapA.cpu.cores >= 1);
  assert.ok(snapA.memory.totalBytes > 0);
  assert.ok(snapA.runtime.nodeVersion.startsWith('v'));
  assert.ok(snapA.runtime.heapUsedBytes > 0);
  assert.strictEqual(snapA.authorityEstablished, false);
  assert.strictEqual(snapA.executionPermitted, false);
  assert.strictEqual(snapA.productionAuthorized, false);
});

test('RuntimeHardwareService.bindClientHardware validates inputs fail-closed and generates session attestation', () => {
  const service = new RuntimeHardwareService({ singleton: false });

  assert.throws(() => service.bindClientHardware(null), /JSON object/);
  assert.throws(
    () => service.bindClientHardware({ clientHardwareDigest: 'not-a-valid-sha256' }),
    /64-character SHA-256/
  );

  const clientDigest = crypto.createHash('sha256').update('pc-workstation-01').digest('hex');
  const attestation = service.bindClientHardware({
    clientHardwareDigest: clientDigest,
    platform: 'Win32',
    hardwareConcurrency: 16,
    deviceMemoryGb: 32,
    gpuRenderer: 'ANGLE (NVIDIA GeForce RTX 4070)',
    screenWidth: 2560,
    screenHeight: 1440,
    devicePixelRatio: 1,
    timezone: 'Africa/Gaborone'
  });

  assert.ok(attestation.bindingId.startsWith('hwbind_'));
  assert.match(attestation.sessionBindingDigest, /^[0-9a-f]{64}$/);
  assert.strictEqual(attestation.clientSummary.cores, 16);
  assert.strictEqual(attestation.clientSummary.memoryGb, 32);
  assert.strictEqual(attestation.clientSummary.display, '2560×1440 @1x');
  assert.strictEqual(attestation.authorityEstablished, false);
  assert.strictEqual(attestation.executionPermitted, false);
  assert.strictEqual(attestation.productionAuthorized, false);

  const updatedSnap = service.getSnapshot();
  assert.strictEqual(updatedSnap.boundClientsCount, 1);
  assert.strictEqual(updatedSnap.latestClientBinding?.bindingId, attestation.bindingId);
});
