# SWI Cryptographic Design & Verification Architecture

**Document Version:** 1.0.0  
**Date:** 2026-10-15  
**Runtime:** Node.js v22.23.3 / TypeScript 5.8.2  
**Implementation Branch:** `feat/independent-rebuild`  
**Security Status:** ACTIVE · CRYPTOGRAPHICALLY_VERIFIED · INDEPENDENT  

---

## 1. Cryptographic Principles & Boundary Separation

Under SWI Execution Integrity principles:
- **"DATA ≠ EVIDENCE ≠ ADMISSION ≠ AUTHORIZATION ≠ ACTION"**
- **"OBSERVATION ≠ AUTHORITY"**
- **"CAPABILITY ≠ PERMISSION"**
- **"INSTRUCTION ≠ AUTHORIZATION"**
- **"PASS(t0) ≠ AUTHORIZATION(t1)"**
- **"MATCH ≠ PERMIT ≠ EXECUTE"**
- **"UNKNOWN ≠ FALSE"**

### The Critical Cryptographic Distinction
| Layer | What it Establishes | What it Does NOT Establish |
|---|---|---|
| **Test Execution** | A test actually ran and produced a recorded result with exit code and stdout/stderr | That the test covers every failure mode or that SWI is production ready |
| **SHA-256 Digest** | The current bytes match the recorded canonical digest | Who authored the record or whether the test was valid |
| **Digital Signature** | The canonical payload verifies against a particular public key | That the key owner was authorized to grant system execution |
| **Evidence Verification** | The package satisfies byte-level integrity checks | That the evidence is sufficient for authorization |
| **SWI Authorization** | Human governing permit authority conditions are verified | Automatic production readiness or architectural seal |

---

## 2. Deterministic Canonical Serialization

Records must be hashed deterministically across platforms and runtimes.
- **Specification:** RFC-8785 inspired deterministic key ordering.
- **Rule 1:** Object keys are sorted alphabetically at all levels of nesting.
- **Rule 2:** Strict JSON UTF-8 serialization of primitive types (`string`, `number`, `boolean`, `null`).
- **Rule 3:** Exclude self-referential fields:
  - `record_integrity` (contains the digest itself)
  - `signature_metadata` (contains the signature itself)
- **Rule 4:** No whitespace or formatting variations in canonical serialization output.

```typescript
const canonical = cryptoSignature.canonicalize(record, ['record_integrity', 'signature_metadata']);
const digest = cryptoSignature.sha256(canonical);
```

---

## 3. Digital Signatures: Ed25519

- **Algorithm:** Ed25519 (Edwards-curve Digital Signature Algorithm over Curve25519).
- **Public Key Format:** SubjectPublicKeyInfo (SPKI) PEM encoding.
- **Private Key Management:** Stored in memory / local keystore; never exposed in exported evidence packages or client bundles.
- **Verification Rule:** Recompute canonical digest over received payload; verify base64-encoded signature with SPKI public key using Node.js `crypto.verify(null, digestBytes, publicKey, signatureBytes)`.
- **Fail-Closed States:**
  - `NOT_SIGNED`: Evidence has no signature metadata.
  - `UNVERIFIED`: Cryptographic verification was not performed or failed.
  - `TAMPERED`: Digest mismatch or signature invalidation detected.

---

## 4. Immutable Execution Evidence & Versioned Annotations

- Original execution evidence is **strictly immutable**.
- Annotations and corrections by human reviewers are attached as child records:
  - `edit_id`: Unique identifier
  - `parent_record_id`: Link to immutable parent execution record
  - `editor_identity`: Audit trail of editor
  - `edit_timestamp_utc`: ISO 8601 UTC timestamp
  - `annotation_sha256`: Cryptographic digest over annotation content
- Modifying annotations **never** alters the parent record's SHA-256 digest or Ed25519 signature.

---

## 5. Export Safety & Sanitization

1. **CSV Export (Formula Injection Defense):**
   - Spreadsheet software (Excel, LibreOffice Calc) executes formulas starting with `=`, `+`, `-`, `@`, `\t`, or `\r`.
   - All cell strings starting with these characters are sanitized by prefixing with a single quote (`'`), neutralizing executable formula injection.
2. **HTML Export (XSS Defense):**
   - All dynamic strings (`&`, `<`, `>`, `"`, `'`) are strictly HTML-entity escaped.
   - Scripts and images in test stdout/stderr cannot execute in offline browser viewers.
3. **JSON Re-import Verification:**
   - On re-import, all records are re-verified.
   - Records are explicitly tagged `is_local_execution: false` and `status: IMPORTED_EVIDENCE` to prevent spoofing of locally executed tests.
