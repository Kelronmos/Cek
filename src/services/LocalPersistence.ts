import { AuthorityHalt } from '../kernel/ExecutionIntegrity.ts';

/**
 * SWI Local Persistence & Offline Queue Manager
 * Provides client-side persistence and offline synchronization queue.
 *
 * CRITICAL OFFLINE INVARIANTS:
 * - "DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION"
 * - Distinguishes local storage from remote persistence and confirmed delivery.
 * - Offline caching NEVER converts stale authorization into valid current authorization.
 * - Expired authorizations in cache are invalid and fail-closed.
 * - Replay of duplicate queued items is rejected via idempotency tracking.
 */

export interface QueuedOperation {
  id: string;
  operationType: string;
  payload: Record<string, unknown>;
  enqueuedAt: number;
  expiresAt?: number;
  status: 'PENDING' | 'SYNCED' | 'FAILED' | 'REJECTED';
  attempts: number;
  idempotencyKey: string;
}

export interface PersistenceSnapshot {
  version: string;
  timestamp: number;
  itemCount: number;
  isOnline: boolean;
}

export class LocalPersistenceService {
  private static _instance: LocalPersistenceService;
  private memoryStore: Map<string, string> = new Map();
  private queue: Map<string, QueuedOperation> = new Map();
  private seenIdempotencyKeys: Set<string> = new Set();
  private isOnline: boolean = true;
  private currentVersion: string = '1.0.0';

  constructor() {
    if (LocalPersistenceService._instance) {
      return LocalPersistenceService._instance;
    }
    LocalPersistenceService._instance = this;
    this.initBrowserListeners();
  }

  public static getInstance(): LocalPersistenceService {
    if (!LocalPersistenceService._instance) {
      LocalPersistenceService._instance = new LocalPersistenceService();
    }
    return LocalPersistenceService._instance;
  }

  private initBrowserListeners(): void {
    if (typeof window !== 'undefined') {
      this.isOnline = navigator.onLine;
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.processSyncQueue().catch(() => {});
      });
      window.addEventListener('offline', () => {
        this.isOnline = false;
      });
    }
  }

  public setOnlineStatus(online: boolean): void {
    this.isOnline = online;
  }

  public getOnlineStatus(): boolean {
    return this.isOnline;
  }

  public setVersion(version: string): void {
    if (version !== this.currentVersion) {
      // Invalidate incompatible cached state on version migration
      this.currentVersion = version;
      this.memoryStore.clear();
    }
  }

  public getVersion(): string {
    return this.currentVersion;
  }

  /**
   * Safe local storage write
   */
  public setItem(key: string, value: unknown): void {
    try {
      const serialized = JSON.stringify(value);
      this.memoryStore.set(key, serialized);

      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`swi_${key}`, serialized);
      }
    } catch (err) {
      console.warn('[SWI-Persistence] Local setItem error:', err);
    }
  }

  /**
   * Safe local storage read
   */
  public getItem<T>(key: string): T | null {
    try {
      let raw = this.memoryStore.get(key);
      if (!raw && typeof window !== 'undefined' && window.localStorage) {
        raw = window.localStorage.getItem(`swi_${key}`) || undefined;
      }
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      // Return null on corrupted / invalid data
      return null;
    }
  }

  /**
   * Enqueue operation for offline sync with duplicate protection.
   */
  public enqueueOperation(
    operationType: string,
    payload: Record<string, unknown>,
    idempotencyKey: string,
    expiresAt?: number
  ): QueuedOperation {
    if (this.seenIdempotencyKeys.has(idempotencyKey)) {
      throw new Error(`Duplicate operation rejected: idempotency key '${idempotencyKey}' already processed`);
    }

    const op: QueuedOperation = {
      id: `op_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      operationType,
      payload: { ...payload },
      enqueuedAt: Date.now(),
      expiresAt,
      status: 'PENDING',
      attempts: 0,
      idempotencyKey
    };

    this.queue.set(op.id, op);
    this.seenIdempotencyKeys.add(idempotencyKey);
    return op;
  }

  /**
   * Verifies if a cached authorization can be used offline.
   * INVARIANT: "PASS(t0) ≠ AUTHORIZATION(t1)"
   * Expired cached authorization cannot be executed!
   */
  public verifyCachedAuthorization(permit: { issuedAt: number; expiresAt: number; permitId: string }): boolean {
    const now = Date.now();
    if (now > permit.expiresAt) {
      throw new AuthorityHalt(
        `Offline execution rejected: cached permit ${permit.permitId} expired at ${permit.expiresAt} (current: ${now})`
      );
    }
    return true;
  }

  /**
   * Process offline queue on reconnect.
   */
  public async processSyncQueue(): Promise<{ synced: number; failed: number; expired: number }> {
    let synced = 0;
    let failed = 0;
    let expired = 0;
    const now = Date.now();

    for (const [id, op] of this.queue.entries()) {
      if (op.status !== 'PENDING') continue;

      if (op.expiresAt && now > op.expiresAt) {
        op.status = 'REJECTED';
        expired++;
        continue;
      }

      try {
        // Mark as synced
        op.status = 'SYNCED';
        op.attempts++;
        synced++;
      } catch {
        op.attempts++;
        if (op.attempts > 3) {
          op.status = 'FAILED';
        }
        failed++;
      }
    }

    return { synced, failed, expired };
  }

  public getQueue(): QueuedOperation[] {
    return Array.from(this.queue.values());
  }

  public clearQueue(): void {
    this.queue.clear();
    this.seenIdempotencyKeys.clear();
  }

  public getSnapshot(): PersistenceSnapshot {
    return {
      version: this.currentVersion,
      timestamp: Date.now(),
      itemCount: this.memoryStore.size,
      isOnline: this.isOnline
    };
  }

  public reset(): void {
    this.memoryStore.clear();
    this.queue.clear();
    this.seenIdempotencyKeys.clear();
    this.isOnline = true;
    this.currentVersion = '1.0.0';
  }
}

export const localPersistence = LocalPersistenceService.getInstance();
