import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  OWNER_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase';
import type { CallType, Post, SdpPayload, UserProfile, UserRole } from '../types';

export function sanitizeHandle(raw: string, fallbackUid: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_.]/g, '_')
    .slice(0, BLUEPRINT_LIMITS.HANDLE_MAX);
  if (cleaned.length >= BLUEPRINT_LIMITS.HANDLE_MIN && BLUEPRINT_LIMITS.HANDLE_PATTERN.test(cleaned)) {
    return cleaned;
  }
  const uidChunk = fallbackUid.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'member';
  return `user_${uidChunk}`.slice(0, BLUEPRINT_LIMITS.HANDLE_MAX);
}

export function sanitizeDisplayName(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  return trimmed.length >= BLUEPRINT_LIMITS.DISPLAY_NAME_MIN ? trimmed : 'عضو Polo';
}

export function isOwnerAdminUser(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
}

export function isMemberOnline(member: UserProfile | null | undefined): boolean {
  if (!member || !member.isOnline) return false;
  if (!member.lastSeenAt) return true;
  const ageMs = Date.now() - member.lastSeenAt.toMillis();
  return ageMs < 3 * 60 * 1000;
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isOwnerAdminUser(user)) return true;
  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const profilePath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  let existingSnap;
  try {
    existingSnap = await getDoc(doc(db, 'users', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  let privateExists = false;
  try {
    const privSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
    privateExists = privSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  if (existingSnap.exists()) {
    if (!privateExists && user.email) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
          uid: user.uid,
          email: user.email.slice(0, 254),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, privatePath);
      }
    }

    const data = existingSnap.data() as UserProfile;
    if (!data.isBanned) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          isOnline: true,
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, profilePath);
      }
    }

    return { ...data, isOnline: true };
  }

  const emailPrefix = user.email ? user.email.split('@')[0] : '';
  const handle = sanitizeHandle(emailPrefix || user.displayName || '', user.uid);
  const displayName = sanitizeDisplayName(user.displayName || emailPrefix);
  const photoURL = (user.photoURL ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);
  const initialRole: UserRole = isOwnerAdminUser(user) ? 'admin' : 'member';

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid), {
    uid: user.uid,
    displayName,
    handle,
    bio: '',
    photoURL,
    role: initialRole,
    isPublicProfile: true,
    isBanned: false,
    isOnline: true,
    lastSeenAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (user.email) {
    batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
      uid: user.uid,
      email: user.email.slice(0, 254),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, profilePath);
  }

  try {
    const created = await getDoc(doc(db, 'users', user.uid));
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }
}

export async function updateUserPresence(
  uid: string,
  isOnline: boolean,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: {
    displayName: string;
    handle: string;
    bio: string;
    photoURL: string;
    isPublicProfile: boolean;
  },
): Promise<void> {
  const path = `users/${uid}`;
  const cleanName = sanitizeDisplayName(updates.displayName);
  const cleanHandle = sanitizeHandle(updates.handle, uid);
  const cleanBio = updates.bio.trim().slice(0, BLUEPRINT_LIMITS.BIO_MAX);
  const cleanPhoto = updates.photoURL.trim().slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      handle: cleanHandle,
      bio: cleanBio,
      photoURL: cleanPhoto,
      isPublicProfile: updates.isPublicProfile,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createPost(
  author: UserProfile,
  content: string,
  imageDataUrl: string,
): Promise<void> {
  const cleanContent = content.trim().slice(0, BLUEPRINT_LIMITS.POST_CONTENT_MAX);
  if (cleanContent.length < BLUEPRINT_LIMITS.POST_CONTENT_MIN) {
    throw new Error('محتوى المنشور لا يمكن أن يكون فارغاً.');
  }
  if (imageDataUrl.length > BLUEPRINT_LIMITS.POST_IMAGE_MAX) {
    throw new Error('حجم الصورة المرفقة يتجاوز الحد المسموح به.');
  }

  const postsCol = collection(db, 'posts');
  const postRef = doc(postsCol);
  const path = `posts/${postRef.id}`;

  try {
    await setDoc(postRef, {
      authorId: author.uid,
      authorName: sanitizeDisplayName(author.displayName),
      authorHandle: sanitizeHandle(author.handle, author.uid),
      authorPhotoURL: (author.photoURL ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX),
      content: cleanContent,
      imageDataUrl,
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      lastCommentId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePostContent(
  postId: string,
  content: string,
  imageDataUrl: string,
): Promise<void> {
  const cleanContent = content.trim().slice(0, BLUEPRINT_LIMITS.POST_CONTENT_MAX);
  if (cleanContent.length < BLUEPRINT_LIMITS.POST_CONTENT_MIN) {
    throw new Error('محتوى المنشور لا يمكن أن يكون فارغاً.');
  }
  if (imageDataUrl.length > BLUEPRINT_LIMITS.POST_IMAGE_MAX) {
    throw new Error('حجم الصورة المرفقة يتجاوز الحد المسموح به.');
  }
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      content: cleanContent,
      imageDataUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePost(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function togglePostLike(
  post: Post,
  userId: string,
  currentlyLiked: boolean,
): Promise<void> {
  const likePath = `posts/${post.id}/likes/${userId}`;
  const postRef = doc(db, 'posts', post.id);
  const likeRef = doc(db, 'posts', post.id, 'likes', userId);
  const batch = writeBatch(db);

  if (currentlyLiked) {
    batch.delete(likeRef);
    batch.update(postRef, {
      likesCount: increment(-1),
    });
  } else {
    batch.set(likeRef, {
      userId,
      postId: post.id,
      postVisibility: post.visibility,
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, {
      likesCount: increment(1),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, likePath);
  }
}

export async function addPostComment(
  post: Post,
  author: UserProfile,
  content: string,
): Promise<void> {
  const cleanContent = content.trim().slice(0, BLUEPRINT_LIMITS.COMMENT_CONTENT_MAX);
  if (cleanContent.length < BLUEPRINT_LIMITS.COMMENT_CONTENT_MIN) {
    throw new Error('التعليق لا يمكن أن يكون فارغاً.');
  }

  const commentRef = doc(collection(db, 'posts', post.id, 'comments'));
  const postRef = doc(db, 'posts', post.id);
  const commentPath = `posts/${post.id}/comments/${commentRef.id}`;

  const batch = writeBatch(db);
  batch.set(commentRef, {
    postId: post.id,
    postVisibility: post.visibility,
    authorId: author.uid,
    authorName: sanitizeDisplayName(author.displayName),
    authorHandle: sanitizeHandle(author.handle, author.uid),
    authorPhotoURL: (author.photoURL ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX),
    content: cleanContent,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(postRef, {
    commentsCount: increment(1),
    lastCommentId: commentRef.id,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, commentPath);
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const path = `posts/${postId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getDeterministicChatId(uid1: string, uid2: string): string {
  return [uid1, uid2].sort().join('_');
}

export async function sendChatMessage(
  senderUid: string,
  recipientUid: string,
  text: string,
  chatExists: boolean,
): Promise<void> {
  const cleanText = text.trim().slice(0, BLUEPRINT_LIMITS.CHAT_MESSAGE_MAX);
  if (cleanText.length < BLUEPRINT_LIMITS.CHAT_MESSAGE_MIN) {
    throw new Error('لا يمكن إرسال رسالة فارغة.');
  }

  const sortedPair = [senderUid, recipientUid].sort();
  const chatId = sortedPair.join('_');
  const chatRef = doc(db, 'chats', chatId);
  const msgRef = doc(collection(db, 'chats', chatId, 'messages'));
  const path = `chats/${chatId}/messages/${msgRef.id}`;

  const batch = writeBatch(db);
  if (!chatExists) {
    batch.set(chatRef, {
      participantIds: sortedPair,
      participantA: sortedPair[0],
      participantB: sortedPair[1],
      lastMessage: cleanText,
      lastSenderId: senderUid,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(chatRef, {
      lastMessage: cleanText,
      lastSenderId: senderUid,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(msgRef, {
    chatId,
    senderId: senderUid,
    recipientId: recipientUid,
    participantIds: sortedPair,
    text: cleanText,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createCallDocument(params: {
  caller: UserProfile;
  callee: UserProfile;
  callType: CallType;
  offer: SdpPayload;
}): Promise<string> {
  const callRef = doc(collection(db, 'calls'));
  const path = `calls/${callRef.id}`;

  try {
    await setDoc(callRef, {
      callerId: params.caller.uid,
      callerName: sanitizeDisplayName(params.caller.displayName),
      callerPhotoURL: (params.caller.photoURL ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX),
      calleeId: params.callee.uid,
      calleeName: sanitizeDisplayName(params.callee.displayName),
      calleePhotoURL: (params.callee.photoURL ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX),
      participantIds: [params.caller.uid, params.callee.uid],
      callType: params.callType,
      status: 'ringing',
      offer: {
        type: params.offer.type.slice(0, 20),
        sdp: params.offer.sdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
      },
      answer: {
        type: '',
        sdp: '',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return callRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addCallIceCandidate(
  callId: string,
  bucket: 'offerCandidates' | 'answerCandidates',
  senderId: string,
  participantIds: string[],
  candidateInit: RTCIceCandidateInit,
): Promise<void> {
  const candRef = doc(collection(db, 'calls', callId, bucket));
  const path = `calls/${callId}/${bucket}/${candRef.id}`;

  try {
    await setDoc(candRef, {
      callId,
      senderId,
      participantIds,
      candidate: (candidateInit.candidate ?? '').slice(0, BLUEPRINT_LIMITS.ICE_CANDIDATE_MAX),
      sdpMid: (candidateInit.sdpMid ?? '').slice(0, BLUEPRINT_LIMITS.ICE_SDP_MID_MAX),
      sdpMLineIndex:
        typeof candidateInit.sdpMLineIndex === 'number' &&
        candidateInit.sdpMLineIndex >= 0 &&
        candidateInit.sdpMLineIndex <= 100
          ? candidateInit.sdpMLineIndex
          : 0,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function answerCallDocument(
  callId: string,
  answer: SdpPayload,
): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      answer: {
        type: answer.type.slice(0, 20),
        sdp: answer.sdp.slice(0, BLUEPRINT_LIMITS.SDP_MAX),
      },
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectCallDocument(callId: string): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function endCallDocument(callId: string): Promise<void> {
  const path = `calls/${callId}`;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetPostVisibility(
  postId: string,
  visibility: 'public' | 'hidden',
): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await updateDoc(doc(db, 'posts', postId), {
      visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetUserBan(
  targetUid: string,
  isBanned: boolean,
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isBanned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSaveAppSettings(
  adminUid: string,
  announcement: string,
  allowNewPosts: boolean,
): Promise<void> {
  const path = 'settings/app';
  const ref = doc(db, 'settings', 'app');
  const cleanAnnouncement = announcement.trim().slice(0, BLUEPRINT_LIMITS.ANNOUNCEMENT_MAX);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        announcement: cleanAnnouncement,
        allowNewPosts,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        announcement: cleanAnnouncement,
        allowNewPosts,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('يرجى اختيار ملف صورة صالح.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة المختارة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('صيغة الصورة غير مدعومة.'));
      img.onload = () => {
        const maxDim = 760;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة في المتصفح.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > BLUEPRINT_LIMITS.POST_IMAGE_MAX && quality > 0.3) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length > BLUEPRINT_LIMITS.POST_IMAGE_MAX) {
          reject(new Error('الصورة كبيرة جداً حتى بعد الضغط، يرجى اختيار صورة أصغر.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
