# SWI Security & Execution Integrity Review

**Date:** 2026-10-15  
**Review Type:** Architectural Boundary & Adversarial Surface Audit  
**Author:** SWI Rebuild Engine  
**Status:** COMPLETE · FAIL-CLOSED ENFORCED  

---

## 1. Trust Boundaries & Layer Invariants

The application enforces the formal SWI execution boundary:
```
DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION
```
- **DATA:** Unverified external input. Scanned recursively for forbidden synthetic authority fields (`verified`, `trusted`, `is_admin`, `bypass_gate`, `authority`). Detection triggers immediate fail-closed rejection (`AuthorityError`).
- **EVIDENCE:** Cryptographically attested observation. Carries SHA-256 payload hash and attestation timestamp. **Crucial:** `OBSERVATION ≠ AUTHORITY`. Evidence cannot authorize execution.
- **ADMISSION:** Placement into the execution pipeline queue. Does not confer authorization.
- **AUTHORIZATION:** Valid, unexpired governing permit signed by human authority with cryptographic nonce.
- **ACTION:** Execution of consequential side-effect. Strictly checked against authorized scope (`MATCH ≠ PERMIT ≠ EXECUTE`).

---

## 2. Replay & Temporal Protections

1. **Nonce Consumption:** Each governing permit carries a unique 128-bit cryptographic nonce. Upon execution, the nonce is stored in a consumed nonces registry. Any attempt to reuse or replay the same permit is halted (`AuthorityHalt`).
2. **Temporal Validity (`PASS(t0) ≠ AUTHORIZATION(t1)`):** Each permit carries an `expiresAt` timestamp. If `currentTime > expiresAt`, the permit is rejected fail-closed, preventing stale permits from authorizing current actions.
3. **Offline Caching Restriction:** When offline, cached permits must also be checked against their expiration time. Stale cached permits cannot execute actions offline.

---

## 3. Subsystem Separation & Blocked Upstreams

- **CEK Observational Separation:** The CEK adapter produces 4D vectors and drift metrics. Under SWI law, CEK cannot issue execution permits. Calling `authorizeAction()` on the CEK adapter throws `AuthorityHalt`.
- **SMS Mesh Boundary:** Upstream repository `https://github.com/Kelronmos/SMS` returned HTTP 404. Implemented as an explicit `CONTRACT_TEST_DOUBLE`. Mesh packets are classified strictly as `DATA` layer and cannot grant authority (`CAPABILITY ≠ PERMISSION`).

---

## 4. Cryptographic Key Management & Verification Separation

1. **Algorithms:** RFC-8785 canonical serialization + SHA-256 hashing + Ed25519 digital signatures.
2. **Key Storage:** Private keys are isolated and never bundled in client distributions or exported evidence packages.
3. **Status Distinction:**
   - A valid hash proves byte integrity, not author identity.
   - A valid signature proves key possession, not human authority.
   - A passing test proves assertions met, not SWI authorization.
   - Admission into pipeline does not constitute an authorization decision.

---

## 5. Data Clearing Safety Analysis

- Scoped clearing operations provide previews and require explicit confirmation.
- The following assets are strictly protected by runtime guards:
  - Git repository history (`.git/`)
  - Source code files (`src/`, `server.ts`, etc.)
  - Ed25519 cryptographic keypairs
  - Signed evidence records
  - System event audit logs
- Any attempt to delete protected assets triggers `DataClearingGuardError`.
