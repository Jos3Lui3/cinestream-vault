# Security Specification & Payload-First Security TDD

## 1. Data Invariants
1. **Strict Ownership & Verified Identity**: Every document under `/users/{userId}` and its subcollections (`watchProgress`, `customLists`, `watchedSeries`, `customSagas`, `sportsSources`, `profiles`, `watchHistory`, `dramaProgress`, `dramaLists`, `dramaUnavailable`) can only be read or written by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Master Gate Relational Sync**: Every subcollection write/get verifies that the parent `/users/{userId}` document exists and its `uid == request.auth.uid`.
3. **Immutable Ownership & Creation Time**: `uid`/`ownerId`, primary document IDs (`dramaId`, `id`, `imdbId`), and `createdAt` can never change after document creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Zero Shadow Fields & Bounded Volumes**: Every entity validates exact allowed keys (`hasAll` + `hasOnly` on create; action-scoped `affectedKeys().hasOnly()` on update), strict string `.size()` limits, strict array `.size()` limits with element type checks (`watchedEpisodes <= 500`, `dramaLists.items <= 150`), and strict document ID regex (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. **Secure List Queries**: Every `allow list` rule enforces `resource.data.ownerId == request.auth.uid` directly without relying on client filtering and without calling `get()`/`exists()` inside `allow list`.

## 2. The "Dirty Dozen" + Dramas Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/users/alice` with `auth == null`.
2. **Unverified Email Spoofing**: Writing `/users/alice` with `auth.uid == 'alice'` and `auth.token.email_verified == false`.
3. **Cross-User Read (PII/Private Isolation)**: User `bob` attempting `get` on `/users/alice` or `/users/alice/customLists/list1`.
4. **Identity Spoofing on Create**: User `alice` creating `/users/alice/watchProgress/tt0133093` with `ownerId: 'bob'`.
5. **Shadow / Ghost Field Injection**: User `alice` creating `/users/alice` with an undeclared field `isAdmin: true`.
6. **Orphaned Subcollection Write**: User `alice` creating `/users/alice/customSagas/saga1` before parent `/users/alice` exists.
7. **Immutable Field Tampering**: User `alice` updating `/users/alice/customLists/list1` while changing `ownerId` or `createdAt`.
8. **Client Timestamp Forgery**: User `alice` creating `/users/alice/sportsSources/src1` with a backdated client timestamp instead of `request.time`.
9. **ID Poisoning Attack**: User `alice` writing `/users/alice/watchProgress/bad..id$with!spaces` or an ID > 128 chars.
10. **Denial-of-Wallet String Bloat**: User `alice` updating `/users/alice` with a 500-character `displayName` (exceeds maxLength 80).
11. **Unbounded Array / Value Poisoning**: User `alice` creating `/users/alice/customLists/list1` with `itemIds: [12345]` (non-string) or > 250 elements.
12. **Invalid URL Protocol Injection**: User `alice` creating `/users/alice/sportsSources/src1` with `url: "javascript:alert(1)"` (fails `^https?://.+`).
13. **Dramas Progress Out-of-Range Timestamp / Shadow Field**: User `alice` writing `/users/alice/dramaProgress/novela_tt1667477` with `elapsedSeconds: 999999` or undeclared `isAdmin: true`.
14. **Dramas List Non-Map Value Poisoning**: User `alice` creating `/users/alice/dramaLists/favoritas` with `items: ["not-a-map"]` or mutating `isDefault` on update.
15. **Dramas Unavailable Cross-User Read**: User `bob` attempting `list` or `get` on `/users/alice/dramaUnavailable/tt1667477`.
