# Polo — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may create or mutate a `users/{userId}` document with `uid != request.auth.uid`, nor self-escalate `role` to `'admin'` or clear `isBanned`. Presence updates (`isOnline`, `lastSeenAt`) are strictly limited to the account owner.
2. **PII Isolation**: User email addresses reside exclusively in `/users/{userId}/private/info` and are readable only by the owner or a verified admin (`ahmedaboushlou16@gmail.com` or `/admins/{uid}`).
3. **Authorship & Ownership**: Posts (`/posts/{postId}`) and comments (`/posts/{postId}/comments/{commentId}`) must carry `authorId == request.auth.uid` on create, and `authorId` / `createdAt` are immutable thereafter.
4. **Atomic Counter Synchronization**: `likesCount` on a post can only increment/decrement in lockstep with creating/deleting `/posts/{postId}/likes/{request.auth.uid}`; `commentsCount` can only increment in lockstep with creating a new comment whose ID matches `lastCommentId` via `existsAfter` / `getAfter`.
5. **Private Chat Isolation & Atomicity**: Only the two participants in `participantIds` may read or append to `/chats/{chatId}` or `/chats/{chatId}/messages/{messageId}`. Every message creation must atomically synchronize `lastMessageAt` and `lastSenderId` on the parent chat via `getAfter`.
6. **WebRTC Signaling & Terminal State Locking**: Only `callerId` and `calleeId` may read/write `/calls/{callId}` and its ICE candidate subcollections. Once `status` becomes `'ended'` or `'rejected'`, all further updates are blocked.
7. **Admin Exclusivity**: Only verified admin accounts may modify `/settings/app`, toggle `visibility` / `isBanned` / `role` on other users' resources, or delete another user's post/comment.
8. **Volumetric & Type Safety**: Every string field, ID path variable, SDP payload, and optional image data URL is strictly bounded (`maxLength` / `size()`), and all writes require `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation on Signup**: `POST /users/u1` with `{ role: "admin", ... }` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: `POST /posts/p1` with extra ghost field `{ isFeatured: true, ... }` -> `PERMISSION_DENIED`.
3. **Author Spoofing**: `POST /posts/p1` by `u2` with `{ authorId: "u1", ... }` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoofing**: Request with `email: "ahmedaboushlou16@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
5. **PII Blanket Read**: User `u2` attempts `GET /users/u1/private/info` -> `PERMISSION_DENIED`.
6. **Non-Admin Settings Tampering**: Regular member attempts `PATCH /settings/app` `{ allowNewPosts: false }` -> `PERMISSION_DENIED`.
7. **Orphaned Comment Write**: Creating `/posts/nonexistent/comments/c1` without atomic `lastCommentId` update -> `PERMISSION_DENIED`.
8. **Fake Likes Inflation**: Updating `posts/p1` `{ likesCount: 999 }` without creating `likes/{uid}` -> `PERMISSION_DENIED`.
9. **Unauthorized Third-Party Chat Read**: User `u3` attempts `GET /chats/u1_u2/messages/m1` -> `PERMISSION_DENIED`.
10. **Caller Impersonation / Re-opening Ended Call**: User `u3` creates call with `callerId: "u1"`, or participant updates `calls/c1` after `status == 'ended'` -> `PERMISSION_DENIED`.
11. **Oversized SDP / Post Payload Exhaustion**: `POST /calls/c1` with `offer.sdp` > 50000 chars or `POST /posts/p1` with `content` > 1000 chars -> `PERMISSION_DENIED`.
12. **Banned User Bypass**: User with `isBanned: true` attempts `POST /posts/p2` or `POST /chats/u1_u2/messages/m1` -> `PERMISSION_DENIED`.
