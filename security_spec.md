# LeadForce CRM Security Specification

## 1. Data Invariants
1. Every document in `workspaces`, `clients`, `signals`, `contacts`, `tasks`, `sequences`, `inquiries`, `landingPages`, `appointments`, `invoices`, and `expenses` belongs strictly to `ownerId == request.auth.uid`.
2. Unauthenticated or unverified users (`request.auth.token.email_verified != true`) have zero read or write access to any collection.
3. All `list` queries enforce `resource.data.ownerId == request.auth.uid` directly in security rules (no client-delegated security).
4. All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
5. Relational records (`signals`, `contacts`, `sequences`, `inquiries`, `landingPages`, `appointments`, `invoices`) must reference an existing `clientId` owned by `request.auth.uid` (verified via `existsAfter` + `getAfter` to support both single writes and atomic `writeBatch` seeding).
6. Timestamps `createdAt` and `updatedAt` must match `request.time` on creation; `createdAt` and `ownerId` are immutable on update, and `updatedAt` must equal `request.time`.
7. Paid invoices (`status == 'Paid'`) and cancelled appointments (`status == 'Cancelled'`) are terminally locked against mutation.
8. Every `create` validates exact required and allowed keys via `hasAll` + `hasOnly` to block shadow fields; every `update` uses action-branched `affectedKeys().hasOnly(...)` allowlists wrapped by `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated list**: `GET /clients` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified email write**: `CREATE /clients/c1` with `auth.token.email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-tenant owner spoofing**: `CREATE /contacts/c1` with `ownerId = "other-uid"` -> `PERMISSION_DENIED`.
4. **Shadow field injection**: `CREATE /signals/s1` with extra `isAdminOverride: true` key -> `PERMISSION_DENIED`.
5. **Client timestamp forgery**: `CREATE /tasks/t1` with `createdAt = "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
6. **ID poisoning**: `CREATE /contacts/<150-char-invalid-id$>` -> `PERMISSION_DENIED`.
7. **Orphaned child record**: `CREATE /contacts/c1` referencing non-existent `clientId = "missing-client"` -> `PERMISSION_DENIED`.
8. **Cross-owner client hijack**: `CREATE /signals/s1` referencing a `clientId` owned by another user -> `PERMISSION_DENIED`.
9. **Immutable owner mutation**: `UPDATE /clients/c1` attempting to change `ownerId` -> `PERMISSION_DENIED`.
10. **Terminal invoice tamper**: `UPDATE /invoices/inv1` when existing `status == 'Paid'` -> `PERMISSION_DENIED`.
11. **Unbounded sequence steps array**: `CREATE /sequences/seq1` with `steps` array of length 15 (> 10) -> `PERMISSION_DENIED`.
12. **Blanket cross-tenant list**: `LIST /invoices` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
