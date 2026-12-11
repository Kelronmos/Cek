/**
 * Hostinger Public API Adapter (`https://developers.hostinger.com`)
 *
 * Connects server-side (using `HOSTINGER_API_TOKEN`) to Hostinger's REST API v1
 * to inspect websites, domain portfolio, and DNS zone records for `cek.swi-sms.si`
 * and peer `swi-sms.si` subdomains (`swi-sms.si`, `africa.swi-sms.si`, `bw.swi-sms.si`).
 *
 * Security & Authority Invariants:
 * - Token is read strictly from `process.env.HOSTINGER_API_TOKEN` (or `HOSTINGER_TOKEN`).
 * - Never exposes, logs, or serializes the token to clients.
 * - Fails closed when unconfigured (`TOKEN_NOT_CONFIGURED`) or offline (`OFFLINE_OR_ERROR`)
 *   without returning fabricated mock records.
 * - Observational API sync NEVER grants execution or production authorization.
 */

export type HostingerConnectionStatus =
  | 'IDLE'
  | 'ONLINE_VERIFIED'
  | 'TOKEN_NOT_CONFIGURED'
  | 'OFFLINE_OR_ERROR';

export interface HostingerWebsiteRecord {
  domain: string;
  username?: string;
  isActive?: boolean;
  vhostType?: string;
  rootDirectory?: string;
  phpVersion?: string;
  createdAt?: string;
}

export interface HostingerDomainRecord {
  domain: string;
  type?: string;
  status?: string;
  expiresAt?: string;
  autoRenew?: boolean;
}

export interface HostingerDnsRecord {
  name: string;
  type: string;
  ttl?: number;
  records: Array<{ content: string; is_disabled?: boolean }>;
}

export interface HostingerStatusPayload {
  provider: 'Hostinger';
  apiBaseUrl: 'https://developers.hostinger.com';
  hostedDomain: 'cek.swi-sms.si';
  rootDomain: 'swi-sms.si';
  websiteDomain: string;
  tokenConfigured: boolean;
  accountUsernameConfigured: boolean;
  gitAutoDeployConfigured: boolean;
  connectionStatus: HostingerConnectionStatus;
  syncedAtUtc: string | null;
  websites: HostingerWebsiteRecord[];
  domains: HostingerDomainRecord[];
  dnsZoneDomain: string;
  dnsRecords: HostingerDnsRecord[];
  error?: string;
  authorityEstablished: false;
  executionPermitted: false;
  productionAuthorized: false;
}

export interface HostingerGitDeployResult {
  triggered: boolean;
  status: 'DEPLOYED' | 'NOT_CONFIGURED' | 'FAILED';
  domain: string;
  username?: string;
  repositoryUrl: string;
  branch: string;
  httpStatus?: number;
  message: string;
  triggeredAtUtc: string;
}

const HOSTNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const ACCOUNT_USERNAME_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export function isValidDomainName(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  return HOSTNAME_REGEX.test(domain.trim());
}

export function getConfiguredHostingerToken(): string | undefined {
  const token = (process.env.HOSTINGER_API_TOKEN || process.env.HOSTINGER_TOKEN || '').trim();
  return token.length > 0 ? token : undefined;
}

export function getConfiguredHostingerAccountUsername(): string | undefined {
  const username = (process.env.HOSTINGER_ACCOUNT_USERNAME || '').trim();
  return username.length > 0 ? username : undefined;
}

export function getConfiguredHostingerWebsiteDomain(): string {
  const configured = (process.env.HOSTINGER_WEBSITE_DOMAIN || '').trim().toLowerCase();
  return configured && isValidDomainName(configured) ? configured : 'cek.swi-sms.si';
}

export function buildHostingerApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'SWI-Core-Hostinger-Adapter/1.0'
  };
  const token = getConfiguredHostingerToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function normalizeArrayResponse<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    return raw as T[];
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.websites)) return obj.websites as T[];
    if (Array.isArray(obj.domains)) return obj.domains as T[];
    if (Array.isArray(obj.records)) return obj.records as T[];
  }
  return [];
}

export class HostingerAdapter {
  private static _instance: HostingerAdapter;
  private readonly apiBaseUrl = 'https://developers.hostinger.com' as const;
  private connectionStatus: HostingerConnectionStatus = 'IDLE';
  private syncedAtUtc: string | null = null;
  private websites: HostingerWebsiteRecord[] = [];
  private domains: HostingerDomainRecord[] = [];
  private dnsZoneDomain = 'swi-sms.si';
  private dnsRecords: HostingerDnsRecord[] = [];
  private lastError: string | undefined = undefined;

  constructor() {
    if (HostingerAdapter._instance) {
      return HostingerAdapter._instance;
    }
    HostingerAdapter._instance = this;
  }

  public static getInstance(): HostingerAdapter {
    if (!HostingerAdapter._instance) {
      HostingerAdapter._instance = new HostingerAdapter();
    }
    return HostingerAdapter._instance;
  }

  public getStatus(): HostingerStatusPayload {
    const tokenConfigured = Boolean(getConfiguredHostingerToken());
    const websiteDomain = getConfiguredHostingerWebsiteDomain();
    const resolvedUsername =
      getConfiguredHostingerAccountUsername() ||
      this.websites.find((w) => w.domain.toLowerCase() === websiteDomain && w.username)?.username;
    const accountUsernameConfigured = Boolean(resolvedUsername);
    const effectiveStatus: HostingerConnectionStatus = !tokenConfigured
      ? 'TOKEN_NOT_CONFIGURED'
      : this.connectionStatus === 'TOKEN_NOT_CONFIGURED'
        ? 'IDLE'
        : this.connectionStatus;

    return {
      provider: 'Hostinger',
      apiBaseUrl: this.apiBaseUrl,
      hostedDomain: 'cek.swi-sms.si',
      rootDomain: 'swi-sms.si',
      websiteDomain,
      tokenConfigured,
      accountUsernameConfigured,
      gitAutoDeployConfigured: tokenConfigured && accountUsernameConfigured,
      connectionStatus: effectiveStatus,
      syncedAtUtc: this.syncedAtUtc,
      websites: this.websites.map((w) => ({ ...w })),
      domains: this.domains.map((d) => ({ ...d })),
      dnsZoneDomain: this.dnsZoneDomain,
      dnsRecords: this.dnsRecords.map((r) => ({ ...r, records: r.records.map((x) => ({ ...x })) })),
      ...(this.lastError ? { error: this.lastError } : {}),
      authorityEstablished: false,
      executionPermitted: false,
      productionAuthorized: false
    };
  }

  public async deployWebsiteGitRepository(options: {
    domain?: string;
    username?: string;
    repositoryUrl?: string;
    branch?: string;
    timeoutMs?: number;
  } = {}): Promise<HostingerGitDeployResult> {
    const domain = (options.domain || getConfiguredHostingerWebsiteDomain()).trim().toLowerCase();
    const repositoryUrl = (options.repositoryUrl || 'https://github.com/Kelronmos/Cek.git').trim();
    const branch = (options.branch || 'main').trim();
    const timeoutMs = options.timeoutMs ?? 10000;
    const nowUtc = new Date().toISOString();

    if (!isValidDomainName(domain)) {
      return {
        triggered: false,
        status: 'FAILED',
        domain,
        repositoryUrl,
        branch,
        message: 'Invalid Hostinger website domain name.',
        triggeredAtUtc: nowUtc
      };
    }

    const token = getConfiguredHostingerToken();
    const resolvedUsername = (
      options.username ||
      getConfiguredHostingerAccountUsername() ||
      this.websites.find((w) => w.domain.toLowerCase() === domain && w.username)?.username ||
      ''
    ).trim();

    if (!token || !resolvedUsername) {
      return {
        triggered: false,
        status: 'NOT_CONFIGURED',
        domain,
        repositoryUrl,
        branch,
        message: !token
          ? 'HOSTINGER_API_TOKEN is not configured; skipped remote Hostinger deploy.'
          : 'HOSTINGER_ACCOUNT_USERNAME is not configured; skipped remote Hostinger Git deploy.',
        triggeredAtUtc: nowUtc
      };
    }

    if (!ACCOUNT_USERNAME_REGEX.test(resolvedUsername)) {
      return {
        triggered: false,
        status: 'FAILED',
        domain,
        repositoryUrl,
        branch,
        message: 'Invalid HOSTINGER_ACCOUNT_USERNAME format.',
        triggeredAtUtc: nowUtc
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const endpoint = `${this.apiBaseUrl}/api/hosting/v1/accounts/${encodeURIComponent(resolvedUsername)}/websites/${encodeURIComponent(domain)}/git/repositories/deploy`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: buildHostingerApiHeaders(),
        body: JSON.stringify({
          repository_url: repositoryUrl,
          branch
        }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = (await res.text().catch(() => '')).slice(0, 240);
        return {
          triggered: false,
          status: 'FAILED',
          domain,
          username: resolvedUsername,
          repositoryUrl,
          branch,
          httpStatus: res.status,
          message: `Hostinger Git deploy rejected (HTTP ${res.status})${errText ? `: ${errText}` : ''}`,
          triggeredAtUtc: new Date().toISOString()
        };
      }

      return {
        triggered: true,
        status: 'DEPLOYED',
        domain,
        username: resolvedUsername,
        repositoryUrl,
        branch,
        httpStatus: res.status,
        message: `Triggered Hostinger Git deploy for ${domain} from ${branch}.`,
        triggeredAtUtc: new Date().toISOString()
      };
    } catch (err: any) {
      clearTimeout(timer);
      return {
        triggered: false,
        status: 'FAILED',
        domain,
        username: resolvedUsername,
        repositoryUrl,
        branch,
        message:
          err?.name === 'AbortError'
            ? 'Hostinger Git deploy request timed out.'
            : err?.message || 'Hostinger Git deploy request failed.',
        triggeredAtUtc: new Date().toISOString()
      };
    }
  }

  public async getGitAutoDeploymentSettings(options: {
    domain?: string;
    username?: string;
    timeoutMs?: number;
  } = {}): Promise<{ domain: string; settings: unknown; syncedAtUtc: string }> {
    const domain = (options.domain || getConfiguredHostingerWebsiteDomain()).trim().toLowerCase();
    if (!isValidDomainName(domain)) {
      throw new Error('Invalid domain name format.');
    }
    const token = getConfiguredHostingerToken();
    if (!token) {
      throw new Error('HOSTINGER_API_TOKEN is not configured on the server.');
    }
    const resolvedUsername = (
      options.username ||
      getConfiguredHostingerAccountUsername() ||
      this.websites.find((w) => w.domain.toLowerCase() === domain && w.username)?.username ||
      ''
    ).trim();
    if (!resolvedUsername || !ACCOUNT_USERNAME_REGEX.test(resolvedUsername)) {
      throw new Error('HOSTINGER_ACCOUNT_USERNAME is not configured or invalid.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 7000);
    const endpoint = `${this.apiBaseUrl}/api/hosting/v1/accounts/${encodeURIComponent(resolvedUsername)}/websites/${encodeURIComponent(domain)}/git/auto-deployments/settings`;
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: buildHostingerApiHeaders(),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`Hostinger Git auto-deployment settings API returned HTTP ${res.status}`);
      }
      return {
        domain,
        settings: await res.json(),
        syncedAtUtc: new Date().toISOString()
      };
    } catch (err: any) {
      clearTimeout(timer);
      throw new Error(
        err?.name === 'AbortError'
          ? 'Hostinger Git auto-deployment settings request timed out'
          : err?.message || 'Hostinger Git auto-deployment settings request failed'
      );
    }
  }

  public async fetchDnsZone(domain: string = 'swi-sms.si', timeoutMs: number = 7000): Promise<{
    domain: string;
    records: HostingerDnsRecord[];
    syncedAtUtc: string;
  }> {
    const cleanDomain = domain.trim().toLowerCase();
    if (!isValidDomainName(cleanDomain)) {
      throw new Error('Invalid domain name format.');
    }
    const token = getConfiguredHostingerToken();
    if (!token) {
      throw new Error('HOSTINGER_API_TOKEN is not configured on the server.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.apiBaseUrl}/api/dns/v1/zones/${encodeURIComponent(cleanDomain)}`, {
        method: 'GET',
        headers: buildHostingerApiHeaders(),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`Hostinger DNS API returned HTTP ${res.status}`);
      }
      const raw = await res.json();
      const rawRecords = normalizeArrayResponse<any>(raw);
      const records: HostingerDnsRecord[] = rawRecords.map((r) => ({
        name: String(r.name ?? '@'),
        type: String(r.type ?? 'UNKNOWN'),
        ttl: typeof r.ttl === 'number' ? r.ttl : undefined,
        records: Array.isArray(r.records)
          ? r.records.map((item: any) => ({
              content: String(item?.content ?? ''),
              is_disabled: Boolean(item?.is_disabled)
            }))
          : []
      }));

      this.dnsZoneDomain = cleanDomain;
      this.dnsRecords = records;
      return {
        domain: cleanDomain,
        records,
        syncedAtUtc: new Date().toISOString()
      };
    } catch (err: any) {
      clearTimeout(timer);
      throw new Error(err?.name === 'AbortError' ? 'Hostinger DNS request timed out' : err?.message || 'Hostinger DNS request failed');
    }
  }

  public async syncHostingerAccount(
    dnsDomain: string = 'swi-sms.si',
    timeoutMs: number = 7000
  ): Promise<HostingerStatusPayload> {
    const cleanDomain = dnsDomain.trim().toLowerCase();
    if (!isValidDomainName(cleanDomain)) {
      this.connectionStatus = 'OFFLINE_OR_ERROR';
      this.lastError = 'Invalid domain name requested for Hostinger DNS inspection.';
      this.syncedAtUtc = new Date().toISOString();
      return this.getStatus();
    }

    const token = getConfiguredHostingerToken();
    if (!token) {
      this.connectionStatus = 'TOKEN_NOT_CONFIGURED';
      this.websites = [];
      this.domains = [];
      this.dnsRecords = [];
      this.lastError = 'Set HOSTINGER_API_TOKEN in server environment to query Hostinger API.';
      this.syncedAtUtc = new Date().toISOString();
      return this.getStatus();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = buildHostingerApiHeaders();

    try {
      const [websitesRes, portfolioRes, dnsRes] = await Promise.all([
        fetch(`${this.apiBaseUrl}/api/hosting/v1/websites`, { method: 'GET', headers, signal: controller.signal }),
        fetch(`${this.apiBaseUrl}/api/domains/v1/portfolio`, { method: 'GET', headers, signal: controller.signal }),
        fetch(`${this.apiBaseUrl}/api/dns/v1/zones/${encodeURIComponent(cleanDomain)}`, {
          method: 'GET',
          headers,
          signal: controller.signal
        })
      ]);
      clearTimeout(timer);

      if (!websitesRes.ok && !portfolioRes.ok && !dnsRes.ok) {
        throw new Error(
          `Hostinger API rejected requests (websites=${websitesRes.status}, domains=${portfolioRes.status}, dns=${dnsRes.status})`
        );
      }

      const websitesList: HostingerWebsiteRecord[] = websitesRes.ok
        ? normalizeArrayResponse<any>(await websitesRes.json()).map((w) => ({
            domain: String(w.domain || w.vhost || ''),
            username: w.username ? String(w.username) : undefined,
            isActive: typeof w.is_active === 'boolean' ? w.is_active : typeof w.isActive === 'boolean' ? w.isActive : undefined,
            vhostType: w.vhost_type ? String(w.vhost_type) : w.type ? String(w.type) : undefined,
            rootDirectory: w.root_directory ? String(w.root_directory) : undefined,
            phpVersion: w.php_version ? String(w.php_version) : undefined,
            createdAt: w.created_at ? String(w.created_at) : undefined
          }))
        : [];

      const domainsList: HostingerDomainRecord[] = portfolioRes.ok
        ? normalizeArrayResponse<any>(await portfolioRes.json()).map((d) => ({
            domain: String(d.domain || ''),
            type: d.type ? String(d.type) : undefined,
            status: d.status ? String(d.status) : undefined,
            expiresAt: d.expires_at ? String(d.expires_at) : undefined,
            autoRenew: typeof d.auto_renew === 'boolean' ? d.auto_renew : undefined
          }))
        : [];

      const dnsRecordsList: HostingerDnsRecord[] = dnsRes.ok
        ? normalizeArrayResponse<any>(await dnsRes.json()).map((r) => ({
            name: String(r.name ?? '@'),
            type: String(r.type ?? 'UNKNOWN'),
            ttl: typeof r.ttl === 'number' ? r.ttl : undefined,
            records: Array.isArray(r.records)
              ? r.records.map((item: any) => ({
                  content: String(item?.content ?? ''),
                  is_disabled: Boolean(item?.is_disabled)
                }))
              : []
          }))
        : [];

      this.websites = websitesList;
      this.domains = domainsList;
      this.dnsZoneDomain = cleanDomain;
      this.dnsRecords = dnsRecordsList;
      this.connectionStatus = 'ONLINE_VERIFIED';
      this.lastError = undefined;
      this.syncedAtUtc = new Date().toISOString();
      return this.getStatus();
    } catch (err: any) {
      clearTimeout(timer);
      this.connectionStatus = 'OFFLINE_OR_ERROR';
      this.lastError =
        err?.name === 'AbortError'
          ? 'Hostinger API request timed out'
          : err?.message || 'Hostinger API unreachable';
      this.syncedAtUtc = new Date().toISOString();
      return this.getStatus();
    }
  }
}

export const hostingerAdapter = HostingerAdapter.getInstance();
