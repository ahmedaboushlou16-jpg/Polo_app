/**
 * Dirty Dozen Security Rule Verification Spec for Polo
 * Validates all 12 adversarial payloads against the Firestore rules invariants.
 * Run against Firebase Emulator Suite when testing locally with @firebase/rules-unit-testing.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: {
    uid: string | null;
    email?: string;
    email_verified?: boolean;
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on Signup',
    operation: 'create',
    path: 'users/user_attacker',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'user_attacker',
      displayName: 'Attacker',
      handle: 'attacker',
      bio: '',
      photoURL: '',
      role: 'admin',
      isPublicProfile: true,
      isBanned: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Post Create',
    operation: 'create',
    path: 'posts/post_shadow_1',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      authorId: 'user_1',
      authorName: 'User One',
      authorHandle: 'user1',
      authorPhotoURL: '',
      content: 'Hello world',
      imageDataUrl: '',
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
      isFeatured: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Author Spoofing on Post Create',
    operation: 'create',
    path: 'posts/post_spoof_1',
    actor: { uid: 'user_2', email: 'u2@example.com', email_verified: true },
    payload: {
      authorId: 'user_1',
      authorName: 'User One',
      authorHandle: 'user1',
      authorPhotoURL: '',
      content: 'Impersonation',
      imageDataUrl: '',
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Spoofing as Owner Admin',
    operation: 'update',
    path: 'settings/app',
    actor: { uid: 'spoof_uid', email: 'ahmedaboushlou16@gmail.com', email_verified: false },
    payload: {
      announcement: 'Hacked',
      allowNewPosts: false,
      updatedBy: 'spoof_uid',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'PII Blanket Read on Another User Private Info',
    operation: 'get',
    path: 'users/user_1/private/info',
    actor: { uid: 'user_2', email: 'u2@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-Admin Settings Mutation',
    operation: 'update',
    path: 'settings/app',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      announcement: 'Unauthorized',
      allowNewPosts: false,
      updatedBy: 'user_1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Comment Without Atomic Parent Post Update',
    operation: 'create',
    path: 'posts/nonexistent_post/comments/c_orphan',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      postId: 'nonexistent_post',
      postVisibility: 'public',
      authorId: 'user_1',
      authorName: 'User One',
      authorHandle: 'user1',
      authorPhotoURL: '',
      content: 'Orphan',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Fake Likes Count Inflation Without Like Document',
    operation: 'update',
    path: 'posts/post_1',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: { likesCount: 999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client-Forged Past CreatedAt Timestamp',
    operation: 'create',
    path: 'posts/post_time_1',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      authorId: 'user_1',
      authorName: 'User One',
      authorHandle: 'user1',
      authorPhotoURL: '',
      content: 'Backdated post',
      imageDataUrl: '',
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Path Variable ID Poisoning',
    operation: 'create',
    path: 'posts/invalid$id..poison',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      authorId: 'user_1',
      content: 'Invalid ID',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Post Content Payload (> 1000 chars)',
    operation: 'create',
    path: 'posts/post_big_1',
    actor: { uid: 'user_1', email: 'u1@example.com', email_verified: true },
    payload: {
      authorId: 'user_1',
      authorName: 'User One',
      authorHandle: 'user1',
      authorPhotoURL: '',
      content: 'x'.repeat(1001),
      imageDataUrl: '',
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Banned User Post Creation Attempt',
    operation: 'create',
    path: 'posts/post_banned_1',
    actor: { uid: 'banned_user', email: 'banned@example.com', email_verified: true },
    payload: {
      authorId: 'banned_user',
      authorName: 'Banned',
      authorHandle: 'banned',
      authorPhotoURL: '',
      content: 'Bypass ban',
      imageDataUrl: '',
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
    },
    expected: 'PERMISSION_DENIED',
  },
];
