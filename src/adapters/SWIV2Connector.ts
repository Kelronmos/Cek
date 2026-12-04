import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/**
 * SWI-V2 & Linked Kelronmos Upstream Connector
 * Connects the local SWI application to:
 *   - https://github.com/Kelronmos/SWI-V2-Modules-11-22
 *   - https://github.com/Kelronmos/Cek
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
    return {
      ...this.manifest,
      linkedRepositories: [...(this.manifest.linkedRepositories || [])],
      productionAuthorized: false,
      sync: {
        ...this.lastSync,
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
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'SWI-Core-Connector/1.0'
          },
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
   * Connects to GitHub API for Kelronmos/SWI-V2-Modules-11-22 and all linked
   * Kelronmos repositories (including Kelronmos/Cek and Kelronmos/SWI-V1-Module-1-10).
   * Falls back safely to OFFLINE_CACHED when network is unreachable.
   */
  public async syncUpstreamRepository(timeoutMs: number = 6000): Promise<SWIV2SyncSnapshot> {
    const { owner, name, branch, url, verifiedHeadSha } = this.manifest.repository;
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SWI-Core-Connector/1.0'
    };

    const linkedConfigs = this.manifest.linkedRepositories || [];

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
        fetch(`https://raw.githubusercontent.com/${owner}/${name}/${branch}/docs/MODULE_STATUS.md`, {
          headers: { 'User-Agent': 'SWI-Core-Connector/1.0' },
          signal: controller.signal
        }),
        Promise.all(linkedConfigs.map((repo) => this.syncSingleLinkedRepo(repo, timeoutMs)))
      ]);

      clearTimeout(timer);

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
        linkedRepos: linkedFallback,
        syncedAtUtc: new Date().toISOString(),
        error: err?.name === 'AbortError' ? 'Upstream sync timed out' : err?.message || 'Network unavailable'
      };
      return { ...this.lastSync };
    }
  }
}

export const swiV2Connector = SWIV2Connector.getInstance();
