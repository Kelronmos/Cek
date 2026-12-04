# Repository Inventory

**Date:** 2026-10-15  
**Scope:** Actual repositories, remotes, branches, HEAD SHAs, and source availability.

---

## 1. Primary Target Repositories Inspected

| Repository | Remote Target | Status | Tip Verified | Source Availability |
|---|---|---|---|---|
| **SWI-V1** | `https://github.com/Kelronmos/SWI-V1-Module-1-10` | 200 OK | `96f62d18a3fae936eac3e9dd319a2d25a1873801` | Full source available (Modules 00–11, admission boundary, authority contracts, test suites) |
| **SWI-V2** | `https://github.com/Kelronmos/SWI-V2-Modules-11-22` | 200 OK | `de374da7e25dcaefc7676ac60f1fef31b219a112` | Full source available (Modules 11–22, execution integrity payload, governing permit contracts, sparse merkle trees) |
| **CEK** | `https://github.com/Kelronmos/Cek` | 404 Not Found | N/A | Blocked: Repository returns 404 on GitHub. Contextual Evaluation Key logic exists locally as TypeScript service and observational adapter. |
| **SMS** | `https://github.com/Kelronmos/SMS` | 404 Not Found | N/A | Blocked: Repository returns 404 on GitHub. Implemented explicit contract test double (`src/adapters/SMSAdapter.ts`). Not represented as original source. |

---

## 2. Local Workspace Git Status

- **Working Directory:** `/app/applet`
- **Initial HEAD:** `207f67c00a928e144af5448cbc234f7b15408d0d`
- **Implementation Branch:** `feat/independent-rebuild`
- **Working Tree State:** Pristine isolated branch; uncommitted changes staged and tested. Original history preserved.

---

## 3. Discovered Data Stores

| Store | Path | Category | Preservation Policy |
|---|---|---|---|
| SQLite Performance DB | `cek_performance.db` | Application State | Retained; scoped clearing applies to cache only |
| Uploads directory | `uploads/` | Transient Staging | Scoped clearing permitted; source code untouched |
| Vector Store | `vector_store/` | Encrypted Policies | Retained |
| Policy Archive | `policy_archive/` | Historical Policies | Retained |
| Git History | `.git/` | Version Control | Strictly protected from deletion |
| Evidence Artifacts | `artifacts/implementation/` | Verification Records | Immutable; archived only with tombstone markers |
