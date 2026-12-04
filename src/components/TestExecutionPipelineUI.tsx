import React, { useState, useEffect } from 'react';
import { 
  Play, 
  ShieldCheck, 
  ShieldAlert, 
  FileCheck2, 
  Download, 
  Upload, 
  Trash2, 
  Edit3, 
  RefreshCw, 
  Terminal, 
  Lock, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle,
  FileCode,
  Layers,
  Key,
  Database
} from 'lucide-react';

interface TestItem {
  id: string;
  name: string;
  classification: string;
  targetModule: string;
  description: string;
  expectedResult: string;
  isSimulation: boolean;
  simulationNotes?: string;
}

interface TestRecordView {
  original_record: {
    record_id: string;
    test_id: string;
    test_name: string;
    test_classification: string;
    execution_status: string;
    started_at_utc: string;
    finished_at_utc: string;
    duration_ms: number;
    exit_code: number | null;
    stdout_reference: string;
    stderr_reference: string;
    record_integrity: {
      canonical_digest: string;
      algorithm: string;
    };
    signature_metadata: {
      signature: string;
      key_id: string;
      algorithm: string;
      public_key_pem: string;
    } | null;
    authorization_status: {
      admitted: boolean;
      authorized: boolean;
      note: string;
    };
  };
  annotations: Array<{
    edit_id: string;
    editor_identity: string;
    edit_timestamp_utc: string;
    notes: string;
    tags: string[];
    reason_for_change: string;
    annotation_sha256: string;
  }>;
  integrity: {
    original_digest_valid: boolean;
    signature_valid: boolean;
    computed_digest: string;
  };
}

export default function TestExecutionPipelineUI() {
  const [catalogue, setCatalogue] = useState<TestItem[]>([]);
  const [records, setRecords] = useState<TestRecordView[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<TestRecordView | null>(null);
  const [isRunning, setIsRunning] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'tests' | 'simulations' | 'evidence' | 'clearing'>('tests');
  
  // Annotation state
  const [annotationNote, setAnnotationNote] = useState('');
  const [annotationEditor, setAnnotationEditor] = useState('');
  const [annotationReason, setAnnotationReason] = useState('Verification review');
  const [annotationTags, setAnnotationTags] = useState('audit, verified');
  const [isAnnotating, setIsAnnotating] = useState(false);

  // Clearing state
  const [clearingScope, setClearingScope] = useState<string>('CLEAR_APPLICATION_CACHE');
  const [clearingPreview, setClearingPreview] = useState<any>(null);
  const [clearingConfirmed, setClearingConfirmed] = useState(false);
  const [clearingResult, setClearingResult] = useState<any>(null);

  // Import state
  const [importJsonText, setImportJsonText] = useState('');
  const [importResult, setImportResult] = useState<any>(null);

  useEffect(() => {
    fetchCatalogue();
    fetchRecords();
  }, []);

  const fetchCatalogue = async () => {
    try {
      const res = await fetch('/api/tests/catalogue');
      if (res.ok) setCatalogue(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const fetchRecords = async () => {
    try {
      const res = await fetch('/api/tests/records');
      if (res.ok) {
        const data = await res.json();
        setRecords(data);
        if (data.length > 0 && !selectedRecord) {
          setSelectedRecord(data[0]);
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const runTest = async (testId?: string) => {
    setIsRunning(testId || 'ALL');
    try {
      const res = await fetch('/api/tests/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ testId })
      });
      if (res.ok) {
        await fetchRecords();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRunning(null);
    }
  };

  const handleAddAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !annotationEditor.trim()) return;

    try {
      const res = await fetch(`/api/tests/record/${selectedRecord.original_record.record_id}/annotate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editorIdentity: annotationEditor,
          notes: annotationNote,
          tags: annotationTags.split(',').map(t => t.trim()),
          reason: annotationReason
        })
      });

      if (res.ok) {
        setIsAnnotating(false);
        setAnnotationNote('');
        await fetchRecords();
        // Update selected record view
        const recRes = await fetch(`/api/tests/record/${selectedRecord.original_record.record_id}`);
        if (recRes.ok) setSelectedRecord(await recRes.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handlePreviewClear = async (scope: string) => {
    setClearingScope(scope);
    setClearingConfirmed(false);
    setClearingResult(null);
    try {
      const res = await fetch('/api/data/preview-clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope })
      });
      if (res.ok) {
        const data = await res.json();
        setClearingPreview(data.preview);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleExecuteClear = async () => {
    if (!clearingConfirmed) return;
    try {
      const res = await fetch('/api/data/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: clearingScope, confirmed: true })
      });
      if (res.ok) {
        const data = await res.json();
        setClearingResult(data.result);
        setClearingPreview(null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleImport = async () => {
    if (!importJsonText.trim()) return;
    try {
      const res = await fetch('/api/tests/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageJson: importJsonText })
      });
      if (res.ok) {
        const data = await res.json();
        setImportResult(data.result);
        setImportJsonText('');
      } else {
        const err = await res.json();
        setImportResult({ valid: false, summary: `Import failed: ${err.error}` });
      }
    } catch (e: any) {
      setImportResult({ valid: false, summary: `Error: ${e.message}` });
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner with Strict Separation Notice */}
      <div className="bg-[#111] border border-[#262626] p-4 rounded-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#00ff41]" />
            <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-white">
              SWI Test Execution, Cryptographic Signatures &amp; Evidence Engine
            </h2>
          </div>
          <p className="text-xs font-mono text-zinc-500 mt-1">
            DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION | OBSERVATION ≠ AUTHORITY
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => runTest()}
            disabled={isRunning !== null}
            className="bg-[#00ff41]/10 text-[#00ff41] border border-[#00ff41]/40 hover:bg-[#00ff41]/20 px-3 py-1.5 rounded font-mono text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Run Entire Suite
          </button>
          <a
            href="/api/tests/export/json"
            download
            className="bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 px-3 py-1.5 rounded font-mono text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </a>
          <a
            href="/api/tests/export/csv"
            download
            className="bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 px-3 py-1.5 rounded font-mono text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </a>
          <a
            href="/api/tests/export/html"
            target="_blank"
            rel="noreferrer"
            className="bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 px-3 py-1.5 rounded font-mono text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            HTML
          </a>
        </div>
      </div>

      {/* Sub Navigation */}
      <div className="flex border-b border-[#262626] gap-2 pb-1">
        <button
          onClick={() => setActiveSubTab('tests')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider rounded-t ${
            activeSubTab === 'tests'
              ? 'bg-[#181818] text-[#00ff41] border-b-2 border-[#00ff41]'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Test Catalogue ({catalogue.length})
        </button>
        <button
          onClick={() => setActiveSubTab('evidence')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider rounded-t ${
            activeSubTab === 'evidence'
              ? 'bg-[#181818] text-[#00ff41] border-b-2 border-[#00ff41]'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Evidence &amp; Signatures ({records.length})
        </button>
        <button
          onClick={() => setActiveSubTab('simulations')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider rounded-t ${
            activeSubTab === 'simulations'
              ? 'bg-[#181818] text-[#00ff41] border-b-2 border-[#00ff41]'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Simulation Disclosures (6)
        </button>
        <button
          onClick={() => setActiveSubTab('clearing')}
          className={`px-4 py-2 font-mono text-xs uppercase tracking-wider rounded-t ${
            activeSubTab === 'clearing'
              ? 'bg-[#181818] text-[#00ff41] border-b-2 border-[#00ff41]'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Safe Data Clearing
        </button>
      </div>

      {/* SUB-TAB 1: TEST CATALOGUE */}
      {activeSubTab === 'tests' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {catalogue.map((test) => (
            <div
              key={test.id}
              className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-5 flex flex-col justify-between space-y-4 hover:border-zinc-600 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs text-zinc-500">{test.id}</span>
                  <span
                    className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded border ${
                      test.classification === 'REAL_TEST'
                        ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                        : test.classification === 'ADVERSARIAL_TEST'
                        ? 'bg-red-500/10 text-red-400 border-red-500/30'
                        : test.classification === 'CONTRACT_TEST'
                        ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                        : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'
                    }`}
                  >
                    {test.classification}
                  </span>
                </div>
                <h3 className="font-mono font-bold text-sm text-white mb-2">{test.name}</h3>
                <p className="text-xs text-zinc-400 mb-3">{test.description}</p>
                <div className="text-[11px] font-mono text-zinc-500 bg-black p-2 rounded border border-[#1f1f1f]">
                  <span className="text-zinc-400">Target:</span> {test.targetModule}
                </div>
              </div>

              <div className="pt-2 border-t border-[#1f1f1f] flex items-center justify-between">
                <span className="text-[10px] font-mono text-zinc-600">
                  {test.isSimulation ? 'CONTRACT DOUBLE' : 'REAL EXECUTION TARGET'}
                </span>
                <button
                  onClick={() => runTest(test.id)}
                  disabled={isRunning !== null}
                  className="bg-[#00ff41]/10 text-[#00ff41] border border-[#00ff41]/30 hover:bg-[#00ff41]/20 px-3 py-1 rounded font-mono text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {isRunning === test.id ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  Execute
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 2: EVIDENCE & SIGNATURES */}
      {activeSubTab === 'evidence' && (
        <div className="grid grid-cols-12 gap-6">
          {/* Records List (Left) */}
          <div className="col-span-12 lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs text-zinc-400 uppercase tracking-widest">
                Immutable Records ({records.length})
              </span>
              <button
                onClick={fetchRecords}
                className="text-zinc-500 hover:text-[#00ff41] font-mono text-xs flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>

            <div className="space-y-2 max-h-[700px] overflow-y-auto pr-1">
              {records.map((rec) => {
                const orig = rec.original_record;
                const isSelected = selectedRecord?.original_record.record_id === orig.record_id;
                return (
                  <div
                    key={orig.record_id}
                    onClick={() => setSelectedRecord(rec)}
                    className={`p-3 rounded border font-mono cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#161616] border-[#00ff41]/50'
                        : 'bg-[#0f0f0f] border-[#222] hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-zinc-300 font-bold">{orig.test_id}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] ${
                          orig.execution_status === 'PASS'
                            ? 'bg-[#00ff41]/10 text-[#00ff41]'
                            : 'bg-red-500/10 text-red-500'
                        }`}
                      >
                        {orig.execution_status}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate mb-2">{orig.test_name}</div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-500">
                      <span>{orig.duration_ms}ms</span>
                      <span className="text-cyan-400">
                        {orig.signature_metadata ? 'Ed25519 SIGNED' : 'UNSIGNED'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Record Detail (Right) */}
          <div className="col-span-12 lg:col-span-7">
            {selectedRecord ? (
              <div className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-6">
                {/* Header */}
                <div className="border-b border-[#222] pb-4 flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono text-zinc-500">
                      {selectedRecord.original_record.record_id}
                    </span>
                    <h3 className="font-mono text-base font-bold text-white mt-1">
                      {selectedRecord.original_record.test_name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsAnnotating(true)}
                      className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-600 px-3 py-1 rounded font-mono text-xs flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Add Annotation
                    </button>
                  </div>
                </div>

                {/* 5-Layer Status Matrix */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="bg-black border border-[#222] p-3 rounded">
                    <span className="text-[10px] text-zinc-500 block mb-1">EXECUTION STATUS</span>
                    <span
                      className={`font-bold ${
                        selectedRecord.original_record.execution_status === 'PASS'
                          ? 'text-[#00ff41]'
                          : 'text-red-500'
                      }`}
                    >
                      {selectedRecord.original_record.execution_status}
                    </span>
                  </div>

                  <div className="bg-black border border-[#222] p-3 rounded">
                    <span className="text-[10px] text-zinc-500 block mb-1">SHA-256 INTEGRITY</span>
                    <span
                      className={`font-bold ${
                        selectedRecord.integrity.original_digest_valid
                          ? 'text-[#00ff41]'
                          : 'text-red-500'
                      }`}
                    >
                      {selectedRecord.integrity.original_digest_valid ? 'BYTE_MATCH_VALID' : 'TAMPERED'}
                    </span>
                  </div>

                  <div className="bg-black border border-[#222] p-3 rounded">
                    <span className="text-[10px] text-zinc-500 block mb-1">SIGNATURE (Ed25519)</span>
                    <span
                      className={`font-bold ${
                        selectedRecord.integrity.signature_valid ? 'text-cyan-400' : 'text-zinc-500'
                      }`}
                    >
                      {selectedRecord.integrity.signature_valid ? 'VERIFIED' : 'UNVERIFIED'}
                    </span>
                  </div>

                  <div className="bg-black border border-[#222] p-3 rounded">
                    <span className="text-[10px] text-zinc-500 block mb-1">SWI AUTHORIZATION</span>
                    <span className="font-bold text-amber-500">DENIED (PASS≠AUTH)</span>
                  </div>
                </div>

                {/* Canonical SHA-256 & Signature Details */}
                <div className="bg-black border border-[#222] p-4 rounded space-y-3 font-mono text-xs">
                  <div>
                    <span className="text-zinc-500 text-[10px] uppercase block">
                      Canonical Record Digest (SHA-256)
                    </span>
                    <span className="text-[#00ff41] break-all">
                      {selectedRecord.original_record.record_integrity.canonical_digest}
                    </span>
                  </div>

                  {selectedRecord.original_record.signature_metadata && (
                    <div>
                      <span className="text-zinc-500 text-[10px] uppercase block">
                        Digital Signature ({selectedRecord.original_record.signature_metadata.algorithm})
                      </span>
                      <span className="text-cyan-400 break-all text-[11px]">
                        {selectedRecord.original_record.signature_metadata.signature}
                      </span>
                      <div className="text-zinc-500 text-[10px] mt-1">
                        Key ID: {selectedRecord.original_record.signature_metadata.key_id}
                      </div>
                    </div>
                  )}
                </div>

                {/* Execution Output (stdout/stderr) */}
                <div className="space-y-2">
                  <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#00ff41]" /> Execution Output
                  </span>
                  <pre className="bg-black border border-[#222] p-3 rounded text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-48 whitespace-pre-wrap">
                    {selectedRecord.original_record.stdout_reference || '(No stdout output)'}
                  </pre>
                </div>

                {/* Versioned Annotations (Child Records) */}
                <div className="space-y-3 border-t border-[#222] pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Edit3 className="w-3.5 h-3.5 text-zinc-400" /> Versioned Annotations (
                      {selectedRecord.annotations.length})
                    </span>
                  </div>

                  {selectedRecord.annotations.length === 0 ? (
                    <p className="text-xs font-mono text-zinc-600">
                      No user annotations added. Original execution record remains pristine.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedRecord.annotations.map((ann) => (
                        <div
                          key={ann.edit_id}
                          className="bg-[#141414] border border-[#292929] p-3 rounded font-mono text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between text-zinc-400">
                            <span className="font-bold text-zinc-200">{ann.editor_identity}</span>
                            <span className="text-[10px] text-zinc-600">{ann.edit_timestamp_utc}</span>
                          </div>
                          <p className="text-zinc-300 text-[11px]">{ann.notes}</p>
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 pt-1">
                            <span>Reason: {ann.reason_for_change}</span>
                            <span>Digest: {ann.annotation_sha256.substring(0, 10)}...</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center font-mono text-xs text-zinc-500 border border-[#262626] rounded-lg">
                Select a record on the left to inspect evidence
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: SIMULATION DISCLOSURES */}
      {activeSubTab === 'simulations' && (
        <div className="space-y-4">
          <div className="bg-[#111] border border-[#262626] p-4 rounded-lg">
            <h3 className="font-mono text-xs uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Repository Simulation &amp; Mock Disclosures
            </h3>
            <p className="font-mono text-xs text-zinc-400 mt-1">
              Every simulation, mock, and pacing stub is explicitly catalogued. No simulation is represented as a verified real test.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                id: 'SIM-001',
                file: 'server.ts (lines 1007-1010)',
                purpose: 'Human review approval in maze runner',
                behavior: 'Originally used Math.random() > 0.5 coin flip',
                status: 'REPLACED: Fail-closed human governing permit check implemented'
              },
              {
                id: 'SIM-002',
                file: 'src/services/IntegrityService.ts (lines 30-51)',
                purpose: 'Module fingerprint generation',
                behavior: 'Simulated fingerprint lookups',
                status: 'REPLACED: Real SHA-256 module manifest verification in Microkernel'
              },
              {
                id: 'SIM-003',
                file: 'src/services/IntegrityService.ts (lines 85-87)',
                purpose: 'Adversarial drift simulation for UI',
                behavior: 'Appends random hex to trigger drift',
                status: 'DISCLOSED: Labeled as test mutation injector only'
              },
              {
                id: 'SIM-004',
                file: 'src/services/AlertService.ts (lines 76-105)',
                purpose: 'Alert delivery mechanism',
                behavior: 'Logs [SIMULATED EMAIL ALERT] to console',
                status: 'DISCLOSED: Labeled as local console transport'
              },
              {
                id: 'SIM-005',
                file: 'src/App.tsx (line 587)',
                purpose: 'UI mission control response pacing',
                behavior: 'setTimeout(200ms) visual delay',
                status: 'DISCLOSED: Labeled as visual pacing delay'
              },
              {
                id: 'SIM-006',
                file: 'src/adapters/SMSAdapter.ts (lines 1-80)',
                purpose: 'Sovereign Mesh System communication',
                behavior: 'Contract test double (upstream repo returned HTTP 404)',
                status: 'DISCLOSED: Contract test double, blocked from upstream source'
              }
            ].map((sim) => (
              <div key={sim.id} className="bg-[#0f0f0f] border border-[#222] p-4 rounded-lg font-mono text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[#00ff41] font-bold">{sim.id}</span>
                  <span className="text-zinc-500">{sim.file}</span>
                </div>
                <div className="text-zinc-300">{sim.purpose}</div>
                <div className="text-zinc-500 text-[11px]">Behavior: {sim.behavior}</div>
                <div className="text-cyan-400 text-[11px] bg-black p-2 rounded border border-[#1f1f1f]">
                  Status: {sim.status}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: SAFE DATA CLEARING */}
      {activeSubTab === 'clearing' && (
        <div className="bg-[#0f0f0f] border border-[#262626] rounded-lg p-6 space-y-6">
          <div>
            <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-red-500" />
              Scoped Data Clearing Safeguards
            </h3>
            <p className="font-mono text-xs text-zinc-400 mt-1">
              Select a scoped clearing operation. Git history, source files, Ed25519 keys, and signed execution records are strictly protected from deletion.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                scope: 'CLEAR_APPLICATION_CACHE',
                name: 'Disposable UI & Memory Cache',
                desc: 'Clears transient client-side state without altering records'
              },
              {
                scope: 'CLEAR_TEST_FIXTURES',
                name: 'Test Fixtures & Offline Queue',
                desc: 'Clears queued mock operations and transient test buffers'
              },
              {
                scope: 'CLEAR_TEMP_UPLOADS',
                name: 'Staged Document Uploads',
                desc: 'Clears temporary files in uploads/ directory'
              },
              {
                scope: 'ARCHIVE_COMPLETED_EVIDENCE',
                name: 'Archive Evidence Runs',
                desc: 'Tags completed evidence runs with tombstone markers'
              }
            ].map((op) => (
              <div
                key={op.scope}
                className="bg-black border border-[#262626] p-4 rounded-lg flex flex-col justify-between space-y-3"
              >
                <div>
                  <h4 className="font-mono font-bold text-xs text-white">{op.name}</h4>
                  <p className="font-mono text-[11px] text-zinc-500 mt-1">{op.desc}</p>
                </div>
                <button
                  onClick={() => handlePreviewClear(op.scope)}
                  className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1.5 rounded font-mono text-xs uppercase tracking-wider self-start"
                >
                  Preview Operation
                </button>
              </div>
            ))}
          </div>

          {/* Clearing Preview Modal / Box */}
          {clearingPreview && (
            <div className="bg-[#141414] border border-amber-500/50 p-5 rounded-lg space-y-4 font-mono text-xs">
              <h4 className="font-bold text-amber-400 uppercase tracking-widest flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Clearing Confirmation Preview: [{clearingPreview.scope}]
              </h4>
              <p className="text-zinc-300">{clearingPreview.description}</p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="bg-black p-3 rounded border border-red-500/30">
                  <span className="text-red-400 font-bold block mb-1">ITEMS TO BE CLEARED ({clearingPreview.itemsAffectedCount})</span>
                  <ul className="list-disc pl-4 text-zinc-400 text-[11px] space-y-1">
                    {clearingPreview.itemsPreview.map((item: string, i: number) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="bg-black p-3 rounded border border-[#00ff41]/30">
                  <span className="text-[#00ff41] font-bold block mb-1">PROTECTED ASSETS RETAINED</span>
                  <ul className="list-disc pl-4 text-zinc-400 text-[11px] space-y-1">
                    {clearingPreview.protectedItemsRetained.map((item: string, i: number) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex items-center gap-4 pt-4 border-t border-[#292929]">
                <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearingConfirmed}
                    onChange={(e) => setClearingConfirmed(e.target.checked)}
                    className="accent-[#00ff41]"
                  />
                  <span>I confirm execution of scoped clearing for {clearingPreview.scope}</span>
                </label>

                <button
                  onClick={handleExecuteClear}
                  disabled={!clearingConfirmed}
                  className="bg-red-500/20 text-red-400 border border-red-500/50 hover:bg-red-500/30 px-4 py-2 rounded uppercase font-bold disabled:opacity-40"
                >
                  Execute Clear
                </button>
              </div>
            </div>
          )}

          {clearingResult && (
            <div className="bg-[#00ff41]/10 border border-[#00ff41]/40 p-4 rounded text-xs font-mono text-[#00ff41]">
              [CLEARING_SUCCESS]: {clearingResult.auditMessage}
            </div>
          )}
        </div>
      )}

      {/* ANNOTATION MODAL */}
      {isAnnotating && selectedRecord && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#111] border border-[#333] max-w-lg w-full p-6 rounded-lg font-mono text-xs space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-[#00ff41]" />
              Add Human Annotation to Evidence Record
            </h3>
            <p className="text-zinc-500">
              Parent Record: <span className="text-zinc-300">{selectedRecord.original_record.record_id}</span>. Original execution evidence will remain immutable.
            </p>

            <form onSubmit={handleAddAnnotation} className="space-y-4">
              <div>
                <label className="block text-zinc-400 mb-1">Reviewer Identity</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Keletso Ronald Mosidila"
                  value={annotationEditor}
                  onChange={(e) => setAnnotationEditor(e.target.value)}
                  className="w-full bg-black border border-zinc-700 rounded p-2 text-zinc-200 focus:border-[#00ff41]"
                />
              </div>

              <div>
                <label className="block text-zinc-400 mb-1">Reason for Annotation</label>
                <input
                  type="text"
                  required
                  value={annotationReason}
                  onChange={(e) => setAnnotationReason(e.target.value)}
                  className="w-full bg-black border border-zinc-700 rounded p-2 text-zinc-200 focus:border-[#00ff41]"
                />
              </div>

              <div>
                <label className="block text-zinc-400 mb-1">Notes &amp; Findings</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Add technical or governance notes..."
                  value={annotationNote}
                  onChange={(e) => setAnnotationNote(e.target.value)}
                  className="w-full bg-black border border-zinc-700 rounded p-2 text-zinc-200 focus:border-[#00ff41]"
                />
              </div>

              <div>
                <label className="block text-zinc-400 mb-1">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={annotationTags}
                  onChange={(e) => setAnnotationTags(e.target.value)}
                  className="w-full bg-black border border-zinc-700 rounded p-2 text-zinc-200 focus:border-[#00ff41]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAnnotating(false)}
                  className="px-3 py-1.5 bg-zinc-800 text-zinc-400 rounded hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#00ff41]/20 text-[#00ff41] border border-[#00ff41]/40 rounded hover:bg-[#00ff41]/30 font-bold"
                >
                  Save Annotation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
