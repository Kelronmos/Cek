import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import {
  hostingerAdapter,
  getConfiguredHostingerToken,
  getConfiguredHostingerAccountUsername,
  getConfiguredHostingerWebsiteDomain,
  type HostingerGitDeployResult
} from '../adapters/HostingerAdapter.ts';
import type { SWIV2SyncSnapshot } from '../adapters/SWIV2Connector.ts';

/**
 * Automated public_html Pipeline Orchestrator (Kelronmos/Cek -> cek.swi-sms.si)
 *
 * Security & Reliability Invariants:
 * - GitHub webhooks are verified via timing-safe HMAC-SHA256 over raw request bytes.
 * - Single-flight concurrency lock prevents overlapping builds or public_html corruption.
 * - Fail-closed verification gate: TypeScript lint and unit tests run via fixed
 *   non-interpolated commands before public_html rebuild or Hostinger publish.
 * - Commits tagged `[skip ci]` or authored by `github-actions[bot]` are ignored to
 *   prevent infinite webhook rebuild loops.
 * - Automated deployment NEVER grants runtime production_authorized or authorityEstablished.
 */

export type PipelineTriggerSource = 'github_webhook' | 'upstream_sync' | 'manual';

export type PipelineStageStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'PASSED'
  | 'FAILED'
  | 'SKIPPED'
  | 'NOT_CONFIGURED';

export type PipelineRunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface PipelineStageResult {
  status: PipelineStageStatus;
  durationMs: number;
  summary: string;
}

export interface PipelineRunRecord {
  id: string;
  trigger: PipelineTriggerSource;
  status: PipelineRunStatus;
  commitSha: string | null;
  branch: string;
  commitMessage: string | null;
  actor: string | null;
  startedAtUtc: string;
  finishedAtUtc: string | null;
  durationMs: number | null;
  publicHtmlDigest: string | null;
  publicHtmlChanged: boolean;
  error?: string;
  stages: {
    lint: PipelineStageResult;
    test: PipelineStageResult;
    build: PipelineStageResult;
    hostingerDeploy: PipelineStageResult;
  };
}

export interface AutoUpdaterStatusPayload {
  provider: 'Kelronmos/Cek -> Hostinger cek.swi-sms.si';
  websiteDomain: string;
  isRunning: boolean;
  queuedPendingRun: boolean;
  activeRunId: string | null;
  webhookSecretConfigured: boolean;
  hostingerDeployConfigured: boolean;
  githubWorkflowPath: '.github/workflows/auto-update-public-html.yml';
  lastVerifiedCommitSha: string | null;
  lastSuccessfulBuildUtc: string | null;
  publicHtmlDigest: string | null;
  publicHtmlExists: boolean;
  totalRuns: number;
  runs: PipelineRunRecord[];
  authorityEstablished: false;
  productionAuthorized: false;
}

export interface TriggerPipelineOptions {
  trigger: PipelineTriggerSource;
  commitSha?: string | null;
  branch?: string;
  commitMessage?: string | null;
  actor?: string | null;
  syncRepoFirst?: boolean;
}

export interface TriggerPipelineOutcome {
  accepted: boolean;
  alreadyRunning: boolean;
  queued: boolean;
  runId: string;
  run?: PipelineRunRecord;
  status: AutoUpdaterStatusPayload;
}

export type FixedPipelineStep = 'lint' | 'test' | 'build' | 'git_ff_pull';

export interface StepExecResult {
  ok: boolean;
  durationMs: number;
  summary: string;
}

export type PipelineStepExecutor = (step: FixedPipelineStep) => Promise<StepExecResult>;
export type HostingerDeployFn = (options: {
  domain?: string;
  repositoryUrl?: string;
  branch?: string;
}) => Promise<HostingerGitDeployResult>;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_PUBLIC_HTML_DIR = path.join(PROJECT_ROOT, 'public_html');
const DEFAULT_HISTORY_PATH = path.join(PROJECT_ROOT, 'public_html_pipeline_history.json');
const MAX_HISTORY_RUNS = 25;

interface PersistedPipelineState {
  lastVerifiedCommitSha: string | null;
  lastSuccessfulBuildUtc: string | null;
  publicHtmlDigest: string | null;
  runs: PipelineRunRecord[];
}

export function getConfiguredGitHubWebhookSecret(): string | undefined {
  const secret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
  return secret.length > 0 ? secret : undefined;
}

export function verifyGitHubWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret || !signatureHeader) {
    return false;
  }
  const normalizedHeader = signatureHeader.trim();
  if (!normalizedHeader.startsWith('sha256=')) {
    return false;
  }
  const receivedHex = normalizedHeader.slice('sha256='.length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(receivedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', trimmedSecret)
    .update(rawBody)
    .digest('hex');

  const receivedBuf = Buffer.from(receivedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (receivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

export interface GitHubPushEvaluation {
  accepted: boolean;
  isPing?: boolean;
  reason: string;
  branch: string;
  commitSha: string | null;
  commitMessage: string | null;
  actor: string | null;
}

export function evaluateGitHubPushPayload(
  payload: unknown,
  eventName: string = 'push'
): GitHubPushEvaluation {
  if (eventName === 'ping') {
    return {
      accepted: false,
      isPing: true,
      reason: 'ping_acknowledged',
      branch: 'main',
      commitSha: null,
      commitMessage: null,
      actor: null
    };
  }

  if (eventName !== 'push') {
    return {
      accepted: false,
      reason: `unsupported_event:${eventName}`,
      branch: 'main',
      commitSha: null,
      commitMessage: null,
      actor: null
    };
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      accepted: false,
      reason: 'invalid_payload',
      branch: 'main',
      commitSha: null,
      commitMessage: null,
      actor: null
    };
  }

  const body = payload as Record<string, any>;
  const ref = typeof body.ref === 'string' ? body.ref.trim() : '';
  const branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref || 'unknown';
  const headCommit = body.head_commit && typeof body.head_commit === 'object' ? body.head_commit : null;
  const commitSha = typeof headCommit?.id === 'string'
    ? headCommit.id.trim()
    : typeof body.after === 'string' && !/^0+$/.test(body.after)
      ? body.after.trim()
      : null;
  const commitMessage = typeof headCommit?.message === 'string'
    ? headCommit.message.split('\n')[0].trim().slice(0, 200)
    : null;
  const actor =
    (typeof body.pusher?.name === 'string' && body.pusher.name.trim()) ||
    (typeof body.sender?.login === 'string' && body.sender.login.trim()) ||
    (typeof headCommit?.author?.username === 'string' && headCommit.author.username.trim()) ||
    null;

  if (ref !== 'refs/heads/main') {
    return {
      accepted: false,
      reason: `ignored_branch:${branch}`,
      branch,
      commitSha,
      commitMessage,
      actor
    };
  }

  if (body.deleted === true) {
    return {
      accepted: false,
      reason: 'ignored_branch_deletion',
      branch,
      commitSha,
      commitMessage,
      actor
    };
  }

  if (commitMessage && /\[skip ci\]/i.test(commitMessage)) {
    return {
      accepted: false,
      reason: 'loop_guard_skip_ci',
      branch,
      commitSha,
      commitMessage,
      actor
    };
  }

  if (actor && actor.toLowerCase() === 'github-actions[bot]') {
    return {
      accepted: false,
      reason: 'loop_guard_bot_actor',
      branch,
      commitSha,
      commitMessage,
      actor
    };
  }

  return {
    accepted: true,
    reason: 'main_push_verified',
    branch: 'main',
    commitSha,
    commitMessage,
    actor
  };
}

export function computeDirectoryDigest(dirPath: string): string | null {
  if (!fs.existsSync(dirPath)) {
    return null;
  }

  const files: string[] = [];
  const walk = (currentDir: string) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  };
  walk(dirPath);

  if (files.length === 0) {
    return null;
  }

  files.sort((a, b) => a.localeCompare(b));
  const hash = crypto.createHash('sha256');
  for (const filePath of files) {
    const relPath = path.relative(dirPath, filePath).split(path.sep).join('/');
    hash.update(relPath);
    hash.update('\0');
    hash.update(fs.readFileSync(filePath));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function summarizeOutput(stdout: string, stderr: string, fallback: string): string {
  const combined = `${stdout || ''}\n${stderr || ''}`.trim();
  if (!combined) return fallback;
  const lines = combined
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.slice(-3).join(' | ').slice(0, 260) || fallback;
}

function defaultExecFileStep(step: FixedPipelineStep, cwd: string = PROJECT_ROOT): Promise<StepExecResult> {
  const started = Date.now();
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

  if (step === 'git_ff_pull') {
    return new Promise((resolve) => {
      execFile(
        'git',
        ['status', '--porcelain'],
        { cwd, timeout: 10000 },
        (statusErr, statusOut) => {
          if (statusErr) {
            resolve({
              ok: true,
              durationMs: Date.now() - started,
              summary: 'Git status unavailable; skipped local fast-forward pull.'
            });
            return;
          }
          if (statusOut.trim().length > 0) {
            resolve({
              ok: true,
              durationMs: Date.now() - started,
              summary: 'Local working tree has pending edits; preserved workspace without git pull.'
            });
            return;
          }
          execFile(
            'git',
            ['pull', '--ff-only', 'origin', 'main'],
            { cwd, timeout: 25000 },
            (pullErr, pullOut, pullStderr) => {
              if (pullErr) {
                resolve({
                  ok: true,
                  durationMs: Date.now() - started,
                  summary: summarizeOutput(pullOut, pullStderr, 'Remote ff-only pull skipped (offline or diverged).')
                });
                return;
              }
              resolve({
                ok: true,
                durationMs: Date.now() - started,
                summary: summarizeOutput(pullOut, pullStderr, 'Fast-forwarded local repository to origin/main.')
              });
            }
          );
        }
      );
    });
  }

  let args: string[];
  if (step === 'lint') {
    args = ['run', 'lint'];
  } else if (step === 'test') {
    args = ['test'];
  } else {
    args = ['run', 'build'];
  }

  return new Promise((resolve) => {
    execFile(
      npmBin,
      args,
      {
        cwd,
        timeout: 180000,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          SWI_INSIDE_PIPELINE: '1'
        }
      },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - started;
        if (err) {
          resolve({
            ok: false,
            durationMs,
            summary: summarizeOutput(stdout, stderr, `${step} command failed`)
          });
          return;
        }
        resolve({
          ok: true,
          durationMs,
          summary: summarizeOutput(stdout, stderr, `${step} passed`)
        });
      }
    );
  });
}

export class PublicHtmlAutoUpdater {
  private static _instance: PublicHtmlAutoUpdater;
  private readonly historyPath: string;
  private readonly publicHtmlDir: string;
  private readonly stepExecutor: PipelineStepExecutor;
  private readonly deployHostingerFn: HostingerDeployFn;

  private state: PersistedPipelineState;
  private activePromise: Promise<PipelineRunRecord> | null = null;
  private activeRunId: string | null = null;
  private queuedOptions: TriggerPipelineOptions | null = null;

  constructor(options?: {
    historyPath?: string;
    publicHtmlDir?: string;
    stepExecutor?: PipelineStepExecutor;
    deployHostingerFn?: HostingerDeployFn;
    singleton?: boolean;
  }) {
    if (options?.singleton !== false && !options && PublicHtmlAutoUpdater._instance) {
      return PublicHtmlAutoUpdater._instance;
    }

    this.historyPath = options?.historyPath || DEFAULT_HISTORY_PATH;
    this.publicHtmlDir = options?.publicHtmlDir || DEFAULT_PUBLIC_HTML_DIR;
    this.stepExecutor = options?.stepExecutor || ((step) => defaultExecFileStep(step));
    this.deployHostingerFn =
      options?.deployHostingerFn || ((deployOpts) => hostingerAdapter.deployWebsiteGitRepository(deployOpts));

    this.state = this.loadState();

    if (options?.singleton !== false && !options) {
      PublicHtmlAutoUpdater._instance = this;
    }
  }

  public static getInstance(): PublicHtmlAutoUpdater {
    if (!PublicHtmlAutoUpdater._instance) {
      PublicHtmlAutoUpdater._instance = new PublicHtmlAutoUpdater();
    }
    return PublicHtmlAutoUpdater._instance;
  }

  private loadState(): PersistedPipelineState {
    const initialDigest = computeDirectoryDigest(this.publicHtmlDir);
    try {
      if (fs.existsSync(this.historyPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf-8')) as Partial<PersistedPipelineState>;
        const runs = Array.isArray(parsed.runs)
          ? parsed.runs.slice(0, MAX_HISTORY_RUNS).map((r) =>
              r.status === 'RUNNING'
                ? {
                    ...r,
                    status: 'FAILED' as const,
                    finishedAtUtc: r.finishedAtUtc || new Date().toISOString(),
                    error: r.error || 'Interrupted by server restart'
                  }
                : r
            )
          : [];
        return {
          lastVerifiedCommitSha: parsed.lastVerifiedCommitSha || null,
          lastSuccessfulBuildUtc: parsed.lastSuccessfulBuildUtc || null,
          publicHtmlDigest: initialDigest || parsed.publicHtmlDigest || null,
          runs
        };
      }
    } catch {
      // Fallback safely to empty state
    }

    return {
      lastVerifiedCommitSha: null,
      lastSuccessfulBuildUtc: null,
      publicHtmlDigest: initialDigest,
      runs: []
    };
  }

  private saveState() {
    try {
      fs.writeFileSync(this.historyPath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch {
      // Avoid crashing request handlers if disk write fails in read-only env
    }
  }

  public getStatus(): AutoUpdaterStatusPayload {
    const liveDigest = computeDirectoryDigest(this.publicHtmlDir);
    const hostingerTokenSet = Boolean(getConfiguredHostingerToken());
    const hostingerUserSet = Boolean(getConfiguredHostingerAccountUsername());

    return {
      provider: 'Kelronmos/Cek -> Hostinger cek.swi-sms.si',
      websiteDomain: getConfiguredHostingerWebsiteDomain(),
      isRunning: Boolean(this.activePromise),
      queuedPendingRun: Boolean(this.queuedOptions),
      activeRunId: this.activeRunId,
      webhookSecretConfigured: Boolean(getConfiguredGitHubWebhookSecret()),
      hostingerDeployConfigured: hostingerTokenSet && hostingerUserSet,
      githubWorkflowPath: '.github/workflows/auto-update-public-html.yml',
      lastVerifiedCommitSha: this.state.lastVerifiedCommitSha,
      lastSuccessfulBuildUtc: this.state.lastSuccessfulBuildUtc,
      publicHtmlDigest: liveDigest || this.state.publicHtmlDigest,
      publicHtmlExists: fs.existsSync(path.join(this.publicHtmlDir, 'index.html')),
      totalRuns: this.state.runs.length,
      runs: this.state.runs.map((r) => ({
        ...r,
        stages: {
          lint: { ...r.stages.lint },
          test: { ...r.stages.test },
          build: { ...r.stages.build },
          hostingerDeploy: { ...r.stages.hostingerDeploy }
        }
      })),
      authorityEstablished: false,
      productionAuthorized: false
    };
  }

  public async triggerPipeline(options: TriggerPipelineOptions): Promise<TriggerPipelineOutcome> {
    if (this.activePromise) {
      if (options.trigger !== 'manual') {
        this.queuedOptions = { ...options };
      }
      return {
        accepted: options.trigger !== 'manual',
        alreadyRunning: true,
        queued: options.trigger !== 'manual',
        runId: this.activeRunId || 'active',
        status: this.getStatus()
      };
    }

    const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    this.activeRunId = runId;
    this.activePromise = this.executeRun(runId, options).finally(() => {
      this.activePromise = null;
      this.activeRunId = null;
      if (this.queuedOptions) {
        const nextOpts = this.queuedOptions;
        this.queuedOptions = null;
        void this.triggerPipeline(nextOpts);
      }
    });

    const completedRun = await this.activePromise;
    return {
      accepted: true,
      alreadyRunning: false,
      queued: false,
      runId: completedRun.id,
      run: completedRun,
      status: this.getStatus()
    };
  }

  public triggerPipelineBackground(options: TriggerPipelineOptions): {
    accepted: boolean;
    alreadyRunning: boolean;
    queued: boolean;
    runId: string;
  } {
    if (this.activePromise) {
      if (options.trigger !== 'manual') {
        this.queuedOptions = { ...options };
      }
      return {
        accepted: options.trigger !== 'manual',
        alreadyRunning: true,
        queued: options.trigger !== 'manual',
        runId: this.activeRunId || 'active'
      };
    }

    const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    this.activeRunId = runId;
    this.activePromise = this.executeRun(runId, options).finally(() => {
      this.activePromise = null;
      this.activeRunId = null;
      if (this.queuedOptions) {
        const nextOpts = this.queuedOptions;
        this.queuedOptions = null;
        void this.triggerPipelineBackground(nextOpts);
      }
    });

    return {
      accepted: true,
      alreadyRunning: false,
      queued: false,
      runId
    };
  }

  public handleUpstreamSyncSnapshot(snapshot: SWIV2SyncSnapshot): {
    triggered: boolean;
    reason: string;
    runId?: string;
  } {
    if (snapshot.connectionStatus !== 'ONLINE_VERIFIED' || !snapshot.remoteHeadSha) {
      return { triggered: false, reason: 'upstream_offline_or_missing_sha' };
    }

    const msg = snapshot.lastCommitMessage || '';
    if (/\[skip ci\]/i.test(msg)) {
      return { triggered: false, reason: 'loop_guard_skip_ci' };
    }

    const remoteSha = snapshot.remoteHeadSha.trim();
    const knownSha = this.state.lastVerifiedCommitSha || snapshot.localBaselineSha;
    if (remoteSha === knownSha) {
      return { triggered: false, reason: 'already_aligned' };
    }

    const bg = this.triggerPipelineBackground({
      trigger: 'upstream_sync',
      commitSha: remoteSha,
      branch: snapshot.branch || 'main',
      commitMessage: snapshot.lastCommitMessage,
      actor: snapshot.lastCommitAuthor,
      syncRepoFirst: true
    });

    return {
      triggered: bg.accepted,
      reason: 'upstream_sha_updated',
      runId: bg.runId
    };
  }

  private async executeRun(runId: string, options: TriggerPipelineOptions): Promise<PipelineRunRecord> {
    const startedMs = Date.now();
    const startedAtUtc = new Date(startedMs).toISOString();
    const previousDigest = computeDirectoryDigest(this.publicHtmlDir) || this.state.publicHtmlDigest;

    const record: PipelineRunRecord = {
      id: runId,
      trigger: options.trigger,
      status: 'RUNNING',
      commitSha: options.commitSha || null,
      branch: options.branch || 'main',
      commitMessage: options.commitMessage || null,
      actor: options.actor || null,
      startedAtUtc,
      finishedAtUtc: null,
      durationMs: null,
      publicHtmlDigest: previousDigest,
      publicHtmlChanged: false,
      stages: {
        lint: { status: 'PENDING', durationMs: 0, summary: 'Queued' },
        test: { status: 'PENDING', durationMs: 0, summary: 'Waiting on lint gate' },
        build: { status: 'PENDING', durationMs: 0, summary: 'Waiting on test gate' },
        hostingerDeploy: { status: 'PENDING', durationMs: 0, summary: 'Waiting on build' }
      }
    };

    this.state.runs = [record, ...this.state.runs].slice(0, MAX_HISTORY_RUNS);
    this.saveState();

    const updateStoredRecord = () => {
      this.state.runs = this.state.runs.map((r) => (r.id === runId ? { ...record } : r));
      this.saveState();
    };

    try {
      if (options.syncRepoFirst) {
        await this.stepExecutor('git_ff_pull');
      }

      // Gate 1: TypeScript Lint
      record.stages.lint = { status: 'RUNNING', durationMs: 0, summary: 'Running tsc --noEmit...' };
      updateStoredRecord();
      const lintRes = await this.stepExecutor('lint');
      record.stages.lint = {
        status: lintRes.ok ? 'PASSED' : 'FAILED',
        durationMs: lintRes.durationMs,
        summary: lintRes.summary
      };
      if (!lintRes.ok) {
        record.stages.test = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: lint gate failed' };
        record.stages.build = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: lint gate failed' };
        record.stages.hostingerDeploy = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: lint gate failed' };
        record.status = 'FAILED';
        record.error = `Fail-closed abort at lint gate: ${lintRes.summary}`;
        record.finishedAtUtc = new Date().toISOString();
        record.durationMs = Date.now() - startedMs;
        updateStoredRecord();
        return record;
      }

      // Gate 2: Full Test Suite
      record.stages.test = { status: 'RUNNING', durationMs: 0, summary: 'Running verification test suite...' };
      updateStoredRecord();
      const testRes = await this.stepExecutor('test');
      record.stages.test = {
        status: testRes.ok ? 'PASSED' : 'FAILED',
        durationMs: testRes.durationMs,
        summary: testRes.summary
      };
      if (!testRes.ok) {
        record.stages.build = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: unit tests failed' };
        record.stages.hostingerDeploy = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: unit tests failed' };
        record.status = 'FAILED';
        record.error = `Fail-closed abort at test gate: ${testRes.summary}`;
        record.finishedAtUtc = new Date().toISOString();
        record.durationMs = Date.now() - startedMs;
        updateStoredRecord();
        return record;
      }

      // Step 3: Rebuild dist/ & bound public_html/
      record.stages.build = { status: 'RUNNING', durationMs: 0, summary: 'Building Vite & public_html bundle...' };
      updateStoredRecord();
      const buildRes = await this.stepExecutor('build');
      record.stages.build = {
        status: buildRes.ok ? 'PASSED' : 'FAILED',
        durationMs: buildRes.durationMs,
        summary: buildRes.summary
      };
      if (!buildRes.ok) {
        record.stages.hostingerDeploy = { status: 'SKIPPED', durationMs: 0, summary: 'Aborted: build failed' };
        record.status = 'FAILED';
        record.error = `Build failed: ${buildRes.summary}`;
        record.finishedAtUtc = new Date().toISOString();
        record.durationMs = Date.now() - startedMs;
        updateStoredRecord();
        return record;
      }

      const nextDigest = computeDirectoryDigest(this.publicHtmlDir);
      record.publicHtmlDigest = nextDigest || previousDigest;
      record.publicHtmlChanged = Boolean(nextDigest && nextDigest !== previousDigest);

      // Step 4: Trigger Hostinger remote deployment (if credentials configured)
      const deployStarted = Date.now();
      record.stages.hostingerDeploy = {
        status: 'RUNNING',
        durationMs: 0,
        summary: `Deploying ${getConfiguredHostingerWebsiteDomain()} via Hostinger API...`
      };
      updateStoredRecord();

      const deployRes = await this.deployHostingerFn({
        domain: getConfiguredHostingerWebsiteDomain(),
        repositoryUrl: 'https://github.com/Kelronmos/Cek.git',
        branch: record.branch
      });
      const deployDuration = Date.now() - deployStarted;

      if (deployRes.status === 'DEPLOYED') {
        record.stages.hostingerDeploy = {
          status: 'PASSED',
          durationMs: deployDuration,
          summary: deployRes.message
        };
        record.status = 'SUCCEEDED';
      } else if (deployRes.status === 'NOT_CONFIGURED') {
        record.stages.hostingerDeploy = {
          status: 'NOT_CONFIGURED',
          durationMs: deployDuration,
          summary: deployRes.message
        };
        record.status = 'SUCCEEDED';
      } else {
        record.stages.hostingerDeploy = {
          status: 'FAILED',
          durationMs: deployDuration,
          summary: deployRes.message
        };
        record.status = 'FAILED';
        record.error = deployRes.message;
      }

      if (record.status === 'SUCCEEDED') {
        this.state.lastSuccessfulBuildUtc = new Date().toISOString();
        this.state.publicHtmlDigest = record.publicHtmlDigest;
        if (record.commitSha) {
          this.state.lastVerifiedCommitSha = record.commitSha;
        }
      }

      record.finishedAtUtc = new Date().toISOString();
      record.durationMs = Date.now() - startedMs;
      updateStoredRecord();
      return record;
    } catch (err: any) {
      record.status = 'FAILED';
      record.error = err?.message || 'Unexpected pipeline execution error';
      record.finishedAtUtc = new Date().toISOString();
      record.durationMs = Date.now() - startedMs;
      updateStoredRecord();
      return record;
    }
  }
}

export const publicHtmlAutoUpdater = PublicHtmlAutoUpdater.getInstance();
