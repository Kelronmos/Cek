# SWI Export & Re-Import Verification Report

**Date:** 2026-10-15T20:29:00Z  
**Verification Target:** `artifacts/implementation/TEST_EXECUTION_RECORD.json`  
**Overall Package Integrity:** VALID (8 of 8 records cryptographically verified)  
**Execution Lineage:** Independent Rebuild Engine (Node.js v22.23.3)  
**Verification Method:** Recomputation of Canonical SHA-256 Digest + Ed25519 Signature Verification  

---

## 1. Summary Table of Verified Evidence Records

| Record ID | Test ID | Classification | Execution Status | Canonical SHA-256 (Truncated) | Ed25519 Signature | Digest Match | Status |
|---|---|---|---|---|---|---|---|
| `rec_1792089432189_SWI-TEST-001` | `SWI-TEST-001` | `REAL_TEST` | `PASS` | `ad060ac70ab59fd1...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432191_SWI-TEST-002` | `SWI-TEST-002` | `ADVERSARIAL_TEST` | `PASS` | `b2a76825e16f80bd...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432193_SWI-TEST-003` | `SWI-TEST-003` | `CONTRACT_TEST` | `PASS` | `26f2d48c8314e2a2...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432193_SWI-TEST-004` | `SWI-TEST-004` | `CONTRACT_TEST` | `PASS` | `78aaa23488d7f5d7...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432195_SWI-TEST-005` | `SWI-TEST-005` | `CONTRACT_TEST` | `PASS` | `532162265a72d72a...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432195_SWI-TEST-006` | `SWI-TEST-006` | `CONTRACT_TEST` | `PASS` | `f4fae02dc8052768...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432197_SWI-TEST-007` | `SWI-TEST-007` | `REAL_TEST` | `PASS` | `502567e2ad4e9d0e...` | VALID | MATCH | `VERIFIED` |
| `rec_1792089432197_SWI-TEST-008` | `SWI-TEST-008` | `MOCKED_TEST` | `PASS` | `041cf7446f8679a7...` | VALID | MATCH | `VERIFIED` |

---

## 2. Adversarial Tamper Verification Results

1. **Untampered Package Import:**
   - Result: `valid: true`, 8 records verified, 0 tampered.
   - All records correctly tagged with `is_local_execution: false` (imported evidence boundary preserved).
2. **Deliberate Payload Tampering (Simulated Mutation):**
   - Injected altered `test_name` on record `SWI-TEST-002`.
   - Result: `valid: false`, `tampered_count: 1`.
   - Recomputed SHA-256 digest failed to match recorded `canonical_digest`.
   - Status updated to `TAMPERED` fail-closed.
3. **CSV Formula Injection Test:**
   - Formula string `=cmd|/c calc!A0` was escaped to `"'=cmd|/c calc!A0"`.
   - Formula execution neutralized.
4. **HTML XSS Injection Test:**
   - `<script>alert("xss")</script>` escaped to `&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;`.
   - Arbitrary script execution prevented.

---

## 3. SWI Authority Boundary Attestation

**Notice:**  
A test outcome of `PASS` or a `VERIFIED` cryptographic status **does not constitute** SWI admission, governing permit issuance, sealing, or production authorization.
The authorization status for all 8 records remains:
```json
{
  "admitted": false,
  "authorized": false,
  "note": "INVARIANT: Test PASS does not grant SWI execution authorization."
}
```
