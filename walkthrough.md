# Security Summary

This audit eliminated every high-impact database query drain, runaway listener, duplicate write path, and client-side quota bypass across the **SAGB (ساجب)** portal while preserving RBAC, real-time chat, custom stickers, points ledger integrity, onboarding, and Arabic RTL PDF export.

Key safeguards put in place:
- **Zero-DB typing & presence:** Typing indicators were removed from Firestore completely and moved to an ephemeral client-side `BroadcastChannel` bus with throttling and automatic expiration. Database access to `chat_channels/{channelId}/typing/{uid}` is now hard-blocked (`allow read, write: if false`).
- **Scoped, paginated, tab-aware listeners:** Replaced unbounded collection fetches and duplicate member listeners with strict `limit` caps, cursor pagination ("load older" chat history), route-scoped lazy loading with TTL caching, and automatic pause/resume on hidden browser tabs.
- **Hardened server-side rules & atomic ledger:** Firestore rules now prevent spoofed chat sender roles, stop `readBy` array stuffing (only the signed-in user may append their own UID once), restrict `chat_channels` listing to Admins, lock `writeDepartmentIds` for non-admins, and ensure cross-user notifications only target real existing member documents other than the sender. Point awards now execute in a single atomic transaction (`points_ledger` + `members` `increment()` + `audit_logs` + `notifications`).
- **Abuse & rate-limit protection on sticker uploads:** `server.ts` now enforces per-IP and per-user sliding-window rate limits, rejects missing/invalid bearer tokens *before* parsing the 1 MB JSON body, caches Firebase Auth token checks and Firestore role/channel lookups in bounded TTL maps, and deduplicates identical uploads via SHA-256 content hashes and optional `Idempotency-Key` headers.
- **Important Deployment Note:** This build environment does not have permission to deploy rules directly to Firebase project `coral-osprey-16shk` (`deploy_firebase` returned a caller permission error). Please review the updated rules and deploy both rules and composite indexes manually before broad production rollout:
  ```bash
  firebase deploy --only firestore:rules,firestore:indexes
  ```

---

## Vulnerability & Drain Matrix

| File / Route | Drain Vector / Risk | Severity | Est. Quota Impact | Fix Status |
| :--- | :--- | :--- | :--- | :--- |
| `src/components/ChatView.tsx` | Duplicate global `members` `onSnapshot` listener + `[currentUser]` object deps tearing down all listeners on every profile/point change | **Critical** | 50–150 reads per chat mount & every point update | **Fixed** (reuses `PortalContext` `members`; primitive deps only) |
| `src/components/ChatView.tsx` & `firestore.rules` (`typing/{uid}`) | Persisted Firestore typing indicator writes (`setDoc`/`deleteDoc`) and live listeners causing O(N²) amplification + unconditional 2.5s `setInterval` re-renders | **Critical** | Thousands of writes/reads per active conversation | **Fixed** (moved to `BroadcastChannel` bus; rule locked to `false`; conditional 15s mute tick only) |
| `src/context/PortalContext.tsx` | Monolithic eager fetch on login (~560 docs), double `departments` read for Admins, and full workspace re-fetch inside `approveJoinRequest` | **Critical** | ~500+ extra reads per login and per approval | **Fixed** (lean core fetch + lazy TTL-cached `loadSection` + optimistic sync on approve) |
| `src/components/ChatView.tsx` | Unbounded chat message listener & no cursor pagination | **High** | Scales linearly with full channel history | **Fixed** (`CHAT_INITIAL_WINDOW = 30` + `startAfter` cursor "تحميل الرسائل الأقدم" at `limit(25)`) |
| `src/components/ChatView.tsx` | Read-receipt write storm (up to 8 individual `updateDoc` calls per snapshot re-triggering listeners) | **High** | Up to 8× write & snapshot fan-out per read | **Fixed** (single `writeBatch`, 1.2s debounce, max 5 unread, visible tab only) |
| `src/components/ChatView.tsx` & `StickerPicker.tsx` | Live `custom_stickers` `onSnapshot` re-downloading up to 60 docs per chat mount | **High** | 60 reads on every visit to chat | **Fixed** (one-time `getDocs` `limit(50)` with 30-min TTL cache, invalidated on upload/delete) |
| `firestore.rules` (`messages` create/update) | Client could spoof `authorRole` on create or stuff up to 49 fake UIDs into `readBy` on update | **High** | Integrity bypass & write/storage amplification | **Fixed** (`authorRole` verified against role; `readBy` create <=1 self; update requires `!existing` + exact `+1` self UID) |
| `firestore.rules` (`chat_channels` list, `members` update, `notifications` create) | Members could list restricted channels; `writeDepartmentIds` wasn't explicitly locked; `ON_CHAT_MENTION` / `ON_IDEA_SUBMITTED` could spam arbitrary/non-existent UIDs | **High** | Unauthorized metadata reads & notification fan-out | **Fixed** (`list` admin-only; `writeDepartmentIds` locked; recipient must exist and differ from sender) |
| `server.ts` (`POST /api/stickers/upload`, `GET /api/stickers/file/:filename`) | No rate limits, 1 MB JSON body parsed before checking `Authorization` header, no auth/doc caching, no upload deduplication | **High** | Memory/CPU DoS, Firebase Auth/REST quota drain, duplicate disk writes | **Fixed** (pre-auth gate before `express.json`, sliding-window 429 limiters, bounded TTL caches, SHA-256 + `Idempotency-Key` dedupe, `GET /api/health`) |
| `src/context/PortalContext.tsx` | Admin `join_requests` listener fetching full reviewed history; `ON_USER_ONBOARDED` write-inside-`useEffect` tied to object refs | **Medium** | Growing read costs + repeated dedupe writes across reloads | **Fixed** (`where('status','==','pending'), limit(30)` + `localStorage`-persisted dedupe set + primitive `pendingOnboardKey`) |
| `src/context/PortalContext.tsx` & `PointsLeaderboardView.tsx` | Non-atomic `awardPoints` (3 separate commits) and missing double-click locks across mutations | **Medium** | Partial ledger corruption & duplicate writes on double-click | **Fixed** (`runTransaction` + `inFlightMutationsRef` locks across all mutations + UI `submitting` state) |
| `src/components/IdeasDeptView.tsx` & `IdeasPdfModal.tsx` | Un-debounced search, missing submit lock, and uncapped PDF export dataset | **Medium** | Browser freeze / large export spikes | **Fixed** (`useDebouncedValue(250ms)`, `submitting` lock, `MAX_PDF_EXPORT_ITEMS = 50` cap + Arabic notice) |
| `src/components/AdminRolesView.tsx` & `PendingApprovalView.tsx` | Un-debounced member search, rapid drag/quick-add duplicate calls, spam-clickable refresh button | **Medium** | Redundant Firestore writes & workspace re-fetches | **Fixed** (`useDebouncedValue(250ms)`, `inFlightDropRef` lock, 10s visual cooldown on "تحقق الآن") |
| `src/context/PortalContext.tsx` & `firestore.indexes.json` | Missing composite indexes for filtered `orderBy('createdAt', 'desc')` queries | **Medium** | Query failures (`failed-precondition`) or unindexed scans | **Fixed** (5 composite indexes declared in `firestore.indexes.json`) |

---

## Quota Telemetry & Guardrails

### Route Budgets (`src/lib/quotaTelemetry.ts`)
Dev builds expose `window.__SAGB_QUOTA__` (no visible telemetry clutter in the UI) with `.snapshot()`, `.violations()`, `.reset()`, and `.budgets`:

| Route | Max Reads | Max Writes | Max Active Listeners |
| :--- | :---: | :---: | :---: |
| `dashboard` | 120 | 10 | 3 |
| `chat` | 120 | 40 | 4 |
| `admin-requests` | 100 | 25 | 3 |
| `admin-roles` | 120 | 30 | 3 |
| `admin-points` | 100 | 20 | 3 |
| `profile` | 60 | 10 | 2 |
| `dept-management` | 80 | 15 | 2 |
| `dept-planning` | 100 | 20 | 2 |
| `dept-ideas` | 100 | 20 | 2 |

### Pre-Deploy PR Regression Checklist
- [ ] Every `getDocs` / `onSnapshot` collection query includes an explicit `limit(...)` and matching composite index in `firestore.indexes.json`.
- [ ] No `onSnapshot` listener uses whole objects (`currentUser`, `members`, `departments`) in its `useEffect` dependency array — use primitive IDs/flags only.
- [ ] Every real-time listener is paused when `!usePageVisible()` and returns its unsubscribe + `registerListener()` cleanup function.
- [ ] Static/semi-static catalogs (stickers, announcements) use `queryCache.ts` with explicit TTL and invalidation on mutation.
- [ ] No ephemeral state (typing indicators, hover states, online pings) is written to Firestore.
- [ ] Mutations check no-op equality, guard concurrent clicks (`inFlightMutationsRef` / `submitting`), and commit multi-document invariants via `writeBatch` or `runTransaction`.
- [ ] `window.__SAGB_QUOTA__.violations()` returns `[]` after navigating through every view in dev.
- [ ] New server routes authenticate and rate-limit *before* parsing large request bodies.
- [ ] `firestore.rules` changes are reviewed, tested against the emulator, and deployed alongside `firestore.indexes.json`.

---

## PoC Verification

### 1. Pre-Auth Gate & Rate Limiter on Sticker Uploads (Live Server Test)
Executed against the restarted Express server on port `3000`:
- `GET /api/health` → `HTTP 200` (`{"status":"ok","uptimeSec":6}`) — zero DB reads.
- `POST /api/stickers/upload` (no `Authorization` header) → `HTTP 401` (`{"error":"يلزم تسجيل الدخول لرفع الملصقات."}`) — rejected in `preAuthUploadGate` **before** `express.json({ limit: '1mb' })` executes.
- `GET /api/stickers/file/invalid` → `HTTP 400` (`{"error":"Invalid sticker filename."}`) — blocks path traversal / invalid IDs.
- Rapid burst of 14 consecutive requests to `POST /api/stickers/upload` → requests 1–11 returned `401`; requests 12–14 returned **`HTTP 429`** with `Retry-After` (total 12 allowed per IP per 60s window including the earlier unauthenticated check).

### 2. Static & Unit Test Verification
- `compile_applet` → **Build succeeded** (`vite build`).
- `lint_applet` → **Linting completed successfully** (`tsc --noEmit`, 0 errors).
- `npx tsx --test src/lib/*.test.ts` → **32/32 passed, 0 failed** (covering RBAC invariants, WhatsApp-style chat send/lock/mute/rate-limit rules, sticker magic-byte & dimension validation, onboarding phone/name validation, and auth error mapping).

### 3. Security Rule & Quota Invariant Traces
- **Chat `authorRole` Spoof:** A non-admin attempting to create a message with `authorRole: 'admin'` is rejected by `firestore.rules` because `!isAdmin() && incoming().authorRole == get(.../members/{uid}).data.role`.
- **`readBy` Array Stuffing:** Creating a message with >1 UID or another user's UID in `readBy` fails (`readBy.size() <= 1 && readBy.hasAll([uid])`). Updating `readBy` when `request.auth.uid` is already present, removing an existing UID, or appending >1 UID fails (`!existing().readBy.hasAny([uid]) && incoming().readBy.size() == existing().readBy.size() + 1 && incoming().readBy.hasAll([uid])`).
- **Typing-Indicator DB Write:** Any client attempting `get`/`list`/`set`/`update`/`delete` on `chat_channels/{channelId}/typing/{uid}` is unconditionally denied (`allow read, write: if false`).
- **Double-Click Point Grant:** Rapidly clicking submit in `PointsLeaderboardView` is blocked in UI (`submitting`), deduplicated in `PortalContext` (`inFlightMutationsRef`), and executed atomically via `runTransaction` so partial ledger/balance drift cannot occur.
- **Note:** Because `deploy_firebase` lacked IAM permission in this environment, the updated `firestore.rules` and `firestore.indexes.json` were verified structurally and statically; run `firebase deploy --only firestore:rules,firestore:indexes` and test against your project/emulator before sharing broadly.
