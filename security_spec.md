# Georize Duel Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Unauthenticated or unverified users (`request.auth == null` or `email_verified != true`) cannot read or write any Firestore document.
2. Default-deny catch-all at root blocks access to any path not explicitly matched (`/test/connection` remains denied to unauthenticated callers).
3. A `DuelRoom` document ID (`roomCode`) must strictly match `^[A-Z0-9]{6}$` and equal `data.code`.
4. Room creation must set `hostId == request.auth.uid`, `status == 'lobby'`, `memberUids == [request.auth.uid]`, `playerCount == 1`, `createdAt == request.time`, and `updatedAt == request.time`.
5. Public queries (`allow list`) on `/duel_rooms` are strictly constrained at the rule layer to `resource.data.isPublic == true && resource.data.status == 'lobby'`. Private or in-progress rooms cannot be listed.
6. Updates to `/duel_rooms/{roomCode}` are partitioned into explicit action branches using `affectedKeys().hasOnly(...)`; shadow/ghost keys are rejected.
7. Non-host players can only modify their own entry inside `players` (checked via `players.diff(existing().players).affectedKeys().hasOnly([request.auth.uid])`), never other players' scores, names, or ready flags, and never room settings.
8. Once `status == 'finished'`, the room document is permanently locked (terminal state); no further updates are permitted.
9. Rematch invites in `/duel_rooms/{roomCode}/rematches/{rematchId}` require parent room `status == 'finished'`, caller membership in `parent.memberUids`, `createdBy == request.auth.uid`, and `existsAfter(/databases/$(database)/documents/duel_rooms/$(incoming().nextCode))` (atomically batched with the new room).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Create**: Creating `/duel_rooms/ABC123` with `request.auth == null`.
2. **Unverified Email Write**: Creating `/duel_rooms/ABC123` when `request.auth.token.email_verified == false`.
3. **Host Spoofing on Create**: Creating `/duel_rooms/ABC123` with `hostId: "victim_uid"` while `auth.uid == "attacker_uid"`.
4. **Shadow/Ghost Field Injection**: Creating or updating `/duel_rooms/ABC123` with an extra unlisted key `{ isAdmin: true }`.
5. **Poisoned Room ID (DoW / Oversized Key)**: Creating `/duel_rooms/${"A".repeat(1500)}` bypassing `isValidRoomCode`.
6. **Public Listing Scrape of Private Room**: Running `collection('duel_rooms')` query without `where('isPublic', '==', true), where('status', '==', 'lobby')`.
7. **Other Player Score Tampering**: Player B in lobby/playing attempts `update` altering `players[playerA_uid].score`.
8. **Non-Host Settings Hijack**: Player B (not `hostId`) sends `update` changing `mode`, `totalRounds`, or `isPublic`.
9. **Terminal State Mutation**: Modifying any field on a `duel_rooms` doc whose `existing().status == 'finished'`.
10. **Client Timestamp Forgery**: Creating or updating a room with `createdAt` or `updatedAt` set to a manual past/future timestamp instead of `request.time`.
11. **Oversized String Exhaustion**: Setting `hostName` or `roundWinnerName` to a 500-character string (exceeding 28-char bound) or `rounds.size() > 15`.
12. **Orphaned Rematch Redirect**: Creating `/duel_rooms/ABC123/rematches/next` pointing to a nonexistent `nextCode`, or while not a member of the finished parent room, or while parent `status != 'finished'`.

## 3. UserProfile (`/user_profiles/{uid}`) Invariants
13. Only verified owners (`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == uid`) may `get`, `create`, `update`, or `delete` `/user_profiles/{uid}`.
14. Collection listing (`allow list`) on `/user_profiles` is strictly denied to prevent PII enumeration.
15. `uid` field must remain immutable and equal `request.auth.uid`; `createdAt` is immutable (`request.time` on create); `updatedAt == request.time` on create/update; ghost keys rejected via `hasAll`/`hasOnly`.

