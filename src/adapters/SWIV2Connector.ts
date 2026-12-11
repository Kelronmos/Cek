import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/**
 * Kelronmos/Cek Primary Repository & SWI-V2 Governing Spine Connector
 * Bound primary repository:
 *   - https://github.com/Kelronmos/Cek
 * Connected governing & lineage repositories:
 *   - https://github.com/Kelronmos/SWI-V2-Modules-11-22
 *   - https://github.com/Kelronmos/SWI-V1-Module-1-10
 *
 * Preserves strict provenance & authority boundaries:
 * - Syncing or fetching upstream repository metadata is strictly OBSERVATIONAL.
 * - M11 historical seal ≠ M12–M22 completion.
 * - M11–22 status ≠ production_authorized.
 * - Offline mode degrades gracefully to local cached manifest and explicitly reports OFFLINE_CACHED.
 */

export interface SWIV2ModuleDescriptor {
  id: string;
  packagePath: string;
  name: string;
  status: string;
  contractId: string | null;
  notes: string;
}

export interface LinkedRepositoryConfig {
  id: string;
  owner: string;
  name: string;
  url: string;
  branch: string;
  verifiedHeadSha: string;
  role: string;
}

export interface LinkedRepositorySyncSnapshot {
  id: string;
  owner: string;
  name: string;
  url: string;
  branch: string;
  role: string;
  connectionStatus: 'ONLINE_VERIFIED' | 'OFFLINE_CACHED';
  localBaselineSha: string;
  remoteHeadSha: string | null;
  headAligned: boolean;
  updateAvailable: boolean;
  lastCommitMessage: string | null;
  lastCommitAuthor: string | null;
  lastCommitDate: string | null;
  syncedAtUtc: string;
  error?: string;
}

export interface SWIV2SyncSnapshot {
  connectionStatus: 'ONLINE_VERIFIED' | 'OFFLINE_CACHED' | 'SYNC_ERROR';
  repositoryUrl: string;
  branch: string;
  localBaselineSha: string;
  remoteHeadSha: string | null;
  headAligned: boolean;
  lastCommitMessage: string | null;
  lastCommitAuthor: string | null;
  lastCommitDate: string | null;
  branchesCount: number | null;
  availableBranches: string[];
  remoteModuleStatusSnippet: string | null;
  githubTokenConfigured: boolean;
  githubAuthMode: 'TOKEN_AUTHENTICATED' | 'UNAUTHENTICATED_PUBLIC';
  rateLimitRemaining: number | null;
  linkedRepos: LinkedRepositorySyncSnapshot[];
  syncedAtUtc: string;
  error?: string;
}

export interface SWIV2StatusPayload {
  schema: string;
  ownerIdentity?: {
    githubHandle: string;
    authorName: string;
    authorEmail: string;
  };
  repository: {
    owner: string;
    name: string;
    url: string;
    gitUrl: string;
    branch: string;
    verifiedHeadSha: string;
    license: string;
  };
  linkedRepositories: LinkedRepositoryConfig[];
  cekIntegration?: {
    contractIds: string[];
    upstreamSourceRepo: string;
    geometrySpecRepo: string;
    classification: string;
    authorityEstablished: false;
    executionPermitted: false;
  };
  governingFormula: string;
  nonClaims: string[];
  productionAuthorized: false;
  modules: SWIV2ModuleDescriptor[];
  sync: SWIV2SyncSnapshot;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadStaticManifest(): Omit<SWIV2StatusPayload, 'sync'> {
  const configPath = path.resolve(__dirname, '../../config/swi-v2-connection.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  return JSON.parse(raw);
}

export function getConfiguredGitHubToken(): string | undefined {
  const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  return token.length > 0 ? token : undefined;
}

export function buildGitHubApiHeaders(includeAcceptJson: boolean = true): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'SWI-Core-Connector/1.0'
  };
  if (includeAcceptJson) {
    headers.Accept = 'application/vnd.github+json';
    headers['X-GitHub-Api-Version'] = '2022-11-28';
  }
  const token = getConfiguredGitHubToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export class SWIV2Connector {
  private static _instance: SWIV2Connector;
  private manifest: Omit<SWIV2StatusPayload, 'sync'>;
  private lastSync: SWIV2SyncSnapshot;

  constructor() {
    if (SWIV2Connector._instance) {
      return SWIV2Connector._instance;
    }
    SWIV2Connector._instance = this;
    this.manifest = loadStaticManifest();
    const initialLinked = (this.manifest.linkedRepositories || []).map((repo) => ({
      id: repo.id,
      owner: repo.owner,
      name: repo.name,
      url: repo.url,
      branch: repo.branch,
      role: repo.role,
      connectionStatus: 'OFFLINE_CACHED' as const,
      localBaselineSha: repo.verifiedHeadSha,
      remoteHeadSha: null,
      headAligned: false,
      updateAvailable: false,
      lastCommitMessage: null,
      lastCommitAuthor: null,
      lastCommitDate: null,
      syncedAtUtc: new Date().toISOString()
    }));

    const hasToken = Boolean(getConfiguredGitHubToken());
    this.lastSync = {
      connectionStatus: 'OFFLINE_CACHED',
      repositoryUrl: this.manifest.repository.url,
      branch: this.manifest.repository.branch,
      localBaselineSha: this.manifest.repository.verifiedHeadSha,
      remoteHeadSha: null,
      headAligned: false,
      lastCommitMessage: null,
      lastCommitAuthor: null,
      lastCommitDate: null,
      branchesCount: null,
      availableBranches: [],
      remoteModuleStatusSnippet: null,
      githubTokenConfigured: hasToken,
      githubAuthMode: hasToken ? 'TOKEN_AUTHENTICATED' : 'UNAUTHENTICATED_PUBLIC',
      rateLimitRemaining: null,
      linkedRepos: initialLinked,
      syncedAtUtc: new Date().toISOString()
    };
  }

  public static getInstance(): SWIV2Connector {
    if (!SWIV2Connector._instance) {
      SWIV2Connector._instance = new SWIV2Connector();
    }
    return SWIV2Connector._instance;
  }

  public getStatus(): SWIV2StatusPayload {
    const hasToken = Boolean(getConfiguredGitHubToken());
    return {
      ...this.manifest,
      linkedRepositories: [...(this.manifest.linkedRepositories || [])],
      productionAuthorized: false,
      sync: {
        ...this.lastSync,
        githubTokenConfigured: hasToken,
        githubAuthMode: hasToken ? 'TOKEN_AUTHENTICATED' : 'UNAUTHENTICATED_PUBLIC',
        linkedRepos: this.lastSync.linkedRepos.map((r) => ({ ...r }))
      }
    };
  }

  public getModules(): SWIV2ModuleDescriptor[] {
    return [...this.manifest.modules];
  }

  private async syncSingleLinkedRepo(
    repo: LinkedRepositoryConfig,
    timeoutMs: number
  ): Promise<LinkedRepositorySyncSnapshot> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const nowUtc = new Date().toISOString();

    try {
      const res = await fetch(
        `https://api.github.com/repos/${repo.owner}/${repo.name}/commits/${repo.branch}`,
        {
          headers: buildGitHubApiHeaders(true),
          signal: controller.signal
        }
      );
      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        sha: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
      };

      const remoteSha = data.sha;
      return {
        id: repo.id,
        owner: repo.owner,
        name: repo.name,
        url: repo.url,
        branch: repo.branch,
        role: repo.role,
        connectionStatus: 'ONLINE_VERIFIED',
        localBaselineSha: repo.verifiedHeadSha,
        remoteHeadSha: remoteSha,
        headAligned: remoteSha === repo.verifiedHeadSha,
        updateAvailable: remoteSha !== repo.verifiedHeadSha,
        lastCommitMessage: data.commit?.message?.split('\n')[0] || null,
        lastCommitAuthor: data.commit?.author?.name || null,
        lastCommitDate: data.commit?.author?.date || null,
        syncedAtUtc: nowUtc
      };
    } catch (err: any) {
      clearTimeout(timer);
      return {
        id: repo.id,
        owner: repo.owner,
        name: repo.name,
        url: repo.url,
        branch: repo.branch,
        role: repo.role,
        connectionStatus: 'OFFLINE_CACHED',
        localBaselineSha: repo.verifiedHeadSha,
        remoteHeadSha: null,
        headAligned: false,
        updateAvailable: false,
        lastCommitMessage: null,
        lastCommitAuthor: null,
        lastCommitDate: null,
        syncedAtUtc: nowUtc,
        error: err?.name === 'AbortError' ? 'Upstream sync timed out' : err?.message || 'Network unavailable'
      };
    }
  }

  /**
   * Connects to GitHub API for primary bound repo Kelronmos/Cek and all linked
   * Kelronmos repositories (Kelronmos/SWI-V2-Modules-11-22 and Kelronmos/SWI-V1-Module-1-10).
   * Falls back safely to OFFLINE_CACHED when network is unreachable.
   */
  public async syncUpstreamRepository(timeoutMs: number = 6000): Promise<SWIV2SyncSnapshot> {
    const { owner, name, branch, url, verifiedHeadSha } = this.manifest.repository;
    const headers = buildGitHubApiHeaders(true);
    const rawHeaders = buildGitHubApiHeaders(false);
    const hasToken = Boolean(getConfiguredGitHubToken());
    const authMode = hasToken ? 'TOKEN_AUTHENTICATED' : 'UNAUTHENTICATED_PUBLIC';

    const linkedConfigs = this.manifest.linkedRepositories || [];
    const swiV2Repo = linkedConfigs.find((r) => r.id === 'swi-v2') || {
      owner: 'Kelronmos',
      name: 'SWI-V2-Modules-11-22',
      branch: 'main'
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const [commitRes, branchesRes, moduleStatusRes, linkedResults] = await Promise.all([
        fetch(`https://api.github.com/repos/${owner}/${name}/commits/${branch}`, {
          headers,
          signal: controller.signal
        }),
        fetch(`https://api.github.com/repos/${owner}/${name}/branches?per_page=100`, {
          headers,
          signal: controller.signal
        }),
        fetch(
          `https://raw.githubusercontent.com/${swiV2Repo.owner}/${swiV2Repo.name}/${swiV2Repo.branch}/docs/MODULE_STATUS.md`,
          {
            headers: rawHeaders,
            signal: controller.signal
          }
        ),
        Promise.all(linkedConfigs.map((repo) => this.syncSingleLinkedRepo(repo, timeoutMs)))
      ]);

      clearTimeout(timer);

      const rateLimitHeader = commitRes.headers.get('x-ratelimit-remaining');
      const parsedRateLimit = rateLimitHeader !== null ? Number(rateLimitHeader) : NaN;
      const rateLimitRemaining = Number.isFinite(parsedRateLimit) ? parsedRateLimit : null;

      if (!commitRes.ok) {
        throw new Error(`GitHub API commit fetch failed: HTTP ${commitRes.status}`);
      }

      const commitData = (await commitRes.json()) as {
        sha: string;
        commit?: {
          message?: string;
          author?: { name?: string; date?: string };
        };
      };

      let availableBranches: string[] = [];
      if (branchesRes.ok) {
        const branchesData = (await branchesRes.json()) as Array<{ name: string }>;
        availableBranches = branchesData.map((b) => b.name);
      }

      let moduleStatusSnippet: string | null = null;
      if (moduleStatusRes.ok) {
        const text = await moduleStatusRes.text();
        moduleStatusSnippet = text.slice(0, 2000);
      }

      const remoteSha = commitData.sha;
      this.lastSync = {
        connectionStatus: 'ONLINE_VERIFIED',
        repositoryUrl: url,
        branch,
        localBaselineSha: verifiedHeadSha,
        remoteHeadSha: remoteSha,
        headAligned: remoteSha === verifiedHeadSha,
        lastCommitMessage: commitData.commit?.message?.split('\n')[0] || null,
        lastCommitAuthor: commitData.commit?.author?.name || null,
        lastCommitDate: commitData.commit?.author?.date || null,
        branchesCount: availableBranches.length > 0 ? availableBranches.length : null,
        availableBranches,
        remoteModuleStatusSnippet: moduleStatusSnippet,
        githubTokenConfigured: hasToken,
        githubAuthMode: authMode,
        rateLimitRemaining,
        linkedRepos: linkedResults,
        syncedAtUtc: new Date().toISOString()
      };

      return { ...this.lastSync };
    } catch (err: any) {
      const linkedFallback = await Promise.all(
        linkedConfigs.map((repo) => this.syncSingleLinkedRepo(repo, timeoutMs))
      ).catch(() => this.lastSync.linkedRepos);

      this.lastSync = {
        ...this.lastSync,
        connectionStatus: 'OFFLINE_CACHED',
        githubTokenConfigured: hasToken,
        githubAuthMode: authMode,
        linkedRepos: linkedFallback,
        syncedAtUtc: new Date().toISOString(),
        error: err?.name === 'AbortError' ? 'Upstream sync timed out' : err?.message || 'Network unavailable'
      };
      return { ...this.lastSync };
    }
  }
}

export const swiV2Connector = SWIV2Connector.getInstance();
