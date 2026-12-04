import test from 'node:test';
import assert from 'node:assert';
import { localPersistence, LocalPersistenceService } from '../src/services/LocalPersistence';
import { AuthorityHalt } from '../src/kernel/ExecutionIntegrity';

test('Offline: initial startup and basic local persistence', () => {
  localPersistence.reset();

  // First startup without existing cache
  const empty = localPersistence.getItem('user_settings');
  assert.strictEqual(empty, null);

  // Store and retrieve data
  localPersistence.setItem('user_settings', { theme: 'dark', telemetry: false });
  const retrieved = localPersistence.getItem<{ theme: string; telemetry: boolean }>('user_settings');
  assert.deepStrictEqual(retrieved, { theme: 'dark', telemetry: false });

  // Corrupted / invalid local data returns null instead of crashing
  localPersistence.setItem('invalid_json_test', 'valid_init');
  // Inject bad string directly into memory store
  (localPersistence as any).memoryStore.set('corrupted_key', '{ bad json ...');
  const corrupted = localPersistence.getItem('corrupted_key');
  assert.strictEqual(corrupted, null);
});

test('Offline: cache version changes clear incompatible state', () => {
  localPersistence.reset();
  localPersistence.setVersion('1.0.0');
  localPersistence.setItem('cached_payload', { legacy: true });
  assert.strictEqual(localPersistence.getItem<any>('cached_payload')?.legacy, true);

  // Upgrade cache version
  localPersistence.setVersion('2.0.0');
  assert.strictEqual(localPersistence.getVersion(), '2.0.0');
  // Incompatible cached data cleared
  assert.strictEqual(localPersistence.getItem('cached_payload'), null);
});

test('Offline: persistent queue and duplicate operation rejection', () => {
  localPersistence.reset();

  // Enqueue operation
  const op1 = localPersistence.enqueueOperation(
    'SUBMIT_AUDIT',
    { doc: 'report.pdf' },
    'idempotency_key_1001'
  );
  assert.strictEqual(op1.status, 'PENDING');
  assert.strictEqual(localPersistence.getQueue().length, 1);

  // Duplicate operation with same idempotency key is rejected
  assert.throws(
    () => localPersistence.enqueueOperation('SUBMIT_AUDIT', { doc: 'report.pdf' }, 'idempotency_key_1001'),
    (err: any) => err.message.includes('Duplicate operation rejected')
  );
});

test('Offline: reconnection and synchronization processing', async () => {
  localPersistence.reset();
  localPersistence.setOnlineStatus(false);
  assert.strictEqual(localPersistence.getOnlineStatus(), false);

  // Enqueue 2 operations while offline
  localPersistence.enqueueOperation('SYNC_A', { a: 1 }, 'key_a', Date.now() + 60000);
  localPersistence.enqueueOperation('SYNC_B', { b: 2 }, 'key_b', Date.now() - 1000); // Already expired

  // Reconnect
  localPersistence.setOnlineStatus(true);
  const syncResult = await localPersistence.processSyncQueue();

  assert.strictEqual(syncResult.synced, 1);
  assert.strictEqual(syncResult.expired, 1);
  assert.strictEqual(syncResult.failed, 0);

  const queue = localPersistence.getQueue();
  const opA = queue.find(q => q.idempotencyKey === 'key_a');
  const opB = queue.find(q => q.idempotencyKey === 'key_b');
  assert.strictEqual(opA?.status, 'SYNCED');
  assert.strictEqual(opB?.status, 'REJECTED');
});

test('Offline Execution Rule: Cached expired authorization cannot be executed offline', () => {
  localPersistence.reset();
  localPersistence.setOnlineStatus(false);

  // Valid permit (not expired)
  const validPermit = {
    permitId: 'p_valid_01',
    issuedAt: Date.now() - 10000,
    expiresAt: Date.now() + 60000
  };
  assert.strictEqual(localPersistence.verifyCachedAuthorization(validPermit), true);

  // Expired permit (PASS at t0, but current time > expiresAt)
  const expiredPermit = {
    permitId: 'p_expired_01',
    issuedAt: Date.now() - 70000,
    expiresAt: Date.now() - 10000
  };

  assert.throws(
    () => localPersistence.verifyCachedAuthorization(expiredPermit),
    (err: any) => err instanceof AuthorityHalt && err.message.includes('Offline execution rejected')
  );
});
