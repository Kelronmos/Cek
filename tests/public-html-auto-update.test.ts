import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PublicHtmlAutoUpdater,
  verifyGitHubWebhookSignature,
  evaluateGitHubPushPayload,
  computeDirectoryDigest
} from '../src/services/PublicHtmlAutoUpdater.ts';
import { hostingerAdapter } from '../src/adapters/HostingerAdapter.ts';

function signPayload(body: Buffer | string, secret: string): string {
  const hex = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return `sha256=${hex}`;
}

test('GitHub Webhook HMAC-SHA256 verification enforces timing-safe raw payload validation', () => {
  const secret = 'test-webhook-secret-12345';
  const payload = Buffer.from(JSON.stringify({ ref: 'refs/heads/main', after: 'abcdef123456' }));
  const validSig = signPayload(payload, secret);

  assert.strictEqual(verifyGitHubWebhookSignature(payload, validSig, secret), true);
  assert.strictEqual(verifyGitHubWebhookSignature(Buffer.from(`${payload.toString()} `), validSig, secret), false);
  assert.strictEqual(verifyGitHubWebhookSignature(payload, 'sha256=0000', secret), false);
  assert.strictEqual(verifyGitHubWebhookSignature(payload, undefined, secret), false);
  assert.strictEqual(verifyGitHubWebhookSignature(payload, validSig, ''), false);
});

test('GitHub Push payload evaluator enforces main branch and [skip ci] / bot loop prevention', () => {
  const ping = evaluateGitHubPushPayload({}, 'ping');
  assert.strictEqual(ping.isPing, true);
  assert.strictEqual(ping.accepted, false);

  const featureBranch = evaluateGitHubPushPayload({
    ref: 'refs/heads/feature/ui',
    head_commit: { id: '1111111', message: 'feat: draft' }
  });
  assert.strictEqual(featureBranch.accepted, false);
  assert.strictEqual(featureBranch.reason, 'ignored_branch:feature/ui');

  const skipCiPush = evaluateGitHubPushPayload({
    ref: 'refs/heads/main',
    pusher: { name: 'Kelronmos' },
    head_commit: { id: '2222222', message: 'chore(public_html): auto-rebuild [skip ci]' }
  });
  assert.strictEqual(skipCiPush.accepted, false);
  assert.strictEqual(skipCiPush.reason, 'loop_guard_skip_ci');

  const botPush = evaluateGitHubPushPayload({
    ref: 'refs/heads/main',
    pusher: { name: 'github-actions[bot]' },
    head_commit: { id: '3333333', message: 'chore: automated update' }
  });
  assert.strictEqual(botPush.accepted, false);
  assert.strictEqual(botPush.reason, 'loop_guard_bot_actor');

  const validMainPush = evaluateGitHubPushPayload({
    ref: 'refs/heads/main',
    pusher: { name: 'Kelronmos' },
    head_commit: { id: 'd05158af80e63e6f660b71e095c5cff467b6e160', message: 'feat: update alignment engine' }
  });
  assert.strictEqual(validMainPush.accepted, true);
  assert.strictEqual(validMainPush.commitSha, 'd05158af80e63e6f660b71e095c5cff467b6e160');
  assert.strictEqual(validMainPush.actor, 'Kelronmos');
});

test('PublicHtmlAutoUpdater fails closed on lint or test failures without triggering build/deploy', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swi-auto-fail-'));
  const publicHtmlDir = path.join(tmpDir, 'public_html');
  const historyPath = path.join(tmpDir, 'history.json');
  fs.mkdirSync(publicHtmlDir, { recursive: true });
  fs.writeFileSync(path.join(publicHtmlDir, 'index.html'), '<html>v1</html>', 'utf-8');

  try {
    const executedSteps: string[] = [];
    const updater = new PublicHtmlAutoUpdater({
      singleton: false,
      historyPath,
      publicHtmlDir,
      stepExecutor: async (step) => {
        executedSteps.push(step);
        if (step === 'test') {
          return { ok: false, durationMs: 12, summary: '1 test failed' };
        }
        return { ok: true, durationMs: 5, summary: `${step} passed` };
      },
      deployHostingerFn: async () => {
        throw new Error('deploy must not be invoked when tests fail');
      }
    });

    const outcome = await updater.triggerPipeline({
      trigger: 'github_webhook',
      commitSha: 'badbadbadbad',
      commitMessage: 'broken commit'
    });

    assert.strictEqual(outcome.run?.status, 'FAILED');
    assert.deepStrictEqual(executedSteps, ['lint', 'test']);
    assert.strictEqual(outcome.run?.stages.lint.status, 'PASSED');
    assert.strictEqual(outcome.run?.stages.test.status, 'FAILED');
    assert.strictEqual(outcome.run?.stages.build.status, 'SKIPPED');
    assert.strictEqual(outcome.run?.stages.hostingerDeploy.status, 'SKIPPED');
    assert.strictEqual(outcome.status.lastVerifiedCommitSha, null);
    assert.strictEqual(outcome.status.authorityEstablished, false);
    assert.strictEqual(outcome.status.productionAuthorized, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PublicHtmlAutoUpdater executes lint -> test -> build -> Hostinger deploy on valid update & enforces single-flight lock', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swi-auto-ok-'));
  const publicHtmlDir = path.join(tmpDir, 'public_html');
  const historyPath = path.join(tmpDir, 'history.json');
  fs.mkdirSync(publicHtmlDir, { recursive: true });
  fs.writeFileSync(path.join(publicHtmlDir, 'index.html'), '<html>v1</html>', 'utf-8');

  try {
    let buildCounter = 0;
    const updater = new PublicHtmlAutoUpdater({
      singleton: false,
      historyPath,
      publicHtmlDir,
      stepExecutor: async (step) => {
        if (step === 'lint') {
          await new Promise((r) => setTimeout(r, 40));
        }
        if (step === 'build') {
          buildCounter++;
          fs.writeFileSync(path.join(publicHtmlDir, 'index.html'), `<html>v2-${buildCounter}</html>`, 'utf-8');
        }
        return { ok: true, durationMs: 8, summary: `${step} ok` };
      },
      deployHostingerFn: async ({ domain }) => ({
        triggered: true,
        status: 'DEPLOYED',
        domain: domain || 'cek.swi-sms.si',
        repositoryUrl: 'https://github.com/Kelronmos/Cek.git',
        branch: 'main',
        httpStatus: 200,
        message: 'Triggered Hostinger Git deploy for cek.swi-sms.si',
        triggeredAtUtc: new Date().toISOString()
      })
    });

    // Launch first run in background and confirm single-flight lock rejects duplicate manual click
    const first = updater.triggerPipelineBackground({
      trigger: 'github_webhook',
      commitSha: 'aaaa1111bbbb2222',
      commitMessage: 'feat: initial release'
    });
    assert.strictEqual(first.accepted, true);

    const duplicateManual = updater.triggerPipelineBackground({ trigger: 'manual' });
    assert.strictEqual(duplicateManual.alreadyRunning, true);
    assert.strictEqual(duplicateManual.accepted, false);

    // Wait for active pipeline to finish
    while (updater.getStatus().isRunning) {
      await new Promise((r) => setTimeout(r, 20));
    }

    const status = updater.getStatus();
    assert.strictEqual(status.runs.length, 1);
    assert.strictEqual(status.runs[0].status, 'SUCCEEDED');
    assert.strictEqual(status.runs[0].stages.lint.status, 'PASSED');
    assert.strictEqual(status.runs[0].stages.test.status, 'PASSED');
    assert.strictEqual(status.runs[0].stages.build.status, 'PASSED');
    assert.strictEqual(status.runs[0].stages.hostingerDeploy.status, 'PASSED');
    assert.strictEqual(status.runs[0].publicHtmlChanged, true);
    assert.strictEqual(status.lastVerifiedCommitSha, 'aaaa1111bbbb2222');
    assert.strictEqual(status.publicHtmlDigest, computeDirectoryDigest(publicHtmlDir));

    // Upstream sync should ignore aligned SHA and trigger only when remoteHeadSha advances
    const sameShaSync = updater.handleUpstreamSyncSnapshot({
      connectionStatus: 'ONLINE_VERIFIED',
      repositoryUrl: 'https://github.com/Kelronmos/Cek',
      branch: 'main',
      localBaselineSha: 'aaaa1111bbbb2222',
      remoteHeadSha: 'aaaa1111bbbb2222',
      headAligned: true,
      lastCommitMessage: 'feat: initial release',
      lastCommitAuthor: 'Kelronmos',
      lastCommitDate: new Date().toISOString(),
      branchesCount: 1,
      availableBranches: ['main'],
      remoteModuleStatusSnippet: null,
      githubTokenConfigured: false,
      githubAuthMode: 'UNAUTHENTICATED_PUBLIC',
      rateLimitRemaining: null,
      linkedRepos: [],
      syncedAtUtc: new Date().toISOString()
    });
    assert.strictEqual(sameShaSync.triggered, false);
    assert.strictEqual(sameShaSync.reason, 'already_aligned');

    const newShaSync = updater.handleUpstreamSyncSnapshot({
      connectionStatus: 'ONLINE_VERIFIED',
      repositoryUrl: 'https://github.com/Kelronmos/Cek',
      branch: 'main',
      localBaselineSha: 'aaaa1111bbbb2222',
      remoteHeadSha: 'cccc3333dddd4444',
      headAligned: false,
      lastCommitMessage: 'fix: upstream update',
      lastCommitAuthor: 'Kelronmos',
      lastCommitDate: new Date().toISOString(),
      branchesCount: 1,
      availableBranches: ['main'],
      remoteModuleStatusSnippet: null,
      githubTokenConfigured: false,
      githubAuthMode: 'UNAUTHENTICATED_PUBLIC',
      rateLimitRemaining: null,
      linkedRepos: [],
      syncedAtUtc: new Date().toISOString()
    });
    assert.strictEqual(newShaSync.triggered, true);

    while (updater.getStatus().isRunning) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.strictEqual(updater.getStatus().lastVerifiedCommitSha, 'cccc3333dddd4444');
    assert.strictEqual(updater.getStatus().runs.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HostingerAdapter deployWebsiteGitRepository fails closed when credentials are missing', async () => {
  const prevToken = process.env.HOSTINGER_API_TOKEN;
  const prevAltToken = process.env.HOSTINGER_TOKEN;
  const prevUser = process.env.HOSTINGER_ACCOUNT_USERNAME;

  try {
    delete process.env.HOSTINGER_API_TOKEN;
    delete process.env.HOSTINGER_TOKEN;
    delete process.env.HOSTINGER_ACCOUNT_USERNAME;

    const result = await hostingerAdapter.deployWebsiteGitRepository({
      domain: 'cek.swi-sms.si'
    });
    assert.strictEqual(result.triggered, false);
    assert.strictEqual(result.status, 'NOT_CONFIGURED');
    assert.strictEqual(result.domain, 'cek.swi-sms.si');
  } finally {
    if (prevToken === undefined) delete process.env.HOSTINGER_API_TOKEN;
    else process.env.HOSTINGER_API_TOKEN = prevToken;
    if (prevAltToken === undefined) delete process.env.HOSTINGER_TOKEN;
    else process.env.HOSTINGER_TOKEN = prevAltToken;
    if (prevUser === undefined) delete process.env.HOSTINGER_ACCOUNT_USERNAME;
    else process.env.HOSTINGER_ACCOUNT_USERNAME = prevUser;
  }
});
