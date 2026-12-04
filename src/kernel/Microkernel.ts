/**
 * SWI Core Microkernel
 * Module Lifecycle and Structural Registration.
 *
 * INVARIANTS:
 * - A module being registered, loaded, or healthy DOES NOT imply that it is trusted or authorized.
 * - "CAPABILITY ≠ PERMISSION"
 * - "OBSERVATION ≠ AUTHORITY"
 */

export const ModuleState = {
  UNREGISTERED: 'UNREGISTERED',
  REGISTERED: 'REGISTERED',
  LOADED: 'LOADED',
  VERIFIED: 'VERIFIED',
  ADMITTED: 'ADMITTED',
  SUSPENDED: 'SUSPENDED',
  HALTED: 'HALTED'
} as const;

export type ModuleState = (typeof ModuleState)[keyof typeof ModuleState];

export interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  fingerprint: string;
  capabilities: string[];
  dependencies: string[];
}

export interface ModuleRuntimeEntry {
  manifest: ModuleManifest;
  state: ModuleState;
  registeredAt: number;
  lastStateChange: number;
  metadata?: Record<string, unknown>;
}

export class MicrokernelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MicrokernelError';
  }
}

export class Microkernel {
  private static _instance: Microkernel;
  private modules: Map<string, ModuleRuntimeEntry> = new Map();
  private auditLog: Array<{ timestamp: number; moduleId: string; event: string; detail?: string }> = [];

  constructor() {
    if (Microkernel._instance) {
      return Microkernel._instance;
    }
    Microkernel._instance = this;
  }

  public static getInstance(): Microkernel {
    if (!Microkernel._instance) {
      Microkernel._instance = new Microkernel();
    }
    return Microkernel._instance;
  }

  public registerModule(manifest: ModuleManifest): ModuleRuntimeEntry {
    if (!manifest.id || !manifest.name || !manifest.fingerprint) {
      throw new MicrokernelError('Invalid module manifest: id, name, and fingerprint are required');
    }

    if (this.modules.has(manifest.id)) {
      throw new MicrokernelError(`Module ${manifest.id} is already registered`);
    }

    const entry: ModuleRuntimeEntry = {
      manifest,
      state: ModuleState.REGISTERED,
      registeredAt: Date.now(),
      lastStateChange: Date.now()
    };

    this.modules.set(manifest.id, entry);
    this.recordAudit(manifest.id, 'MODULE_REGISTERED', `Capabilities: ${manifest.capabilities.join(', ')}`);
    return entry;
  }

  public loadModule(id: string): ModuleRuntimeEntry {
    const entry = this.getModuleOrThrow(id);
    if (entry.state !== ModuleState.REGISTERED && entry.state !== ModuleState.SUSPENDED) {
      throw new MicrokernelError(`Cannot load module ${id} from state ${entry.state}`);
    }

    entry.state = ModuleState.LOADED;
    entry.lastStateChange = Date.now();
    this.recordAudit(id, 'MODULE_LOADED');
    return entry;
  }

  public verifyModule(id: string, expectedFingerprint: string): boolean {
    const entry = this.getModuleOrThrow(id);
    if (entry.manifest.fingerprint !== expectedFingerprint) {
      entry.state = ModuleState.SUSPENDED;
      entry.lastStateChange = Date.now();
      this.recordAudit(id, 'VERIFICATION_FAILED', `Expected ${expectedFingerprint}, got ${entry.manifest.fingerprint}`);
      return false;
    }

    entry.state = ModuleState.VERIFIED;
    entry.lastStateChange = Date.now();
    this.recordAudit(id, 'MODULE_VERIFIED');
    return true;
  }

  public admitModule(id: string): ModuleRuntimeEntry {
    const entry = this.getModuleOrThrow(id);
    if (entry.state !== ModuleState.VERIFIED) {
      throw new MicrokernelError(`Module ${id} must be VERIFIED before admission; current state: ${entry.state}`);
    }

    entry.state = ModuleState.ADMITTED;
    entry.lastStateChange = Date.now();
    this.recordAudit(id, 'MODULE_ADMITTED');
    return entry;
  }

  public suspendModule(id: string, reason: string): void {
    const entry = this.getModuleOrThrow(id);
    entry.state = ModuleState.SUSPENDED;
    entry.lastStateChange = Date.now();
    this.recordAudit(id, 'MODULE_SUSPENDED', reason);
  }

  public haltModule(id: string, reason: string): void {
    const entry = this.getModuleOrThrow(id);
    entry.state = ModuleState.HALTED;
    entry.lastStateChange = Date.now();
    this.recordAudit(id, 'MODULE_HALTED', reason);
  }

  public getModule(id: string): ModuleRuntimeEntry | undefined {
    return this.modules.get(id);
  }

  public listModules(): ModuleRuntimeEntry[] {
    return Array.from(this.modules.values());
  }

  public getAuditLogs(): Array<{ timestamp: number; moduleId: string; event: string; detail?: string }> {
    return [...this.auditLog];
  }

  private getModuleOrThrow(id: string): ModuleRuntimeEntry {
    const entry = this.modules.get(id);
    if (!entry) {
      throw new MicrokernelError(`Module ${id} not found in microkernel registry`);
    }
    return entry;
  }

  private recordAudit(moduleId: string, event: string, detail?: string): void {
    this.auditLog.push({
      timestamp: Date.now(),
      moduleId,
      event,
      detail
    });
  }

  public reset(): void {
    this.modules.clear();
    this.auditLog = [];
  }
}

export const microkernel = Microkernel.getInstance();
