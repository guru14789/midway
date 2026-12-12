# Midway Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Ownership (Favorites)**: Every document in `/favorites/{favoriteId}` MUST have `ownerId == request.auth.uid`, valid path ID (`^[a-zA-Z0-9_\-]+$`, <= 128 chars), verified email (`request.auth.token.email_verified == true`), and server timestamp `createdAt == request.time`. Only the owner can `get`, `list`, `create`, or `delete` their favorites.
2. **Shareable Link Isolation (Meetups)**: Documents in `/meetups/{meetupId}` contain NO PII (no emails, phones, or user accounts — only display labels and coordinates). Any visitor with the unguessable `meetupId` can `get` a single plan; `list` is strictly locked to `resource.data.ownerId == request.auth.uid`. Only verified owners can `create`, `update` (explicit allowlisted fields + `updatedAt == request.time`), or `delete`.
3. **Zero Shadow Fields & Bounded Arrays**: Every `create` checks `keys().hasAll(...)` and `keys().hasOnly(...)`. Every string has explicit `.size()` bounds; `participants` array is bounded to `size() >= 2 && size() <= 6` and validates `participants[0]` map structure.
4. **Immutability**: `ownerId` and `createdAt` can never be mutated on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Favorite Create**: `auth: null` -> create `/favorites/fav_1`.
2. **Unverified Email Create**: `auth: { uid: 'u1', token: { email_verified: false } }` -> create `/favorites/fav_1`.
3. **Identity Spoofing**: `auth: { uid: 'u1', email_verified: true }` -> create `/favorites/fav_1` with `ownerId: 'u2'`.
4. **Shadow Field Injection**: Create `/favorites/fav_1` with extra field `isAdmin: true`.
5. **Path ID Poisoning**: Create `/favorites/bad$id..with..spaces` or 200-char ID.
6. **Client Timestamp Forgery**: Create `/favorites/fav_1` with client-supplied past timestamp (`createdAt != request.time`).
7. **Oversized String DoW Attack**: Create `/favorites/fav_1` with `name` of 5,000 characters.
8. **Cross-User Favorite Read**: User `u2` attempts `get` or `list` on `u1`'s `/favorites/fav_1`.
9. **Meetup Unbounded Array Attack**: Create `/meetups/m1` with 25 participants (exceeds max 6).
10. **Meetup Blanket List Scraping**: User `u2` attempts `list` on `/meetups` without scoping to own `ownerId`.
11. **Meetup Immutable Field Tampering**: Owner `u1` attempts `update` on `/meetups/m1` modifying `ownerId` or `createdAt`.
12. **Meetup Value Poisoning on Update**: Owner `u1` attempts `update` on `/meetups/m1` setting `title: 12345` (wrong type) or `selectedPlaceName` > 160 chars.
