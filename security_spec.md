# SAGB Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Only verified Admins (`auradesignm@gmail.com` with `email_verified == true` or UID present in `/admins/{uid}`) can award/deduct points (`points_ledger`), grant/revoke roles (`admins`, `departments/{deptId}/members`), or write `audit_logs`.
2. `points_ledger` and `audit_logs` are strictly **immutable** (`update: false`, `delete: false`).
3. Department heads (`headIds`) are capped at a maximum of **2 heads per department**.
4. PII (`email`) is isolated in `/users/{uid}/private/info` and readable strictly by `isOwner(uid)` or `isAdmin()`.
5. Non-Admin members can only submit ideas with initial `status == 'new'`, `authorId == request.auth.uid`, and `feedback == ''` when they belong to `/departments/ideas/members/{uid}`.
6. Only Admins or Ideas Department Heads can update an idea's `status` or `feedback`.
7. Members can never self-promote `role`, inflate `points`, or inject shadow fields on any document.
8. All timestamps (`createdAt`, `updatedAt`, `grantedAt`) must match `request.time`.

## 2. Dirty Dozen Malicious Payloads
1. **Self-Admin Registration**: Non-admin creating `/admins/{attackerUid}`.
2. **Self-Point Inflation**: Member updating `/members/{uid}` with `{ points: 9999 }`.
3. **Unauthorized Role Promotion**: Member updating `/members/{uid}` with `{ role: 'admin' }`.
4. **Shadow Field Injection**: Creating an idea with extra key `{ isApprovedBySystem: true }`.
5. **Email Spoofing**: Unverified token claiming `email: 'auradesignm@gmail.com'` with `email_verified: false`.
6. **PII Scraping**: Member B reading `/users/{memberA}/private/info`.
7. **Ledger Forgery**: Non-admin creating a document in `/points_ledger/{id}`.
8. **Ledger Tampering**: Admin or member modifying/deleting an existing `/points_ledger/{id}`.
9. **Audit Log Deletion**: Attempting `delete` on `/audit_logs/{id}`.
10. **Idea Status Hijack**: Regular member submitting an idea with `{ status: 'approved' }`.
11. **Head Cap Overflow**: Writing a department document with `headIds: ['u1', 'u2', 'u3']` (3 heads).
12. **Resource Poisoning / Timestamp Spoof**: Submitting a 2000-character ID or client-forged `createdAt`.
