import test from 'node:test';
import assert from 'node:assert';
import {
  PermitOutcome,
  evaluateGoverningPermit,
  computeFoundationIntegrityReference,
  admitFoundationInput,
  InvalidFoundationEvidence,
  UnexpectedFieldError,
  UnsupportedFoundationVersion,
  IntegrityVerificationError
} from '../src/kernel/GoverningPermit.ts';
import { swiV2Connector, buildGitHubApiHeaders } from '../src/adapters/SWIV2Connector.ts';
import { swiAdapter } from '../src/adapters/SWIAdapter.ts';

test('SWI-V2 Governing Permit: evaluates PERMITTED, UNKNOWN, and REJECTED fail-closed', () => {
  // 1. All layers satisfy C(a) and E(a) non-empty -> PERMITTED (never implies proven/sealed/production_authorized)
  const permitted = evaluateGoverningPermit({
    conditions: ['c1', 'c2'],
    L: ['c1', 'c2', 'c3'],
    G: ['c1', 'c2'],
    S: ['c1', 'c2', 'c4'],
    H: ['c1', 'c2'],
    evidence: { artifact: 'review-01' }
  });
  assert.strictEqual(permitted.outcome, PermitOutcome.PERMITTED);
  assert.strictEqual(permitted.reason, 'all_layers_satisfied_and_evidence_present');
  assert.strictEqual(permitted.evidence_present, true);
  assert.deepStrictEqual(permitted.failed_layers, []);
  assert.strictEqual(permitted.proven, false);
  assert.strictEqual(permitted.sealed, false);
  assert.strictEqual(permitted.production_authorized, false);

  // 2. Any null layer -> UNKNOWN (UNKNOWN != PERMITTED)
  const unknown = evaluateGoverningPermit({
    conditions: ['c1'],
    L: ['c1'],
    G: null,
    S: ['c1'],
    H: ['c1'],
    evidence: 'non-empty'
  });
  assert.strictEqual(unknown.outcome, PermitOutcome.UNKNOWN);
  assert.strictEqual(unknown.layer_status.G, 'unknown');
  assert.strictEqual(unknown.reason, 'required_layer_unknown:G');

  // 3. Layer missing condition -> REJECTED with failed_layers
  const layerFail = evaluateGoverningPermit({
    conditions: ['c1', 'c2'],
    L: ['c1', 'c2'],
    G: ['c1'],
    S: ['c2'],
    H: ['c1', 'c2'],
    evidence: ['item']
  });
  assert.strictEqual(layerFail.outcome, PermitOutcome.REJECTED);
  assert.deepStrictEqual(layerFail.failed_layers, ['G', 'S']);
  assert.strictEqual(layerFail.reason, 'condition_not_subset_of:G,S');

  // 4. Empty evidence -> REJECTED (evidence_empty)
  const noEvidence = evaluateGoverningPermit({
    conditions: ['c1'],
    L: ['c1'],
    G: ['c1'],
    S: ['c1'],
    H: ['c1'],
    evidence: ''
  });
  assert.strictEqual(noEvidence.outcome, PermitOutcome.REJECTED);
  assert.strictEqual(noEvidence.reason, 'evidence_empty');
  assert.strictEqual(noEvidence.evidence_present, false);
});

test('SWI-V2 canonicalization_v0: matches Python reference digest vector byte-for-byte', () => {
  const digest = computeFoundationIntegrityReference({
    payload: { b: 2, a: 1 },
    foundation_version: '1.0-proposed',
    evidence_schema_version: '1.0-proposed',
    evidence_id: 'ev-001',
    source_reference: 'v1_pipeline'
  });

  assert.strictEqual(
    digest,
    '5a80d406f6d289c1e0216e224d6d770f98c72e9dca19e2f2dce05bd9a46fa155'
  );
});

test('SWI-V2 Module 11 Foundation Admission Gate: fail-closed validation and integrity verification', () => {
  const validEnvelope = {
    payload: { b: 2, a: 1 },
    foundation_version: '1.0-proposed',
    evidence_schema_version: '1.0-proposed',
    evidence_id: 'ev-001',
    integrity_reference: '5a80d406f6d289c1e0216e224d6d770f98c72e9dca19e2f2dce05bd9a46fa155',
    verification_status: 'foundation_verified_test_fixture',
    source_reference: 'v1_pipeline'
  };

  // Valid envelope admits cleanly
  const admitted = admitFoundationInput(validEnvelope);
  assert.strictEqual(admitted.admitted_by, 'module_11_foundation_admission');
  assert.strictEqual(admitted.evidence_id, 'ev-001');

  // Missing required field -> InvalidFoundationEvidence
  const { evidence_id: _omitted, ...missingField } = validEnvelope;
  assert.throws(
    () => admitFoundationInput(missingField),
    (err: any) => err instanceof InvalidFoundationEvidence
  );

  // Extra undeclared field -> UnexpectedFieldError
  assert.throws(
    () => admitFoundationInput({ ...validEnvelope, undeclared_key: 'bad' }),
    (err: any) => err instanceof UnexpectedFieldError
  );

  // Unsupported version -> UnsupportedFoundationVersion
  assert.throws(
    () => admitFoundationInput({ ...validEnvelope, foundation_version: '9.9-bad' }),
    (err: any) => err instanceof UnsupportedFoundationVersion
  );

  // Unaccepted verification_status -> InvalidFoundationEvidence
  assert.throws(
    () => admitFoundationInput({ ...validEnvelope, verification_status: 'unverified_draft' }),
    (err: any) => err instanceof InvalidFoundationEvidence
  );

  // Tampered payload -> IntegrityVerificationError
  assert.throws(
    () => admitFoundationInput({ ...validEnvelope, payload: { b: 999, a: 1 } }),
    (err: any) => err instanceof IntegrityVerificationError
  );
});

test('SWI-V2 Upstream Connector: binds primary repo to Kelronmos/Cek, covers M11–M22, and productionAuthorized=false', () => {
  const status = swiV2Connector.getStatus();
  assert.strictEqual(status.repository.url, 'https://github.com/Kelronmos/Cek');
  assert.strictEqual(status.repository.branch, 'main');
  assert.strictEqual(status.repository.verifiedHeadSha, 'd05158af80e63e6f660b71e095c5cff467b6e160');
  assert.strictEqual(status.productionAuthorized, false);
  assert.strictEqual(status.modules.length, 12);

  const cekRepo = status.linkedRepositories.find((r) => r.id === 'cek');
  const v2Repo = status.linkedRepositories.find((r) => r.id === 'swi-v2');
  const v1Repo = status.linkedRepositories.find((r) => r.id === 'swi-v1');
  assert.strictEqual(cekRepo?.url, 'https://github.com/Kelronmos/Cek');
  assert.strictEqual(cekRepo?.verifiedHeadSha, 'd05158af80e63e6f660b71e095c5cff467b6e160');
  assert.strictEqual(v2Repo?.url, 'https://github.com/Kelronmos/SWI-V2-Modules-11-22');
  assert.strictEqual(v2Repo?.verifiedHeadSha, 'f41745288385feb4fa542b6d1e4e4062a2eca0a3');
  assert.strictEqual(v1Repo?.url, 'https://github.com/Kelronmos/SWI-V1-Module-1-10');
  assert.strictEqual(v1Repo?.verifiedHeadSha, '610eaabe0d6f69d59466d3e585631eae4247fcb4');

  const m11 = status.modules.find((m) => m.id === 'M11');
  const m12 = status.modules.find((m) => m.id === 'M12');
  const m22 = status.modules.find((m) => m.id === 'M22');
  assert.strictEqual(m11?.status, 'SEALED (historical)');
  assert.strictEqual(m12?.status, 'FROZEN / DESIGN PENDING');
  assert.strictEqual(m22?.status, 'BLOCKED / DESIGN PENDING');

  // Verify SWIAdapter embeds the primary bound repo connection status
  const masterStatus = swiAdapter.getSystemStatus();
  assert.strictEqual(masterStatus.swiV2Connection.repositoryUrl, 'https://github.com/Kelronmos/Cek');
  assert.strictEqual(masterStatus.swiV2Connection.baselineSha, 'd05158af80e63e6f660b71e095c5cff467b6e160');
  assert.strictEqual(masterStatus.swiV2Connection.productionAuthorized, false);
  assert.strictEqual(masterStatus.observability.cekSourceRepo, 'https://github.com/Kelronmos/Cek');
});

test('SWI-V2 GitHub Token Support: attaches Bearer header from GITHUB_TOKEN without exposing token in status payload', () => {
  const prevGithubToken = process.env.GITHUB_TOKEN;
  const prevGhToken = process.env.GH_TOKEN;

  try {
    delete process.env.GITHUB_TOKEN;
    delete process.env.GH_TOKEN;
    const publicHeaders = buildGitHubApiHeaders(true);
    assert.strictEqual(publicHeaders.Authorization, undefined);
    assert.strictEqual(swiV2Connector.getStatus().sync.githubTokenConfigured, false);
    assert.strictEqual(swiV2Connector.getStatus().sync.githubAuthMode, 'UNAUTHENTICATED_PUBLIC');

    const fakeToken = 'ghp_test_token_value_do_not_leak';
    process.env.GITHUB_TOKEN = fakeToken;
    const authHeaders = buildGitHubApiHeaders(true);
    assert.strictEqual(authHeaders.Authorization, `Bearer ${fakeToken}`);
    assert.strictEqual(authHeaders['X-GitHub-Api-Version'], '2022-11-28');

    const status = swiV2Connector.getStatus();
    assert.strictEqual(status.sync.githubTokenConfigured, true);
    assert.strictEqual(status.sync.githubAuthMode, 'TOKEN_AUTHENTICATED');
    assert.strictEqual(JSON.stringify(status).includes(fakeToken), false);
  } finally {
    if (prevGithubToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = prevGithubToken;
    if (prevGhToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = prevGhToken;
  }
});
