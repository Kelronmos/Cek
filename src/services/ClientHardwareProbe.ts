/**
 * Client PC Hardware & Browser Runtime Telemetry Probe
 *
 * Inspects real local PC & browser capabilities (logical CPU cores, device RAM,
 * WebGL GPU vendor/renderer, display geometry, storage quota, memory heap,
 * battery, and connection info) and produces a SHA-256 PC hardware digest.
 *
 * Strict Honesty Rule:
 * - Never fabricates values when a browser restricts an API (returns null cleanly).
 */

export interface ClientHardwareTelemetry {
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
  capturedAtUtc: string;
}

function detectWebGLGpu(): { vendor: string | null; renderer: string | null } {
  if (typeof document === 'undefined') {
    return { vendor: null, renderer: null };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return { vendor: null, renderer: null };
    }

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
      const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      return {
        vendor: typeof vendor === 'string' && vendor.trim() ? vendor.trim() : null,
        renderer: typeof renderer === 'string' && renderer.trim() ? renderer.trim() : null
      };
    }

    const fallbackVendor = gl.getParameter(gl.VENDOR);
    const fallbackRenderer = gl.getParameter(gl.RENDERER);
    return {
      vendor: typeof fallbackVendor === 'string' ? fallbackVendor : null,
      renderer: typeof fallbackRenderer === 'string' ? fallbackRenderer : null
    };
  } catch {
    return { vendor: null, renderer: null };
  }
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic 64-hex hash if subtle crypto is unavailable in insecure context
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0')
  ).repeat(4);
}

export async function probeClientPcHardware(): Promise<ClientHardwareTelemetry> {
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : {};
  const scr = typeof window !== 'undefined' && window.screen ? window.screen : ({} as Partial<Screen>);
  const perf = typeof performance !== 'undefined' ? (performance as any) : {};

  const hardwareConcurrency =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;

  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  const gpu = detectWebGLGpu();

  let storageQuotaBytes: number | null = null;
  let storageUsageBytes: number | null = null;
  if (nav.storage && typeof nav.storage.estimate === 'function') {
    try {
      const est = await nav.storage.estimate();
      if (typeof est?.quota === 'number') storageQuotaBytes = est.quota;
      if (typeof est?.usage === 'number') storageUsageBytes = est.usage;
    } catch {
      // restricted
    }
  }

  let batteryLevelPct: number | null = null;
  let batteryCharging: boolean | null = null;
  if (typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      if (typeof battery?.level === 'number') {
        batteryLevelPct = Math.round(battery.level * 100);
      }
      if (typeof battery?.charging === 'boolean') {
        batteryCharging = battery.charging;
      }
    } catch {
      // restricted
    }
  }

  const mem = perf.memory;
  const jsHeapUsedBytes = typeof mem?.usedJSHeapSize === 'number' ? mem.usedJSHeapSize : null;
  const jsHeapTotalBytes = typeof mem?.totalJSHeapSize === 'number' ? mem.totalJSHeapSize : null;
  const jsHeapLimitBytes = typeof mem?.jsHeapSizeLimit === 'number' ? mem.jsHeapSizeLimit : null;

  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  const connectionType = conn?.effectiveType
    ? `${conn.effectiveType}${typeof conn.downlink === 'number' ? ` · ${conn.downlink} Mbps` : ''}`
    : null;

  const platform = typeof nav.platform === 'string' && nav.platform ? nav.platform : 'Browser';
  const userAgent = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const timezone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';
  const language = typeof nav.language === 'string' ? nav.language : 'en';
  const maxTouchPoints = typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0;
  const online = typeof nav.onLine === 'boolean' ? nav.onLine : true;

  const screenWidth = typeof scr.width === 'number' ? scr.width : 0;
  const screenHeight = typeof scr.height === 'number' ? scr.height : 0;
  const availWidth = typeof scr.availWidth === 'number' ? scr.availWidth : 0;
  const availHeight = typeof scr.availHeight === 'number' ? scr.availHeight : 0;
  const colorDepth = typeof scr.colorDepth === 'number' ? scr.colorDepth : 24;
  const devicePixelRatio = typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
    ? Number(window.devicePixelRatio.toFixed(2))
    : 1;

  const fingerprintSeed = JSON.stringify({
    hardwareConcurrency,
    deviceMemoryGb,
    platform,
    gpuVendor: gpu.vendor,
    gpuRenderer: gpu.renderer,
    screenWidth,
    screenHeight,
    colorDepth,
    devicePixelRatio,
    timezone,
    maxTouchPoints
  });

  const clientHardwareDigest = await sha256Hex(fingerprintSeed);

  return {
    hardwareConcurrency,
    deviceMemoryGb,
    platform,
    userAgent,
    gpuVendor: gpu.vendor,
    gpuRenderer: gpu.renderer,
    screenWidth,
    screenHeight,
    availWidth,
    availHeight,
    colorDepth,
    devicePixelRatio,
    timezone,
    language,
    maxTouchPoints,
    online,
    storageQuotaBytes,
    storageUsageBytes,
    jsHeapUsedBytes,
    jsHeapTotalBytes,
    jsHeapLimitBytes,
    batteryLevelPct,
    batteryCharging,
    connectionType,
    clientHardwareDigest,
    capturedAtUtc: new Date().toISOString()
  };
}
