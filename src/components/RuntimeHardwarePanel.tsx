import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  HardDrive,
  Monitor,
  Server,
  RefreshCw,
  ShieldCheck,
  Wifi,
  BatteryCharging,
  MemoryStick,
  Layers,
  Activity
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { probeClientPcHardware, type ClientHardwareTelemetry } from '../services/ClientHardwareProbe';

interface RuntimeHardwareSnapshot {
  capturedAtUtc: string;
  repository: string;
  hostedDomain: string;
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

interface BoundClientAttestation {
  bindingId: string;
  sessionBindingDigest: string;
  serverHardwareBindingId: string;
  clientHardwareDigest: string;
  boundAtUtc: string;
  repository: string;
  hostedDomain: string;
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

function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return 'Unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

function formatUptime(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export default function RuntimeHardwarePanel() {
  const [serverHw, setServerHw] = useState<RuntimeHardwareSnapshot | null>(null);
  const [clientHw, setClientHw] = useState<ClientHardwareTelemetry | null>(null);
  const [attestation, setAttestation] = useState<BoundClientAttestation | null>(null);
  const [isBinding, setIsBinding] = useState(false);
  const [autoPoll, setAutoPoll] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [telemetrySeries, setTelemetrySeries] = useState<
    Array<{ time: string; cpuPct: number; ramPct: number; heapMb: number }>
  >([]);

  const appendTelemetrySample = useCallback((snap: RuntimeHardwareSnapshot) => {
    const time = new Date(snap.capturedAtUtc).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    const heapMb = Number((snap.runtime.heapUsedBytes / (1024 * 1024)).toFixed(1));
    setTelemetrySeries((prev) => [
      ...prev.slice(-29),
      {
        time,
        cpuPct: snap.cpu.utilizationPct,
        ramPct: snap.memory.usedPct,
        heapMb
      }
    ]);
  }, []);

  const fetchServerHardware = useCallback(async () => {
    try {
      const res = await fetch('/api/runtime/hardware');
      if (res.ok) {
        const data = (await res.json()) as RuntimeHardwareSnapshot;
        setServerHw(data);
        appendTelemetrySample(data);
        if (data.latestClientBinding) {
          setAttestation((prev) => prev || data.latestClientBinding);
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to query server runtime hardware');
    }
  }, [appendTelemetrySample]);

  const probeAndBindAll = useCallback(async () => {
    setIsBinding(true);
    setError(null);
    try {
      const [localPc] = await Promise.all([
        probeClientPcHardware(),
        fetchServerHardware()
      ]);
      setClientHw(localPc);

      const res = await fetch('/api/runtime/bind-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(localPc)
      });
      const data = await res.json();
      if (res.ok && data.attestation) {
        setAttestation(data.attestation);
        if (data.runtimeHardware) {
          setServerHw(data.runtimeHardware);
        }
      } else if (!res.ok) {
        setError(data.error || 'Failed to bind local PC hardware to runtime');
      }
    } catch (e: any) {
      setError(e?.message || 'Hardware probe failed');
    } finally {
      setIsBinding(false);
    }
  }, [fetchServerHardware]);

  useEffect(() => {
    probeAndBindAll();
  }, [probeAndBindAll]);

  useEffect(() => {
    if (!autoPoll) return;
    const timer = setInterval(() => {
      fetchServerHardware();
    }, 4000);
    return () => clearInterval(timer);
  }, [autoPoll, fetchServerHardware]);

  return (
    <div className="space-y-6 pb-16 font-mono">
      {/* Header & Unified Hardware Binding Strip */}
      <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Server className="w-4 h-4 text-[#00ff41]" />
              Runtime &amp; PC Hardware Binding ({serverHw?.repository || 'Kelronmos/Cek'} · {serverHw?.hostedDomain || 'cek.swi-sms.si'})
            </h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Live Node.js/V8 host machine telemetry paired with cryptographic client PC hardware fingerprinting
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoPoll((v) => !v)}
              className={`px-2.5 py-1.5 rounded border text-[10px] uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
                autoPoll
                  ? 'bg-[#16A34A]/15 border-[#16A34A]/40 text-[#00ff41]'
                  : 'bg-black border-[#262626] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Auto-Poll (4s): {autoPoll ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={probeAndBindAll}
              disabled={isBinding}
              className="px-3 py-1.5 bg-[#00ff41] text-black font-bold text-[10px] uppercase tracking-wider rounded hover:bg-[#00ff41]/90 transition-all disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${isBinding ? 'animate-spin' : ''}`} />
              {isBinding ? 'Binding Hardware...' : 'Re-Bind Runtime & PC Hardware'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-2.5 bg-[#DC2626]/10 border border-[#DC2626]/40 rounded text-[11px] text-red-400">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          <div className="bg-black/50 border border-[#262626] rounded p-3">
            <p className="text-[10px] text-zinc-500 uppercase">Session Binding ID</p>
            <p className="text-xs font-bold text-[#00ff41] truncate mt-1">
              {attestation ? attestation.bindingId : 'Probing...'}
            </p>
          </div>
          <div className="bg-black/50 border border-[#262626] rounded p-3">
            <p className="text-[10px] text-zinc-500 uppercase">Server Host Digest</p>
            <p className="text-xs text-zinc-200 truncate mt-1" title={serverHw?.hardwareBindingId || ''}>
              {serverHw ? serverHw.hardwareBindingId.slice(0, 16) : 'Loading...'}
            </p>
          </div>
          <div className="bg-black/50 border border-[#262626] rounded p-3">
            <p className="text-[10px] text-zinc-500 uppercase">Client PC SHA-256</p>
            <p className="text-xs text-zinc-200 truncate mt-1" title={clientHw?.clientHardwareDigest || ''}>
              {clientHw ? clientHw.clientHardwareDigest.slice(0, 16) : 'Probing...'}
            </p>
          </div>
          <div className="bg-black/50 border border-[#262626] rounded p-3">
            <p className="text-[10px] text-zinc-500 uppercase">Authority Boundary</p>
            <p className="text-xs text-red-400 truncate mt-1">
              production_authorized: false
            </p>
          </div>
        </div>
      </section>

      {/* Live Runtime & Hardware Utilization Curve Graph */}
      <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Activity className="w-4 h-4 text-[#00ff41]" />
              Live Runtime &amp; Hardware Curve (CPU % &amp; Host RAM %)
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Smooth real-time utilization curve sampled from host silicon &amp; Node.js V8 runtime ({telemetrySeries.length} samples)
            </p>
          </div>
          <div className="flex items-center gap-4 text-[10px] tabular-nums">
            <span className="flex items-center gap-1.5 text-[#00ff41]">
              <span className="w-2 h-2 rounded-full bg-[#00ff41]" />
              CPU %
            </span>
            <span className="flex items-center gap-1.5 text-cyan-400">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              Host RAM %
            </span>
          </div>
        </div>

        <div className="h-52 w-full bg-black/50 border border-[#262626] rounded p-3">
          {telemetrySeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              Sampling runtime &amp; hardware telemetry...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={telemetrySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="hwCpuCurve" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00ff41" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00ff41" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="hwRamCurve" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e1e1e" />
                <XAxis dataKey="time" stroke="#52525b" tick={{ fontSize: 10, fill: '#71717a' }} />
                <YAxis domain={[0, 100]} stroke="#52525b" tick={{ fontSize: 10, fill: '#71717a' }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#09090b',
                    border: '1px solid #27272a',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cpuPct"
                  name="CPU %"
                  stroke="#00ff41"
                  strokeWidth={2}
                  fill="url(#hwCpuCurve)"
                  dot={telemetrySeries.length < 3 ? { r: 3, fill: '#00ff41' } : false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="ramPct"
                  name="Host RAM %"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  fill="url(#hwRamCurve)"
                  dot={telemetrySeries.length < 3 ? { r: 3, fill: '#22d3ee' } : false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Two-Column Hardware Telemetry: Local Client PC vs Server Host Runtime */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Local Client PC Hardware */}
        <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#262626] pb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Monitor className="w-4 h-4 text-[#00ff41]" />
              Local PC Hardware (Browser Endpoint)
            </h3>
            <span className="text-[10px] text-[#00ff41] uppercase">
              {clientHw ? 'BOUND' : 'SCANNING'}
            </span>
          </div>

          {!clientHw ? (
            <div className="space-y-2 animate-pulse">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-9 bg-zinc-900 rounded" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[#1e1e1e] text-xs tabular-nums">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2">
                  <Cpu className="w-3.5 h-3.5 text-zinc-500" />
                  Logical CPU Cores
                </span>
                <span className="text-white font-bold">
                  {clientHw.hardwareConcurrency !== null ? `${clientHw.hardwareConcurrency} Threads` : 'Browser Restricted'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2">
                  <MemoryStick className="w-3.5 h-3.5 text-zinc-500" />
                  Device RAM / JS Heap
                </span>
                <span className="text-zinc-200 text-right">
                  {clientHw.deviceMemoryGb !== null ? `${clientHw.deviceMemoryGb} GiB` : 'Restricted'}
                  {clientHw.jsHeapUsedBytes !== null ? ` · Heap ${formatBytes(clientHw.jsHeapUsedBytes)}` : ''}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2 shrink-0">
                  <Layers className="w-3.5 h-3.5 text-zinc-500" />
                  GPU (WebGL)
                </span>
                <span className="text-[#00ff41] text-right truncate max-w-[320px]" title={clientHw.gpuRenderer || ''}>
                  {clientHw.gpuRenderer || 'WebGL Disabled'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2">
                  <Monitor className="w-3.5 h-3.5 text-zinc-500" />
                  Display Geometry
                </span>
                <span className="text-zinc-200">
                  {clientHw.screenWidth}×{clientHw.screenHeight} @ {clientHw.devicePixelRatio}x ({clientHw.colorDepth}-bit)
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2">
                  <HardDrive className="w-3.5 h-3.5 text-zinc-500" />
                  Browser Storage Quota
                </span>
                <span className="text-zinc-200">
                  {clientHw.storageQuotaBytes !== null
                    ? `${formatBytes(clientHw.storageUsageBytes)} / ${formatBytes(clientHw.storageQuotaBytes)}`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400 flex items-center gap-2">
                  <BatteryCharging className="w-3.5 h-3.5 text-zinc-500" />
                  Power &amp; Network
                </span>
                <span className="text-zinc-300 text-right">
                  {clientHw.batteryLevelPct !== null
                    ? `${clientHw.batteryLevelPct}% ${clientHw.batteryCharging ? '(Charging)' : '(Battery)'}`
                    : 'AC / Restricted'}
                  {clientHw.connectionType ? ` · ${clientHw.connectionType}` : ''}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-zinc-400">OS Platform &amp; Locale</span>
                <span className="text-zinc-300">
                  {clientHw.platform} · {clientHw.timezone} ({clientHw.language})
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Server Runtime & Host Machine */}
        <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#262626] pb-3">
            <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Cpu className="w-4 h-4 text-[#00ff41]" />
              Host Hardware &amp; Node.js Runtime
            </h3>
            <span className="text-[10px] text-[#00ff41] uppercase">
              {serverHw ? `PID ${serverHw.runtime.pid}` : 'PROBING'}
            </span>
          </div>

          {!serverHw ? (
            <div className="space-y-2 animate-pulse">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-9 bg-zinc-900 rounded" />
              ))}
            </div>
          ) : (
            <div className="space-y-4 text-xs tabular-nums">
              <div className="divide-y divide-[#1e1e1e]">
                <div className="py-2 flex items-center justify-between gap-3">
                  <span className="text-zinc-400">Host &amp; OS Kernel</span>
                  <span className="text-white text-right truncate">
                    {serverHw.host.hostname} · {serverHw.host.platform} {serverHw.host.release} ({serverHw.host.arch})
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <span className="text-zinc-400 shrink-0">Host CPU Silicon</span>
                  <span className="text-zinc-200 text-right truncate max-w-[320px]" title={serverHw.cpu.model}>
                    {serverHw.cpu.model} ({serverHw.cpu.cores}c @ {serverHw.cpu.speedMhz} MHz)
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <span className="text-zinc-400">Node.js &amp; V8 Runtime</span>
                  <span className="text-[#00ff41]">
                    {serverHw.runtime.nodeVersion} · V8 {serverHw.runtime.v8Version} · {serverHw.runtime.nodeEnv}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <span className="text-zinc-400">Process Heap / RSS</span>
                  <span className="text-zinc-200">
                    {formatBytes(serverHw.runtime.heapUsedBytes)} / {formatBytes(serverHw.runtime.heapTotalBytes)} (RSS {formatBytes(serverHw.runtime.rssBytes)})
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <span className="text-zinc-400">Uptime &amp; Load Avg</span>
                  <span className="text-zinc-300">
                    {formatUptime(serverHw.runtime.uptimeSeconds)} · Load [{serverHw.host.loadAvg.join(', ')}]
                  </span>
                </div>
              </div>

              {/* Hardware Utilization Meters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="bg-black/50 border border-[#262626] rounded p-2.5 space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">CPU UTIL</span>
                    <span className="text-[#00ff41] font-bold">{serverHw.cpu.utilizationPct}%</span>
                  </div>
                  <div className="w-full bg-zinc-900 h-1.5 rounded overflow-hidden">
                    <div
                      className="h-full bg-[#00ff41] transition-all duration-300"
                      style={{ width: `${Math.min(100, serverHw.cpu.utilizationPct)}%` }}
                    />
                  </div>
                </div>

                <div className="bg-black/50 border border-[#262626] rounded p-2.5 space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">HOST RAM</span>
                    <span className="text-zinc-200 font-bold">{serverHw.memory.usedPct}%</span>
                  </div>
                  <div className="w-full bg-zinc-900 h-1.5 rounded overflow-hidden">
                    <div
                      className="h-full bg-[#00ff41] transition-all duration-300"
                      style={{ width: `${Math.min(100, serverHw.memory.usedPct)}%` }}
                    />
                  </div>
                  <p className="text-[9px] text-zinc-500">
                    {formatBytes(serverHw.memory.usedBytes)} / {formatBytes(serverHw.memory.totalBytes)}
                  </p>
                </div>

                <div className="bg-black/50 border border-[#262626] rounded p-2.5 space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-zinc-400">DISK ROOT</span>
                    <span className="text-zinc-200 font-bold">
                      {serverHw.storage.usedPct !== null ? `${serverHw.storage.usedPct}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="w-full bg-zinc-900 h-1.5 rounded overflow-hidden">
                    <div
                      className="h-full bg-[#00ff41] transition-all duration-300"
                      style={{ width: `${Math.min(100, serverHw.storage.usedPct ?? 0)}%` }}
                    />
                  </div>
                  <p className="text-[9px] text-zinc-500">
                    {serverHw.storage.freeBytes !== null ? `${formatBytes(serverHw.storage.freeBytes)} free` : 'Statfs unavailable'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Cryptographic Attestation & Host Network Bindings */}
      {serverHw && (
        <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <ShieldCheck className="w-4 h-4 text-[#00ff41]" />
              Cryptographic Runtime &amp; Hardware Binding Ledger
            </h3>
            <span className="text-[10px] text-zinc-500 uppercase">
              Active Bound Sessions: {serverHw.boundClientsCount}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] tabular-nums">
            <div className="bg-black/50 border border-[#262626] rounded p-3 space-y-1">
              <p className="text-[10px] text-zinc-500 uppercase">Combined Session Hardware Digest (SHA-256)</p>
              <p className="text-[#00ff41] break-all">
                {attestation?.sessionBindingDigest || serverHw.runtimeBindingDigest}
              </p>
            </div>
            <div className="bg-black/50 border border-[#262626] rounded p-3 space-y-1.5">
              <p className="text-[10px] text-zinc-500 uppercase flex items-center gap-1.5">
                <Wifi className="w-3 h-3" />
                Bound Network Interfaces ({serverHw.networkInterfaces.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {serverHw.networkInterfaces.slice(0, 6).map((iface, i) => (
                  <div key={`${iface.name}-${i}`} className="flex items-center justify-between text-[10px] text-zinc-300 bg-zinc-900/50 px-2 py-1 rounded">
                    <span>{iface.name} ({iface.family})</span>
                    <span className="text-zinc-500 truncate ml-2">{iface.address}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
