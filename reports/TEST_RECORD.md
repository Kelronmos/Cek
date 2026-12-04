# SWI Test Execution Record

**Date:** 2026-10-15  
**Test Framework:** Native `node:test` via `tsx` (Node.js v22.23.3)  
**Total Automated Suites:** 4  
**Total Automated Tests:** 29  
**Overall Outcome:** 29 PASSED, 0 FAILED, 0 ERRORED, 0 SKIPPED  

---

## 1. Automated Test Suites & Outcomes

### Suite 1: Pipeline, Cryptography, Annotations, Export & Clearing (`tests/test-pipeline.test.ts`)
- `Pipeline: Deterministic canonicalization and SHA-256 integrity` &rarr; **PASS** (1.90ms)
- `Pipeline: Ed25519 digital signature signing and verification` &rarr; **PASS** (2.67ms)
- `Pipeline: Real test execution, stdout capture, and signed record creation` &rarr; **PASS** (3.17ms)
- `Pipeline: Error capturing on test exception without pretending PASS` &rarr; **PASS** (5.25ms)
- `Pipeline: Immutable original evidence and versioned parent-child annotations` &rarr; **PASS** (2.09ms)
- `Pipeline: Scoped data clearing protects source code, git history, and signed records` &rarr; **PASS** (0.80ms)
- `Pipeline: Export CSV protects against formula injection and HTML escapes XSS` &rarr; **PASS** (0.91ms)
- `Pipeline: Export JSON and Re-import verifies digest and signature` &rarr; **PASS** (1.89ms)

### Suite 2: Execution Integrity Boundary (`tests/execution-integrity.test.ts`)
- `ExecutionIntegrity: Strict layer progression DATA -> EVIDENCE -> ADMISSION -> AUTHORIZATION -> ACTION` &rarr; **PASS** (2.00ms)
- `ExecutionIntegrity: Permit denied without human authority signers` &rarr; **PASS** (0.57ms)
- `ExecutionIntegrity: Replay detection prevents executing the same permit twice` &rarr; **PASS** (0.39ms)
- `ExecutionIntegrity: PASS(t0) ≠ AUTHORIZATION(t1) - Expired permits fail-closed` &rarr; **PASS** (0.61ms)
- `ExecutionIntegrity: MATCH ≠ PERMIT ≠ EXECUTE - Action out of scope is rejected` &rarr; **PASS** (0.53ms)

### Suite 3: Microkernel & Adapter Invariants (`tests/microkernel.test.ts`, `tests/adapters.test.ts`)
- `Microkernel: module lifecycle and state transitions` &rarr; **PASS** (1.70ms)
- `Microkernel: registered or admitted module DOES NOT imply execution authority` &rarr; **PASS** (0.26ms)
- `CEK Adapter: Purely observational, cannot grant authority` &rarr; **PASS** (3.21ms)
- `SMS Adapter: Contract / test double explicitly documents 404 blocker and cannot grant authority` &rarr; **PASS** (0.46ms)
- `SWI Master Adapter: Integrates microkernel, integrity gate, and document gate passage` &rarr; **PASS** (2.30ms)

### Suite 4: Offline & Adversarial Invariants (`tests/offline.test.ts`, `tests/adversarial.test.ts`)
- `Offline: initial startup and basic local persistence` &rarr; **PASS** (2.88ms)
- `Offline: cache version changes clear incompatible state` &rarr; **PASS** (0.20ms)
- `Offline: persistent queue and duplicate operation rejection` &rarr; **PASS** (0.62ms)
- `Offline: reconnection and synchronization processing` &rarr; **PASS** (0.36ms)
- `Offline Execution Rule: Cached expired authorization cannot be executed offline` &rarr; **PASS** (0.35ms)
- `Adversarial: Direct synthetic authority field injection in payload is rejected` &rarr; **PASS** (1.98ms)
- `Adversarial: Deeply nested synthetic authority field is detected and blocked` &rarr; **PASS** (0.27ms)
- `Adversarial: Direct layer bypass attacks are rejected` &rarr; **PASS** (0.39ms)
- `Adversarial: Replay attack on consumed nonce is halted` &rarr; **PASS** (1.23ms)
- `Adversarial: OBSERVATION ≠ AUTHORITY - CEK scores cannot authorize actions` &rarr; **PASS** (0.21ms)
- `Adversarial: SMS transport cannot grant authority` &rarr; **PASS** (0.25ms)

---

## 2. Real Execution Pipeline Catalogue (Executed & Signed)

All 8 catalogued tests executed through `TestRunnerService.executeAll()`:
- `SWI-TEST-001` (REAL_TEST): Microkernel Lifecycle & Fingerprint Guard &rarr; **PASS** (Exit 0)
- `SWI-TEST-002` (ADVERSARIAL_TEST): Synthetic Authority Escalation Refusal &rarr; **PASS** (Exit 0)
- `SWI-TEST-003` (CONTRACT_TEST): Replay Protection & Nonce Consumption &rarr; **PASS** (Exit 0)
- `SWI-TEST-004` (CONTRACT_TEST): Temporal Invariant: PASS(t0) ≠ AUTHORIZATION(t1) &rarr; **PASS** (Exit 0)
- `SWI-TEST-005` (CONTRACT_TEST): CEK Observational Separation (OBSERVATION ≠ AUTHORITY) &rarr; **PASS** (Exit 0)
- `SWI-TEST-006` (CONTRACT_TEST): Offline Authorization Expiration Boundary &rarr; **PASS** (Exit 0)
- `SWI-TEST-007` (REAL_TEST): Ed25519 Signature Verification & Tamper Detection &rarr; **PASS** (Exit 0)
- `SWI-TEST-008` (MOCKED_TEST): SMS Sovereign Mesh Contract Double Verification &rarr; **PASS** (Exit 0)
