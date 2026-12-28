# StadeTV Pro — Firestore Security Specification

## Phase 0: Core Invariants
1. **Default Deny**: All unspecified paths (including `/test/connection`) are explicitly denied for read and write.
2. **Strict Ownership Isolation**: Every document under `/users/{userId}` and `/users/{userId}/sources/{sourceId}` is strictly private to the verified authenticated owner (`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`).
3. **Zero Credential Persistence**: Xtream passwords are NEVER permitted in Firestore documents (`keys().hasOnly(...)` explicitly excludes any `password` or secret field).
4. **Hashed Parental PIN Only**: `parentalPinHash` stores a SHA-256 hex digest (0 or 64 hex chars), never raw digits.
5. **Immutability & Server Timestamps**: `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
6. **Bounded Resource Sizes**: Lists and maps have explicit upper bounds (`favoriteFolders <= 20`, `recentChannelIds <= 15`, `alerts <= 30`, `replayResume <= 100`, `lockedCategories <= 10`, `lockedChannelIds <= 50`).

## Threat Matrix ("Dirty Dozen" Attack Checks)
1. Unauthenticated read/write to `/users/{uid}` -> DENIED (`isSignedIn()`).
2. Unverified email token accessing `/users/{uid}` -> DENIED (`email_verified == true`).
3. Cross-user read/write (`uid_A` accessing `/users/uid_B`) -> DENIED (`isOwner(userId)`).
4. Arbitrary extra field injection (e.g., `role: 'admin'` or `password: '...'`) -> DENIED (`keys().hasOnly(...)`).
5. Ownership hijacking (`ownerId` mutated on update) -> DENIED (`incoming().ownerId == existing().ownerId`).
6. Timestamp spoofing (`updatedAt != request.time`) -> DENIED (`incoming().updatedAt == request.time`).
7. Oversized list DoS (`recentChannelIds.size() > 15`) -> DENIED (list size caps).
8. Path traversal / malformed document IDs -> DENIED (`isValidId`).
9. Type confusion (`tvMode: "true"`, `channelCount: "10"`) -> DENIED (explicit type assertions).
10. Invalid enum injection (`themeMode: "neon"`, `type: "admin"`) -> DENIED (`in [...]` checks).
11. Unbounded string payload (`name.size() > 160`, `url.size() > 500`) -> DENIED (string length caps).
12. Listing `/users` collection -> DENIED (no collection-wide read rule; only exact `/users/{userId}` where `uid == userId`).
