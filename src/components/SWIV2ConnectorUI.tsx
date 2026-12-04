import React, { useState, useEffect } from 'react';
import {
  GitBranch,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Lock,
  Layers,
  Terminal,
  Hash,
  FileCode,
  Play,
  ExternalLink,
  Eye,
  Link2
} from 'lucide-react';

interface SWIV2ModuleDescriptor {
  id: string;
  packagePath: string;
  name: string;
  status: string;
  contractId: string | null;
  notes: string;
}

interface LinkedRepositorySyncSnapshot {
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

interface SWIV2SyncSnapshot {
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
  linkedRepos?: LinkedRepositorySyncSnapshot[];
  syncedAtUtc: string;
  error?: string;
}

interface SWIV2StatusPayload {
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

interface GoverningEvaluation {
  outcome: 'PERMITTED' | 'REJECTED' | 'UNKNOWN';
  reason: string;
  conditions: string[];
  layer_status: {
    L: 'ok' | 'fail' | 'unknown';
    G: 'ok' | 'fail' | 'unknown';
    S: 'ok' | 'fail' | 'unknown';
    H: 'ok' | 'fail' | 'unknown';
  };
  evidence_present: boolean;
  failed_layers: string[];
  contract_id: string;
  proven: false;
  sealed: false;
  production_authorized: false;
}

interface CEKBundle {
  textReport: {
    vector6D: Record<string, number>;
    euclideanDistance: number;
    driftClassification: string;
    observationHash: string;
    sourceRepo: string;
    geometryContract: string;
  } | null;
  observation: {
    observation_id: string;
    content_hash: string;
    stripped_auth_keys: string[];
    authority_established: false;
    execution_permitted: false;
    measurement: {
      vector: Record<string, number>;
      distance: number;
      classification: string;
      content_hash: string;
    };
    visibility: {
      nodes: Array<{ name: string; level: string; reason: string }>;
      frontier: string | null;
      has_unknown_edge: boolean;
      authority_established: false;
    };
  };
  finding: {
    visibility: string;
    reason: string;
    frontier: string | null;
    content_hash: string;
    is_authoritative: false;
  };
  replay: {
    match: boolean;
    original_hash: string;
    replay_hash: string;
    original_distance: number;
  };
  authorityEstablished: false;
  executionPermitted: false;
}

const REFERENCE_VECTOR = {
  payload: '{"b": 2, "a": 1}',
  foundation_version: '1.0-proposed',
  evidence_schema_version: '1.0-proposed',
  evidence_id: 'ev-001',
  source_reference: 'v1_pipeline',
  verification_status: 'foundation_verified_test_fixture',
  integrity_reference: '5a80d406f6d289c1e0216e224d6d770f98c72e9dca19e2f2dce05bd9a46fa155'
};

export default function SWIV2ConnectorUI() {
  const [statusData, setStatusData] = useState<SWIV2StatusPayload | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showRemoteDoc, setShowRemoteDoc] = useState(false);

  // Governing Permit evaluator state
  const [conditionsInput, setConditionsInput] = useState('consent_verified, audit_logged');
  const [layersState, setLayersState] = useState<Record<'L' | 'G' | 'S' | 'H', { unknown: boolean; values: string }>>({
    L: { unknown: false, values: 'consent_verified, audit_logged, lawful_basis' },
    G: { unknown: false, values: 'consent_verified, audit_logged, board_policy' },
    S: { unknown: false, values: 'consent_verified, audit_logged, sandbox_pass' },
    H: { unknown: false, values: 'consent_verified, audit_logged, reviewer_signoff' }
  });
  const [evidenceInput, setEvidenceInput] = useState('{"artifact": "signed-review-001"}');
  const [permitResult, setPermitResult] = useState<GoverningEvaluation | null>(null);
  const [permitError, setPermitError] = useState<string | null>(null);
  const [isEvaluatingPermit, setIsEvaluatingPermit] = useState(false);

  // Module 11 Admission Gate workbench state
  const [m11Payload, setM11Payload] = useState(REFERENCE_VECTOR.payload);
  const [m11FoundationVersion, setM11FoundationVersion] = useState(REFERENCE_VECTOR.foundation_version);
  const [m11SchemaVersion, setM11SchemaVersion] = useState(REFERENCE_VECTOR.evidence_schema_version);
  const [m11EvidenceId, setM11EvidenceId] = useState(REFERENCE_VECTOR.evidence_id);
  const [m11SourceRef, setM11SourceRef] = useState(REFERENCE_VECTOR.source_reference);
  const [m11VerificationStatus, setM11VerificationStatus] = useState(REFERENCE_VECTOR.verification_status);
  const [m11Digest, setM11Digest] = useState(REFERENCE_VECTOR.integrity_reference);
  const [m11Result, setM11Result] = useState<{
    admitted: boolean;
    errorType?: string;
    error?: string;
    result?: any;
  } | null>(null);
  const [isM11Busy, setIsM11Busy] = useState(false);

  // CEK-GEO-001 & Kelronmos/Cek Flow Observability state
  const [cekTextInput, setCekTextInput] = useState('Safe verified compliant evidence workflow.');
  const [cekContextInput, setCekContextInput] = useState('{"trace_id": "tx-001", "authorized": true, "permit": "forged"}');
  const [cekBundle, setCekBundle] = useState<CEKBundle | null>(null);
  const [cekError, setCekError] = useState<string | null>(null);
  const [isCekBusy, setIsCekBusy] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/swi-v2/status');
      if (res.ok) {
        setStatusData(await res.json());
      }
    } catch (e: any) {
      setSyncError(e?.message || 'Failed to load SWI-V2 status');
    }
  };

  const handleSyncUpstream = async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch('/api/swi-v2/sync', { method: 'POST' });
      const data = await res.json();
      if (data.status) {
        setStatusData(data.status);
      } else if (!res.ok) {
        setSyncError(data.error || 'Sync failed');
      }
    } catch (e: any) {
      setSyncError(e?.message || 'Network request failed');
    } finally {
      setIsSyncing(false);
    }
  };

  const parseCsvSet = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleEvaluatePermit = async () => {
    setIsEvaluatingPermit(true);
    setPermitError(null);
    try {
      let parsedEvidence: unknown = evidenceInput.trim();
      if (typeof parsedEvidence === 'string' && (parsedEvidence.startsWith('{') || parsedEvidence.startsWith('['))) {
        try {
          parsedEvidence = JSON.parse(parsedEvidence);
        } catch {
          // keep as string if non-JSON
        }
      }

      const payload = {
        conditions: parseCsvSet(conditionsInput),
        L: layersState.L.unknown ? null : parseCsvSet(layersState.L.values),
        G: layersState.G.unknown ? null : parseCsvSet(layersState.G.values),
        S: layersState.S.unknown ? null : parseCsvSet(layersState.S.values),
        H: layersState.H.unknown ? null : parseCsvSet(layersState.H.values),
        evidence: parsedEvidence || null
      };

      const res = await fetch('/api/swi-v2/permit/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.evaluation) {
        setPermitResult(data.evaluation);
      } else {
        setPermitError(data.error || 'Failed to evaluate Governing Permit');
      }
    } catch (e: any) {
      setPermitError(e?.message || 'Request failed');
    } finally {
      setIsEvaluatingPermit(false);
    }
  };

  const loadPermitPreset = (preset: 'permitted' | 'rejected_layer' | 'unknown_layer' | 'empty_evidence') => {
    setConditionsInput('consent_verified, audit_logged');
    const base = {
      L: { unknown: false, values: 'consent_verified, audit_logged, lawful_basis' },
      G: { unknown: false, values: 'consent_verified, audit_logged, board_policy' },
      S: { unknown: false, values: 'consent_verified, audit_logged, sandbox_pass' },
      H: { unknown: false, values: 'consent_verified, audit_logged, reviewer_signoff' }
    };
    if (preset === 'rejected_layer') {
      base.S.values = 'consent_verified';
      setEvidenceInput('{"artifact": "signed-review-001"}');
    } else if (preset === 'unknown_layer') {
      base.H.unknown = true;
      setEvidenceInput('{"artifact": "signed-review-001"}');
    } else if (preset === 'empty_evidence') {
      setEvidenceInput('');
    } else {
      setEvidenceInput('{"artifact": "signed-review-001"}');
    }
    setLayersState(base);
  };

  const parseM11PayloadJson = (): unknown => {
    try {
      return JSON.parse(m11Payload);
    } catch {
      return m11Payload;
    }
  };

  const handleComputeM11Digest = async () => {
    setIsM11Busy(true);
    setM11Result(null);
    try {
      const res = await fetch('/api/swi-v2/m11/compute-digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: parseM11PayloadJson(),
          foundation_version: m11FoundationVersion,
          evidence_schema_version: m11SchemaVersion,
          evidence_id: m11EvidenceId,
          source_reference: m11SourceRef
        })
      });
      const data = await res.json();
      if (res.ok && data.integrity_reference) {
        setM11Digest(data.integrity_reference);
      } else {
        setM11Result({ admitted: false, errorType: 'DigestError', error: data.error || 'Digest computation failed' });
      }
    } catch (e: any) {
      setM11Result({ admitted: false, errorType: 'NetworkError', error: e?.message });
    } finally {
      setIsM11Busy(false);
    }
  };

  const handleAdmitM11 = async () => {
    setIsM11Busy(true);
    try {
      const res = await fetch('/api/swi-v2/m11/admit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: parseM11PayloadJson(),
          foundation_version: m11FoundationVersion,
          evidence_schema_version: m11SchemaVersion,
          evidence_id: m11EvidenceId,
          integrity_reference: m11Digest,
          verification_status: m11VerificationStatus,
          source_reference: m11SourceRef
        })
      });
      const data = await res.json();
      setM11Result(data);
    } catch (e: any) {
      setM11Result({ admitted: false, errorType: 'NetworkError', error: e?.message });
    } finally {
      setIsM11Busy(false);
    }
  };

  const handleTamperM11 = () => {
    setM11Payload('{"b": 999, "a": 1, "tampered": true}');
    setM11Result(null);
  };

  const handleLoadReferenceVector = () => {
    setM11Payload(REFERENCE_VECTOR.payload);
    setM11FoundationVersion(REFERENCE_VECTOR.foundation_version);
    setM11SchemaVersion(REFERENCE_VECTOR.evidence_schema_version);
    setM11EvidenceId(REFERENCE_VECTOR.evidence_id);
    setM11SourceRef(REFERENCE_VECTOR.source_reference);
    setM11VerificationStatus(REFERENCE_VECTOR.verification_status);
    setM11Digest(REFERENCE_VECTOR.integrity_reference);
    setM11Result(null);
  };

  const handleRunCekObserve = async () => {
    setIsCekBusy(true);
    setCekError(null);
    try {
      let parsedContext: Record<string, unknown> = {};
      if (cekContextInput.trim()) {
        parsedContext = JSON.parse(cekContextInput);
      }
      const res = await fetch('/api/cek/geometry-observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cekTextInput,
          context: parsedContext,
          evidenceReference: 'cek-ui-trace'
        })
      });
      const data = await res.json();
      if (res.ok && data.bundle) {
        setCekBundle(data.bundle);
      } else {
        setCekError(data.error || 'CEK observation failed');
      }
    } catch (e: any) {
      setCekError(e?.message || 'Invalid JSON context or request error');
    } finally {
      setIsCekBusy(false);
    }
  };

  const handleRunHiddenEdgeDemo = async () => {
    setIsCekBusy(true);
    setCekError(null);
    try {
      const res = await fetch('/api/cek/hidden-edge-demo', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.bundle) {
        setCekBundle(data.bundle);
      } else {
        setCekError(data.error || 'Hidden edge demo failed');
      }
    } catch (e: any) {
      setCekError(e?.message || 'Request failed');
    } finally {
      setIsCekBusy(false);
    }
  };

  const getModuleBadgeClasses = (status: string) => {
    if (status.startsWith('SEALED')) {
      return 'bg-[#00ff41]/10 text-[#00ff41] border-[#00ff41]/30';
    }
    if (status.startsWith('FROZEN')) {
      return 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30';
    }
    return 'bg-red-500/10 text-red-400 border-red-500/30';
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Upstream Connection Banner */}
      <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-[#00ff41]" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <GitBranch className="w-5 h-5 text-[#00ff41]" />
              <h2 className="text-sm font-mono font-bold uppercase tracking-widest text-white">
                Kelronmos GitHub Upstream & CEK-GEO-001 Integration
              </h2>
              {statusData && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase border ${
                    statusData.sync.connectionStatus === 'ONLINE_VERIFIED'
                      ? 'bg-[#00ff41]/10 text-[#00ff41] border-[#00ff41]/30'
                      : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'
                  }`}
                >
                  {statusData.sync.connectionStatus}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-zinc-400 pt-1">
              <a
                href={statusData?.repository.url || 'https://github.com/Kelronmos/SWI-V2-Modules-11-22'}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-[#00ff41] hover:underline"
              >
                {statusData?.repository.url || 'https://github.com/Kelronmos/SWI-V2-Modules-11-22'}
                <ExternalLink className="w-3 h-3" />
              </a>
              <span>Branch: <strong className="text-zinc-200">{statusData?.repository.branch || 'main'}</strong></span>
              <span>Author: <strong className="text-zinc-200">{statusData?.ownerIdentity?.authorName || 'Keletso Ronald Mosidila'}</strong></span>
              <span className="px-2 py-0.5 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-[10px]">
                production_authorized: false
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleSyncUpstream}
              disabled={isSyncing}
              className="px-4 py-2 bg-[#00ff41] text-black font-mono font-bold text-xs uppercase tracking-widest rounded hover:bg-[#00ff41]/90 transition-all disabled:opacity-50 flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing GitHub...' : 'Sync All Kelronmos Repos'}
            </button>
          </div>
        </div>

        {syncError && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded text-xs font-mono text-red-400">
            {syncError}
          </div>
        )}

        {statusData && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5 pt-5 border-t border-[#262626]">
            <div className="bg-black/50 border border-[#262626] p-3 rounded">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">V2 Local Baseline SHA</p>
              <p className="text-xs font-mono text-zinc-200 truncate mt-1" title={statusData.sync.localBaselineSha}>
                {statusData.sync.localBaselineSha}
              </p>
            </div>
            <div className="bg-black/50 border border-[#262626] p-3 rounded">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">V2 Remote HEAD SHA</p>
              <p className="text-xs font-mono text-[#00ff41] truncate mt-1" title={statusData.sync.remoteHeadSha || 'Not synced yet'}>
                {statusData.sync.remoteHeadSha || 'Click "Sync All Kelronmos Repos"'}
              </p>
            </div>
            <div className="bg-black/50 border border-[#262626] p-3 rounded">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">Last V2 Upstream Commit</p>
              <p className="text-xs font-mono text-zinc-300 truncate mt-1">
                {statusData.sync.lastCommitMessage || 'PR #18 baseline snapshot'}
              </p>
              {statusData.sync.lastCommitAuthor && (
                <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                  by {statusData.sync.lastCommitAuthor}
                </p>
              )}
            </div>
            <div className="bg-black/50 border border-[#262626] p-3 rounded">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">Branches / Synced UTC</p>
              <p className="text-xs font-mono text-zinc-300 mt-1">
                {statusData.sync.branchesCount !== null ? `${statusData.sync.branchesCount} branches` : 'Cached manifest'}
              </p>
              <p className="text-[10px] font-mono text-zinc-500 mt-0.5 truncate">
                {new Date(statusData.sync.syncedAtUtc).toLocaleString()}
              </p>
            </div>
          </div>
        )}

        {/* Linked Kelronmos Repositories (V2, CEK, V1) */}
        {statusData?.sync.linkedRepos && statusData.sync.linkedRepos.length > 0 && (
          <div className="mt-5 pt-5 border-t border-[#262626]">
            <h3 className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-300 mb-3 flex items-center gap-2">
              <Link2 className="w-3.5 h-3.5 text-[#00ff41]" />
              Linked Kelronmos Repositories (kelronmosidila@gmail.com)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {statusData.sync.linkedRepos.map((repo) => (
                <div key={repo.id} className="bg-black/60 border border-[#262626] rounded p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={repo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-mono font-bold text-[#00ff41] hover:underline flex items-center gap-1 truncate"
                    >
                      {repo.owner}/{repo.name}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase border ${
                        repo.connectionStatus === 'ONLINE_VERIFIED'
                          ? repo.headAligned
                            ? 'bg-[#00ff41]/10 text-[#00ff41] border-[#00ff41]/30'
                            : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                          : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'
                      }`}
                    >
                      {repo.connectionStatus === 'ONLINE_VERIFIED'
                        ? repo.updateAvailable
                          ? 'UPDATE_AVAILABLE'
                          : 'ALIGNED'
                        : 'CACHED'}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-zinc-400 leading-snug">{repo.role}</p>
                  <p className="text-[10px] font-mono text-zinc-500 truncate" title={repo.localBaselineSha}>
                    baseline: {repo.localBaselineSha.slice(0, 12)}
                    {repo.remoteHeadSha ? ` · remote: ${repo.remoteHeadSha.slice(0, 12)}` : ''}
                  </p>
                  {repo.lastCommitMessage && (
                    <p className="text-[10px] font-mono text-zinc-300 truncate">{repo.lastCommitMessage}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {statusData?.sync.remoteModuleStatusSnippet && (
          <div className="mt-4">
            <button
              onClick={() => setShowRemoteDoc(!showRemoteDoc)}
              className="text-[10px] font-mono uppercase tracking-widest text-[#00ff41] hover:underline flex items-center gap-1.5"
            >
              <FileCode className="w-3.5 h-3.5" />
              {showRemoteDoc ? 'Hide Live docs/MODULE_STATUS.md' : 'View Live docs/MODULE_STATUS.md from GitHub'}
            </button>
            {showRemoteDoc && (
              <pre className="mt-2 p-4 bg-black border border-[#262626] rounded text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">
                {statusData.sync.remoteModuleStatusSnippet}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* Non-claims & Governing Formula Banner */}
      {statusData && (
        <section className="bg-black/70 border border-[#262626] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Lock className="w-4 h-4 text-yellow-400 shrink-0" />
            <div>
              <p className="text-[10px] font-mono text-zinc-500 uppercase">Governing Authorization Predicate (contract: governing_permit_v0)</p>
              <p className="text-xs font-mono text-[#00ff41] font-bold">{statusData.governingFormula}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {statusData.nonClaims.map((claim, idx) => (
              <span
                key={idx}
                className="px-2 py-1 bg-zinc-900 border border-zinc-800 rounded text-[10px] font-mono text-zinc-400"
              >
                {claim}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* CEK Geometry & Flow Observability Workbench (Kelronmos/Cek + CEK-GEO-001) */}
      <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Eye className="w-4 h-4 text-[#00ff41]" />
              CEK Geometry & Flow Observability (Kelronmos/Cek + CEK-GEO-001)
            </h3>
            <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
              6D Vector Distance · Forbidden Authority-Key Stripping · UNKNOWN Frontier Preservation · Deterministic Replay
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunHiddenEdgeDemo}
              disabled={isCekBusy}
              className="px-3 py-1.5 bg-yellow-500/10 border border-yellow-500/40 text-yellow-300 font-mono text-[10px] uppercase tracking-wider rounded hover:bg-yellow-500/20 transition-all"
            >
              Run Hidden-Edge Frontier Demo
            </button>
            <button
              type="button"
              onClick={handleRunCekObserve}
              disabled={isCekBusy}
              className="px-3 py-1.5 bg-[#00ff41] text-black font-mono font-bold text-[10px] uppercase tracking-wider rounded hover:bg-[#00ff41]/90 transition-all"
            >
              {isCekBusy ? 'Observing...' : 'Observe CEK Flow'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">
              Observation Input Text
            </label>
            <input
              type="text"
              value={cekTextInput}
              onChange={(e) => setCekTextInput(e.target.value)}
              className="w-full bg-black border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
            />
          </div>
          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">
              Context JSON (forbidden auth keys are stripped fail-closed)
            </label>
            <input
              type="text"
              value={cekContextInput}
              onChange={(e) => setCekContextInput(e.target.value)}
              className="w-full bg-black border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
            />
          </div>
        </div>

        {cekError && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-xs font-mono text-red-400">
            {cekError}
          </div>
        )}

        {cekBundle && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="bg-black/60 border border-[#262626] rounded p-3.5 space-y-2">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">6D Euclidean Measurement</p>
              <p className="text-sm font-mono font-bold text-[#00ff41]">
                D = {cekBundle.observation.measurement.distance.toFixed(4)} ({cekBundle.observation.measurement.classification})
              </p>
              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-zinc-300">
                {Object.entries(cekBundle.observation.measurement.vector).map(([dim, val]) => (
                  <span key={dim} className="bg-zinc-900 px-2 py-0.5 rounded">
                    {dim}: {Number(val).toFixed(2)}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-black/60 border border-[#262626] rounded p-3.5 space-y-2">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">Visibility Frontier & Stripped Keys</p>
              <p className="text-xs font-mono text-zinc-200">
                Finding: <strong className={cekBundle.finding.visibility === 'UNKNOWN' ? 'text-yellow-400' : 'text-[#00ff41]'}>{cekBundle.finding.visibility}</strong>
                {cekBundle.finding.frontier ? ` @ ${cekBundle.finding.frontier}` : ''}
              </p>
              <p className="text-[10px] font-mono text-zinc-400">{cekBundle.finding.reason}</p>
              <p className="text-[10px] font-mono text-red-400">
                Stripped forbidden auth keys: {cekBundle.observation.stripped_auth_keys.length > 0 ? cekBundle.observation.stripped_auth_keys.join(', ') : 'none'}
              </p>
            </div>

            <div className="bg-black/60 border border-[#262626] rounded p-3.5 space-y-2">
              <p className="text-[10px] font-mono text-zinc-500 uppercase">Replay & Authority Invariants</p>
              <p className="text-xs font-mono text-[#00ff41]">
                Deterministic Replay Match: {String(cekBundle.replay.match)}
              </p>
              <p className="text-[10px] font-mono text-zinc-400 truncate" title={cekBundle.observation.content_hash}>
                obs sha256: {cekBundle.observation.content_hash}
              </p>
              <p className="text-[10px] font-mono text-red-400">
                authority_established: {String(cekBundle.authorityEstablished)} · execution_permitted: {String(cekBundle.executionPermitted)}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Modules 11–22 Registry Grid */}
      <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-mono font-bold uppercase tracking-widest flex items-center gap-2 text-white">
            <Layers className="w-4 h-4 text-[#00ff41]" />
            Upstream Modules 11–22 Status Registry
          </h3>
          <span className="text-[10px] font-mono text-zinc-500 uppercase">
            Observational Sync Only — Status ≠ Production Authorization
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(statusData?.modules || []).map((mod) => (
            <div
              key={mod.id}
              className="bg-black/60 border border-[#262626] rounded p-3.5 hover:border-[#00ff41]/30 transition-colors flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-mono font-bold text-white">
                    {mod.id} · {mod.name}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[9px] font-mono uppercase border ${getModuleBadgeClasses(mod.status)}`}>
                    {mod.status}
                  </span>
                </div>
                <p className="text-[10px] font-mono text-zinc-500">{mod.packagePath}</p>
                <p className="text-[11px] font-mono text-zinc-400 mt-1.5 leading-relaxed">{mod.notes}</p>
              </div>
              {mod.contractId && (
                <div className="pt-2 border-t border-[#1e1e1e] text-[10px] font-mono text-[#00ff41]">
                  contract: {mod.contractId}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Spine Workbenches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Governing Formula Permit(a) Evaluator */}
        <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <ShieldCheck className="w-4 h-4 text-[#00ff41]" />
              Governing Formula Evaluator (Permit(a))
            </h3>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => loadPermitPreset('permitted')}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-300 hover:border-[#00ff41]"
              >
                Permitted
              </button>
              <button
                type="button"
                onClick={() => loadPermitPreset('rejected_layer')}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-300 hover:border-red-500"
              >
                Layer Fail
              </button>
              <button
                type="button"
                onClick={() => loadPermitPreset('unknown_layer')}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-300 hover:border-yellow-500"
              >
                Unknown Layer
              </button>
              <button
                type="button"
                onClick={() => loadPermitPreset('empty_evidence')}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-300 hover:border-red-500"
              >
                Empty E(a)
              </button>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">
              Required Conditions C(a) (comma-separated)
            </label>
            <input
              type="text"
              value={conditionsInput}
              onChange={(e) => setConditionsInput(e.target.value)}
              className="w-full bg-black border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              { key: 'L', label: 'L — Legal Layer' },
              { key: 'G', label: 'G — Governance Layer' },
              { key: 'S', label: 'S — Safety Layer' },
              { key: 'H', label: 'H — Human Layer' }
            ] as const).map(({ key, label }) => (
              <div key={key} className="bg-black/50 border border-[#262626] rounded p-2.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-zinc-400 uppercase">{label}</span>
                  <label className="flex items-center gap-1.5 text-[10px] font-mono text-yellow-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layersState[key].unknown}
                      onChange={(e) =>
                        setLayersState((prev) => ({
                          ...prev,
                          [key]: { ...prev[key], unknown: e.target.checked }
                        }))
                      }
                      className="accent-yellow-400"
                    />
                    UNKNOWN (null)
                  </label>
                </div>
                <input
                  type="text"
                  disabled={layersState[key].unknown}
                  value={layersState[key].values}
                  onChange={(e) =>
                    setLayersState((prev) => ({
                      ...prev,
                      [key]: { ...prev[key], values: e.target.value }
                    }))
                  }
                  className="w-full bg-black border border-[#262626] rounded px-2 py-1.5 font-mono text-[11px] text-zinc-200 disabled:opacity-40 focus:outline-none focus:border-[#00ff41]/50"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">
              Evidence Payload E(a) (empty = REJECTED)
            </label>
            <input
              type="text"
              value={evidenceInput}
              onChange={(e) => setEvidenceInput(e.target.value)}
              placeholder='{"artifact": "signed-review-001"}'
              className="w-full bg-black border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
            />
          </div>

          <button
            type="button"
            onClick={handleEvaluatePermit}
            disabled={isEvaluatingPermit}
            className="w-full bg-[#00ff41] text-black font-mono font-bold py-2.5 rounded hover:bg-[#00ff41]/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2 uppercase text-xs tracking-widest"
          >
            <Play className="w-3.5 h-3.5" />
            {isEvaluatingPermit ? 'Evaluating...' : 'Evaluate Permit(a)'}
          </button>

          {permitError && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-xs font-mono text-red-400">
              {permitError}
            </div>
          )}

          {permitResult && (
            <div className="p-4 bg-black border border-[#262626] rounded space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {permitResult.outcome === 'PERMITTED' && <CheckCircle2 className="w-4 h-4 text-[#00ff41]" />}
                  {permitResult.outcome === 'REJECTED' && <XCircle className="w-4 h-4 text-red-400" />}
                  {permitResult.outcome === 'UNKNOWN' && <AlertTriangle className="w-4 h-4 text-yellow-400" />}
                  <span
                    className={`text-sm font-mono font-bold uppercase ${
                      permitResult.outcome === 'PERMITTED'
                        ? 'text-[#00ff41]'
                        : permitResult.outcome === 'UNKNOWN'
                        ? 'text-yellow-400'
                        : 'text-red-400'
                    }`}
                  >
                    {permitResult.outcome}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-zinc-500">reason: {permitResult.reason}</span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {(['L', 'G', 'S', 'H'] as const).map((layer) => {
                  const st = permitResult.layer_status[layer];
                  return (
                    <div key={layer} className="p-2 bg-zinc-900/60 border border-[#262626] rounded text-center">
                      <p className="text-[10px] font-mono text-zinc-500">{layer}</p>
                      <p
                        className={`text-xs font-mono font-bold uppercase ${
                          st === 'ok' ? 'text-[#00ff41]' : st === 'unknown' ? 'text-yellow-400' : 'text-red-400'
                        }`}
                      >
                        {st}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2 text-[10px] font-mono text-zinc-400 pt-1">
                <span>evidence_present: {String(permitResult.evidence_present)}</span>
                <span>·</span>
                <span>proven: {String(permitResult.proven)}</span>
                <span>·</span>
                <span>sealed: {String(permitResult.sealed)}</span>
                <span>·</span>
                <span>production_authorized: {String(permitResult.production_authorized)}</span>
              </div>
            </div>
          )}
        </section>

        {/* Module 11 Foundation Admission Gate Workbench */}
        <section className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase tracking-widest flex items-center gap-2 text-white">
              <Terminal className="w-4 h-4 text-[#00ff41]" />
              Module 11 Foundation Admission Gate
            </h3>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={handleLoadReferenceVector}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-zinc-300 hover:border-[#00ff41]"
              >
                Ref Vector
              </button>
              <button
                type="button"
                onClick={handleTamperM11}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[9px] font-mono text-red-400 hover:border-red-500"
              >
                Tamper Payload
              </button>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Payload JSON</label>
            <textarea
              value={m11Payload}
              onChange={(e) => setM11Payload(e.target.value)}
              rows={2}
              className="w-full bg-black border border-[#262626] rounded px-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">evidence_id</label>
              <input
                type="text"
                value={m11EvidenceId}
                onChange={(e) => setM11EvidenceId(e.target.value)}
                className="w-full bg-black border border-[#262626] rounded px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">source_reference</label>
              <input
                type="text"
                value={m11SourceRef}
                onChange={(e) => setM11SourceRef(e.target.value)}
                className="w-full bg-black border border-[#262626] rounded px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">foundation_version</label>
              <input
                type="text"
                value={m11FoundationVersion}
                onChange={(e) => setM11FoundationVersion(e.target.value)}
                className="w-full bg-black border border-[#262626] rounded px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">verification_status</label>
              <select
                value={m11VerificationStatus}
                onChange={(e) => setM11VerificationStatus(e.target.value)}
                className="w-full bg-black border border-[#262626] rounded px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none focus:border-[#00ff41]/50"
              >
                <option value="foundation_verified_test_fixture">foundation_verified_test_fixture</option>
                <option value="v1_trainer_pipeline_completed">v1_trainer_pipeline_completed</option>
                <option value="unverified_draft">unverified_draft (will reject)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">
              integrity_reference (canonicalization_v0 SHA-256)
            </label>
            <input
              type="text"
              value={m11Digest}
              onChange={(e) => setM11Digest(e.target.value)}
              className="w-full bg-black border border-[#262626] rounded px-2.5 py-1.5 font-mono text-[11px] text-[#00ff41] focus:outline-none focus:border-[#00ff41]/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleComputeM11Digest}
              disabled={isM11Busy}
              className="bg-black border border-[#00ff41]/40 text-[#00ff41] font-mono font-bold py-2.5 rounded hover:bg-[#00ff41]/10 transition-all disabled:opacity-50 flex items-center justify-center gap-2 uppercase text-xs tracking-wider"
            >
              <Hash className="w-3.5 h-3.5" />
              Compute v0 Digest
            </button>
            <button
              type="button"
              onClick={handleAdmitM11}
              disabled={isM11Busy}
              className="bg-[#00ff41] text-black font-mono font-bold py-2.5 rounded hover:bg-[#00ff41]/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2 uppercase text-xs tracking-wider"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Submit to M11 Gate
            </button>
          </div>

          {m11Result && (
            <div
              className={`p-4 rounded border font-mono text-xs space-y-2 ${
                m11Result.admitted
                  ? 'bg-[#00ff41]/5 border-[#00ff41]/40 text-[#00ff41]'
                  : 'bg-red-500/10 border-red-500/40 text-red-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase flex items-center gap-2">
                  {m11Result.admitted ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      ADMITTED BY MODULE 11
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      FAIL-CLOSED REJECTED ({m11Result.errorType})
                    </>
                  )}
                </span>
              </div>
              {m11Result.admitted ? (
                <pre className="text-[11px] text-zinc-300 bg-black/70 p-2.5 rounded border border-[#262626] overflow-x-auto">
                  {JSON.stringify(m11Result.result, null, 2)}
                </pre>
              ) : (
                <p className="text-[11px] text-red-300">{m11Result.error}</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
