import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import v8 from 'v8';
import { fileURLToPath } from 'url';

/**
 * Runtime & Host PC Hardware Probe + Deterministic Attestation Service
 *
 * Reads live Node.js runtime metrics (process, V8 heap, uptime) and host
 * hardware specs (CPU model/cores/utilization, RAM, disk statfs, network interfaces)
 * and computes a deterministic SHA-256 binding fingerprint alongside any connected
 * browser PC hardware profile.
 *
 * Security & Authority Invariants:
 * - Zero fabricated metrics: only reports real OS/Node/browser telemetry.
 * - Hardware binding NEVER grants executionPermitted or productionAuthorized.
 */

export interface CpuSample {
  idle: number;
  total: number;
}

export interface ClientHardwareInput {
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  platform: string;
  userAgent: string;
  gpuVendor: string | null;
  gpuRenderer: string | null;
  screenWidth: number;
  screenHeight: number;
  availWidth: number;
  availHeight: number;
  colorDepth: number;
  devicePixelRatio: number;
  timezone: string;
  language: string;
  maxTouchPoints: number;
  online: boolean;
  storageQuotaBytes: number | null;
  storageUsageBytes: number | null;
  jsHeapUsedBytes: number | null;
  jsHeapTotalBytes: number | null;
  jsHeapLimitBytes: number | null;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  connectionType: string | null;
  clientHardwareDigest: string;
}

export interface BoundClientAttestation {
  bindingId: string;
  sessionBindingDigest: string;
  serverHardwareBindingId: string;
  clientHardwareDigest: string;
  boundAtUtc: string;
  repository: 'Kelronmos/Cek';
  hostedDomain: 'cek.swi-sms.si';
  clientSummary: {
    platform: string;
    cores: number | null;
    memoryGb: number | null;
    gpuRenderer: string | null;
    display: string;
    timezone: string;
  };
  authorityEstablished: false;
  executionPermitted: false;
  productionAuthorized: false;
}

export interface RuntimeHardwareSnapshot {
  capturedAtUtc: string;
  repository: 'Kelronmos/Cek';
  hostedDomain: 'cek.swi-sms.si';
  hardwareBindingId: string;
  runtimeBindingDigest: string;
  host: {
    hostname: string;
    platform: string;
    release: string;
    arch: string;
    machine: string;
    endianness: 'BE' | 'LE';
    uptimeSeconds: number;
    loadAvg: [number, number, number];
  };
  cpu: {
    model: string;
    cores: number;
    speedMhz: number;
    utilizationPct: number;
  };
  memory: {
    totalBytes: number;
    freeBytes: number;
    usedBytes: number;
    usedPct: number;
  };
  storage: {
    mountPath: string;
    totalBytes: number | null;
    freeBytes: number | null;
    availableBytes: number | null;
    usedPct: number | null;
  };
  runtime: {
    nodeVersion: string;
    v8Version: string;
    pid: number;
    nodeEnv: string;
    uptimeSeconds: number;
    rssBytes: number;
    heapTotalBytes: number;
    heapUsedBytes: number;
    heapLimitBytes: number;
    externalBytes: number;
  };
  networkInterfaces: Array<{
    name: string;
    family: string;
    address: string;
    internal: boolean;
    macConfigured: boolean;
  }>;
  boundClientsCount: number;
  latestClientBinding: BoundClientAttestation | null;
  authorityEstablished: false;
  executionPermitted: false;
  productionAuthorized: false;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '../..');

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function readCpuTotals(): CpuSample {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

function sanitizeOptionalString(val: unknown, maxLen: number = 160): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function sanitizeOptionalNumber(val: unknown, min: number = 0, max: number = Number.MAX_SAFE_INTEGER): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

export class RuntimeHardwareService {
  private static _instance: RuntimeHardwareService;
  private lastCpuSample: CpuSample;
  private boundClients: BoundClientAttestation[] = [];

  constructor(options?: { singleton?: boolean }) {
    if (options?.singleton !== false && RuntimeHardwareService._instance) {
      this.lastCpuSample = RuntimeHardwareService._instance.lastCpuSample;
      return RuntimeHardwareService._instance;
    }
    this.lastCpuSample = readCpuTotals();
    if (options?.singleton !== false) {
      RuntimeHardwareService._instance = this;
    }
  }

  public static getInstance(): RuntimeHardwareService {
    if (!RuntimeHardwareService._instance) {
      RuntimeHardwareService._instance = new RuntimeHardwareService();
    }
    return RuntimeHardwareService._instance;
  }

  private computeCpuUtilizationPct(): number {
    const next = readCpuTotals();
    const totalDelta = next.total - this.lastCpuSample.total;
    const idleDelta = next.idle - this.lastCpuSample.idle;
    this.lastCpuSample = next;

    if (totalDelta <= 0) {
      // Fallback on first sub-millisecond call: average across cpu times snapshot
      if (next.total <= 0) return 0;
      return Number((((next.total - next.idle) / next.total) * 100).toFixed(1));
    }
    const pct = ((totalDelta - idleDelta) / totalDelta) * 100;
    return Number(Math.max(0, Math.min(100, pct)).toFixed(1));
  }

  private getStorageStats(): RuntimeHardwareSnapshot['storage'] {
    try {
      const stat = fs.statfsSync(WORKSPACE_ROOT);
      const bsize = Number(stat.bsize);
      const totalBytes = Number(stat.blocks) * bsize;
      const freeBytes = Number(stat.bfree) * bsize;
      const availableBytes = Number(stat.bavail) * bsize;
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      const usedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : null;
      return {
        mountPath: WORKSPACE_ROOT,
        totalBytes,
        freeBytes,
        availableBytes,
        usedPct
      };
    } catch {
      return {
        mountPath: WORKSPACE_ROOT,
        totalBytes: null,
        freeBytes: null,
        availableBytes: null,
        usedPct: null
      };
    }
  }

  public getSnapshot(): RuntimeHardwareSnapshot {
    const cpus = os.cpus();
    const firstCpu = cpus[0];
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const usedMemPct = totalMem > 0 ? Number(((usedMem / totalMem) * 100).toFixed(1)) : 0;

    const procMem = process.memoryUsage();
    const heapStats = v8.getHeapStatistics();

    const netIfaces = os.networkInterfaces();
    const interfaces: RuntimeHardwareSnapshot['networkInterfaces'] = [];
    const hardwareMacs: string[] = [];

    for (const [name, list] of Object.entries(netIfaces)) {
      if (!list) continue;
      for (const entry of list) {
        if (entry.mac && entry.mac !== '00:00:00:00:00:00') {
          hardwareMacs.push(`${name}:${entry.mac}`);
        }
        interfaces.push({
          name,
          family: String(entry.family),
          address: entry.address,
          internal: Boolean(entry.internal),
          macConfigured: Boolean(entry.mac && entry.mac !== '00:00:00:00:00:00')
        });
      }
    }

    hardwareMacs.sort();
    const rawLoad = os.loadavg();
    const loadAvg: [number, number, number] = [
      Number((rawLoad[0] || 0).toFixed(2)),
      Number((rawLoad[1] || 0).toFixed(2)),
      Number((rawLoad[2] || 0).toFixed(2))
    ];

    const hostIdentitySpec = {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      machine: typeof os.machine === 'function' ? os.machine() : os.arch(),
      cpuModel: firstCpu?.model || 'unknown',
      cpuCount: cpus.length,
      totalMem,
      macs: Array.from(new Set(hardwareMacs)),
      repository: 'Kelronmos/Cek',
      hostedDomain: 'cek.swi-sms.si'
    };

    const hardwareBindingId = crypto
      .createHash('sha256')
      .update(canonicalJson(hostIdentitySpec))
      .digest('hex');

    const runtimeBindingDigest = crypto
      .createHash('sha256')
      .update(
        canonicalJson({
          hardwareBindingId,
          nodeVersion: process.version,
          v8Version: process.versions.v8,
          pid: process.pid,
          heapSizeLimit: heapStats.heap_size_limit,
          cwd: WORKSPACE_ROOT
        })
      )
      .digest('hex');

    return {
      capturedAtUtc: new Date().toISOString(),
      repository: 'Kelronmos/Cek',
      hostedDomain: 'cek.swi-sms.si',
      hardwareBindingId,
      runtimeBindingDigest,
      host: {
        hostname: os.hostname(),
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
        machine: typeof os.machine === 'function' ? os.machine() : os.arch(),
        endianness: os.endianness(),
        uptimeSeconds: Math.floor(os.uptime()),
        loadAvg
      },
      cpu: {
        model: firstCpu?.model?.trim() || 'Unknown CPU',
        cores: cpus.length,
        speedMhz: firstCpu?.speed || 0,
        utilizationPct: this.computeCpuUtilizationPct()
      },
      memory: {
        totalBytes: totalMem,
        freeBytes: freeMem,
        usedBytes: usedMem,
        usedPct: usedMemPct
      },
      storage: this.getStorageStats(),
      runtime: {
        nodeVersion: process.version,
        v8Version: process.versions.v8,
        pid: process.pid,
        nodeEnv: process.env.NODE_ENV || 'development',
        uptimeSeconds: Math.floor(process.uptime()),
        rssBytes: procMem.rss,
        heapTotalBytes: procMem.heapTotal,
        heapUsedBytes: procMem.heapUsed,
        heapLimitBytes: heapStats.heap_size_limit,
        externalBytes: procMem.external
      },
      networkInterfaces: interfaces.slice(0, 12),
      boundClientsCount: this.boundClients.length,
      latestClientBinding: this.boundClients[0] ? { ...this.boundClients[0] } : null,
      authorityEstablished: false,
      executionPermitted: false,
      productionAuthorized: false
    };
  }

  public bindClientHardware(rawInput: unknown): BoundClientAttestation {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new Error('Client hardware binding payload must be a JSON object.');
    }

    const input = rawInput as Record<string, unknown>;
    const clientHardwareDigest = sanitizeOptionalString(input.clientHardwareDigest, 128);
    if (!clientHardwareDigest || !/^[0-9a-f]{64}$/i.test(clientHardwareDigest)) {
      throw new Error('clientHardwareDigest must be a valid 64-character SHA-256 hex digest.');
    }

    const platform = sanitizeOptionalString(input.platform, 80) || 'Unknown';
    const timezone = sanitizeOptionalString(input.timezone, 80) || 'UTC';
    const gpuRenderer = sanitizeOptionalString(input.gpuRenderer, 200);
    const cores = sanitizeOptionalNumber(input.hardwareConcurrency, 1, 1024);
    const memoryGb = sanitizeOptionalNumber(input.deviceMemoryGb, 0.25, 4096);
    const screenWidth = sanitizeOptionalNumber(input.screenWidth, 1, 32768) ?? 0;
    const screenHeight = sanitizeOptionalNumber(input.screenHeight, 1, 32768) ?? 0;
    const dpr = sanitizeOptionalNumber(input.devicePixelRatio, 0.25, 16) ?? 1;

    const snapshot = this.getSnapshot();
    const sessionBindingDigest = crypto
      .createHash('sha256')
      .update(
        canonicalJson({
          serverHardwareBindingId: snapshot.hardwareBindingId,
          runtimeBindingDigest: snapshot.runtimeBindingDigest,
          clientHardwareDigest: clientHardwareDigest.toLowerCase(),
          repository: 'Kelronmos/Cek',
          hostedDomain: 'cek.swi-sms.si'
        })
      )
      .digest('hex');

    const attestation: BoundClientAttestation = {
      bindingId: `hwbind_${sessionBindingDigest.slice(0, 12)}`,
      sessionBindingDigest,
      serverHardwareBindingId: snapshot.hardwareBindingId,
      clientHardwareDigest: clientHardwareDigest.toLowerCase(),
      boundAtUtc: new Date().toISOString(),
      repository: 'Kelronmos/Cek',
      hostedDomain: 'cek.swi-sms.si',
      clientSummary: {
        platform,
        cores,
        memoryGb,
        gpuRenderer,
        display: screenWidth && screenHeight ? `${screenWidth}×${screenHeight} @${dpr}x` : 'Unknown',
        timezone
      },
      authorityEstablished: false,
      executionPermitted: false,
      productionAuthorized: false
    };

    this.boundClients = [
      attestation,
      ...this.boundClients.filter((c) => c.clientHardwareDigest !== attestation.clientHardwareDigest)
    ].slice(0, 10);

    return attestation;
  }
}

export const runtimeHardwareService = RuntimeHardwareService.getInstance();
