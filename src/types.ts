import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'member' | 'admin';
export type PostVisibility = 'public' | 'hidden';
export type ActiveTab = 'feed' | 'members' | 'messages' | 'profile' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  photoURL: string;
  role: UserRole;
  isPublicProfile: boolean;
  isBanned: boolean;
  isOnline?: boolean;
  lastSeenAt?: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorPhotoURL: string;
  content: string;
  imageDataUrl: string;
  visibility: PostVisibility;
  likesCount: number;
  commentsCount: number;
  lastCommentId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PostComment {
  id: string;
  postId: string;
  postVisibility: PostVisibility;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorPhotoURL: string;
  content: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AppSettings {
  announcement: string;
  allowNewPosts: boolean;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface ChatThread {
  id: string;
  participantIds: string[];
  participantA: string;
  participantB: string;
  lastMessage: string;
  lastSenderId: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  recipientId: string;
  participantIds: string[];
  text: string;
  createdAt: Timestamp | null;
}

export type CallType = 'audio' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'rejected';

export interface SdpPayload {
  type: string;
  sdp: string;
}

export interface WebRTCCall {
  id: string;
  callerId: string;
  callerName: string;
  callerPhotoURL: string;
  calleeId: string;
  calleeName: string;
  calleePhotoURL: string;
  participantIds: string[];
  callType: CallType;
  status: CallStatus;
  offer: SdpPayload;
  answer: SdpPayload;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface IceCandidateRecord {
  id: string;
  callId: string;
  senderId: string;
  participantIds: string[];
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
  createdAt: Timestamp | null;
}
