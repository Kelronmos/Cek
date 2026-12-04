# SWI Core Implementation Record

**Date:** 2026-10-15  
**Branch:** `feat/independent-rebuild`  
**Starting Commit:** `207f67c00a928e144af5448cbc234f7b15408d0d`  
**Runtime:** Node.js v22.23.3 / TypeScript 5.8.2 / Vite 6.4.1  

---

## 1. Architectural Components Implemented

1. **Independent Core Microkernel (`src/kernel/Microkernel.ts`):**
   - Structural lifecycle: `REGISTERED` -> `LOADED` -> `VERIFIED` -> `ADMITTED` (with `SUSPENDED` and `HALTED` fault states).
   - Module fingerprint verification against known registry fingerprints.
   - Non-escalation guarantee: `CAPABILITY ≠ PERMISSION`.

2. **Execution Integrity Engine (`src/kernel/ExecutionIntegrity.ts`):**
   - Enforces the 5-layer execution boundary: `DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION`.
   - Rejects synthetic authority flags (`bypass_gate`, `is_admin`, `authority`, `trusted`) fail-closed.
   - Nonce-based replay protection: Prevents duplicate execution of consumed permits.
   - Temporal expiration: Enforces `PASS(t0) ≠ AUTHORIZATION(t1)`.

3. **Explicit Subsystem Adapters (`src/adapters/`):**
   - `CEKAdapter.ts`: Contextual Evaluation Key observational boundary. Evaluates 4D vectors and drift; strictly forbidden from issuing execution permits (`OBSERVATION ≠ AUTHORITY`).
   - `SMSAdapter.ts`: Sovereign Mesh System contract test double. Explicitly documents the upstream HTTP 404 blocker; strictly forbidden from granting authority (`CAPABILITY ≠ PERMISSION`).
   - `SWIAdapter.ts`: Master coordination adapter linking microkernel, execution integrity gate, and document review pipeline.

4. **Cryptographic Integrity & Digital Signatures (`src/services/CryptoSignature.ts`):**
   - RFC-8785 deterministic canonical serialization.
   - SHA-256 byte-accurate artifact hashing.
   - Ed25519 asymmetric digital signatures and public key verification.

5. **Test Execution Pipeline (`src/services/TestRunner.ts`):**
   - Real test execution capturing exit code, stdout/stderr, timestamps, duration, and input/source manifests.
   - 8 catalogued tests covering microkernel, integrity, temporal expiration, replay, CEK observation, and crypto signatures.

6. **Immutable Evidence & Versioned Annotations (`src/services/RecordStore.ts`):**
   - Original execution records are immutable and sealed by SHA-256 digest and Ed25519 signature.
   - Human annotations are stored as versioned child entries with distinct edit IDs and digests.

7. **Export / Import & Safe Data Clearing (`src/services/ExportImport.ts`, `src/services/DataClearing.ts`):**
   - JSON complete evidence package export with re-import verification.
   - Formula-safe CSV export (neutralizes spreadsheet formula injection).
   - XSS-safe HTML standalone verification report.
   - Scoped data clearing with preview and confirmation guards protecting source code, Git history, and signed records.

8. **Cross-Platform Launch Scripts:**
   - Linux/macOS: `start.sh`, `scripts/start.sh`, `scripts/install.sh`, `scripts/build.sh`, `scripts/test.sh`.
   - Windows: `start.bat`, `scripts/start.bat`, `scripts/install.bat`, `scripts/build.bat`, `scripts/test.bat`.
