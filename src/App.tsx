import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Home,
  ImagePlus,
  Megaphone,
  MessageSquare,
  Search,
  Send,
  Shield,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { Avatar } from './components/Avatar';
import { CallModal, type CallSessionRequest } from './components/CallModal';
import { ChatPanel } from './components/ChatPanel';
import { NotificationSettingsCard } from './components/NotificationSettingsCard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useBrowserNotifications } from './hooks/useBrowserNotifications';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
} from './firebase';
import {
  checkIsAdminUser,
  compressImageToDataUrl,
  createPost,
  ensureUserProfile,
  isMemberOnline,
  updateUserPresence,
} from './services/poloService';
import type {
  ActiveTab,
  AppSettings,
  CallType,
  ChatThread,
  Post,
  UserProfile,
  WebRTCCall,
} from './types';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [feedFilter, setFeedFilter] = useState<'all' | 'mine'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [publicPosts, setPublicPosts] = useState<Post[]>([]);
  const [adminAllPosts, setAdminAllPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const [chats, setChats] = useState<ChatThread[]>([]);
  const [selectedChatPeerId, setSelectedChatPeerId] = useState<string | null>(
    null,
  );
  const [activeCallSession, setActiveCallSession] =
    useState<CallSessionRequest | null>(null);

  const [composerText, setComposerText] = useState('');
  const [composerImage, setComposerImage] = useState('');
  const [composerPending, setComposerPending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    isSupported: notificationsSupported,
    permission: notificationPermission,
    enabled: notificationsEnabled,
    setEnabled: setNotificationsEnabled,
    requestPermission: requestNotificationPermission,
    sendNotification,
  } = useBrowserNotifications();

  const membersRef = useRef<UserProfile[]>([]);
  const sendNotificationRef = useRef(sendNotification);
  const chatsInitializedRef = useRef(false);
  const seenChatTimestampsRef = useRef<Map<string, number>>(new Map());
  const callsInitializedRef = useRef(false);
  const notifiedCallIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    sendNotificationRef.current = sendNotification;
  }, [sendNotification]);

  // Handle notification click deep-links from query params or Service Worker
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const chatUid = params.get('chat');
    if (chatUid) {
      setSelectedChatPeerId(chatUid);
      setActiveTab('messages');
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        payload?: { kind?: string; senderId?: string };
      };
      if (msg?.type === 'POLO_NOTIFICATION_CLICK' && msg.payload) {
        if (msg.payload.kind === 'message' && msg.payload.senderId) {
          setSelectedChatPeerId(msg.payload.senderId);
          setActiveTab('messages');
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setIsAdmin(false);
        setChats([]);
        setActiveCallSession(null);
        setAuthReady(true);
        return;
      }

      try {
        const [ensured, adminStatus] = await Promise.all([
          ensureUserProfile(user),
          checkIsAdminUser(user),
        ]);
        setProfile(ensured);
        setIsAdmin(adminStatus);
      } catch (err) {
        console.error('Failed to initialize user profile:', err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Presence heartbeat & offline marker
  useEffect(() => {
    if (!authReady || !firebaseUser || profile?.isBanned) return;
    const uid = firebaseUser.uid;

    const handleVisibility = () => {
      void updateUserPresence(uid, document.visibilityState === 'visible').catch(
        () => {},
      );
    };

    const handlePageHide = () => {
      void updateUserPresence(uid, false).catch(() => {});
    };

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void updateUserPresence(uid, true).catch(() => {});
      }
    }, 45000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      if (auth.currentUser?.uid === uid) {
        void updateUserPresence(uid, false).catch(() => {});
      }
    };
  }, [authReady, firebaseUser, profile?.isBanned]);

  // Redirect non-admins away from admin tab if auth state changes
  useEffect(() => {
    if (activeTab === 'admin' && !isAdmin) {
      setActiveTab('feed');
    }
  }, [activeTab, isAdmin]);

  // Live listener for current user's profile
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const path = `users/${firebaseUser.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      },
    );
    return () => unsubscribe();
  }, [authReady, firebaseUser]);

  // Live listener for platform settings
  useEffect(() => {
    const path = 'settings/app';
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as AppSettings);
        } else {
          setSettings(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      },
    );
    return () => unsubscribe();
  }, []);

  // Live listener for public feed posts
  useEffect(() => {
    const path = 'posts';
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      limit(100),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Post, 'id'>),
        }));
        items.sort((a, b) => {
          const aMs = a.createdAt?.toMillis() ?? Date.now();
          const bMs = b.createdAt?.toMillis() ?? Date.now();
          return bMs - aMs;
        });
        setPublicPosts(items);
        setPostsLoading(false);
      },
      (error) => {
        setPostsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return () => unsubscribe();
  }, []);

  // Live listener for all posts when verified owner/admin is signed in
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminAllPosts([]);
      return;
    }
    const path = 'posts';
    const q = query(collection(db, 'posts'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Post, 'id'>),
        }));
        items.sort((a, b) => {
          const aMs = a.createdAt?.toMillis() ?? Date.now();
          const bMs = b.createdAt?.toMillis() ?? Date.now();
          return bMs - aMs;
        });
        setAdminAllPosts(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return () => unsubscribe();
  }, [authReady, isAdmin]);

  // Live listener for community directory
  useEffect(() => {
    const path = 'users';
    const q = isAdmin
      ? query(collection(db, 'users'), limit(100))
      : query(
          collection(db, 'users'),
          where('isPublicProfile', '==', true),
          limit(50),
        );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as UserProfile);
        setMembers(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return () => unsubscribe();
  }, [isAdmin]);

  // Live listener for user's chats + background message browser notifications
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setChats([]);
      chatsInitializedRef.current = false;
      seenChatTimestampsRef.current.clear();
      return;
    }
    const path = 'chats';
    const q = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', firebaseUser.uid),
      limit(50),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatThread, 'id'>),
        }));
        items.sort((a, b) => {
          const aMs = a.lastMessageAt?.toMillis() ?? 0;
          const bMs = b.lastMessageAt?.toMillis() ?? 0;
          return bMs - aMs;
        });

        if (!chatsInitializedRef.current) {
          items.forEach((chat) => {
            seenChatTimestampsRef.current.set(
              chat.id,
              chat.lastMessageAt?.toMillis() ?? 0,
            );
          });
          chatsInitializedRef.current = true;
        } else {
          const isBackground =
            document.visibilityState !== 'visible' || !document.hasFocus();

          items.forEach((chat) => {
            const msgMs = chat.lastMessageAt?.toMillis() ?? 0;
            const prevMs = seenChatTimestampsRef.current.get(chat.id);
            const isNewMessage =
              prevMs === undefined
                ? Boolean(chat.lastMessage)
                : msgMs > prevMs;

            if (isNewMessage) {
              seenChatTimestampsRef.current.set(chat.id, msgMs || Date.now());
              if (
                isBackground &&
                chat.lastSenderId &&
                chat.lastSenderId !== firebaseUser.uid &&
                chat.lastMessage
              ) {
                const sender = membersRef.current.find(
                  (m) => m.uid === chat.lastSenderId,
                );
                const senderName = sender?.displayName ?? 'مستخدم Polo';
                void sendNotificationRef.current({
                  title: `رسالة جديدة من ${senderName}`,
                  body: chat.lastMessage,
                  icon: sender?.photoURL || undefined,
                  tag: `polo-msg-${chat.id}`,
                  renotify: true,
                  data: {
                    kind: 'message',
                    senderId: chat.lastSenderId,
                    url: `/?chat=${encodeURIComponent(chat.lastSenderId)}`,
                  },
                  onClick: () => {
                    setSelectedChatPeerId(chat.lastSenderId);
                    setActiveTab('messages');
                  },
                });
              }
            }
          });
        }

        setChats(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return () => unsubscribe();
  }, [authReady, firebaseUser]);

  // Live listener for incoming WebRTC calls + background call browser notifications
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      callsInitializedRef.current = false;
      notifiedCallIdsRef.current.clear();
      return;
    }
    const path = 'calls';
    const q = query(
      collection(db, 'calls'),
      where('participantIds', 'array-contains', firebaseUser.uid),
      limit(20),
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const calls = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WebRTCCall, 'id'>),
        }));
        const incomingRinging = calls
          .filter(
            (c) => c.calleeId === firebaseUser.uid && c.status === 'ringing',
          )
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
          )[0];

        if (!callsInitializedRef.current) {
          calls.forEach((c) => {
            if (c.status === 'ringing') {
              notifiedCallIdsRef.current.add(c.id);
            }
          });
          callsInitializedRef.current = true;
        } else if (
          incomingRinging &&
          !notifiedCallIdsRef.current.has(incomingRinging.id)
        ) {
          notifiedCallIdsRef.current.add(incomingRinging.id);
          const isBackground =
            document.visibilityState !== 'visible' || !document.hasFocus();
          if (isBackground) {
            void sendNotificationRef.current({
              title:
                incomingRinging.callType === 'video'
                  ? `مكالمة فيديو واردة من ${incomingRinging.callerName}`
                  : `مكالمة صوتية واردة من ${incomingRinging.callerName}`,
              body: 'اضغط للعودة إلى Polo والرد على المكالمة الآن',
              icon: incomingRinging.callerPhotoURL || undefined,
              tag: `polo-call-${incomingRinging.id}`,
              renotify: true,
              requireInteraction: true,
              data: {
                kind: 'call',
                callId: incomingRinging.id,
                senderId: incomingRinging.callerId,
                url: '/',
              },
              onClick: () => {
                window.focus();
              },
            });
          }
        }

        if (incomingRinging) {
          setActiveCallSession((prev) => {
            if (prev) return prev;
            return {
              mode: 'incoming',
              callType: incomingRinging.callType,
              peer: {
                uid: incomingRinging.callerId,
                displayName: incomingRinging.callerName,
                photoURL: incomingRinging.callerPhotoURL,
              },
              incomingCall: incomingRinging,
            };
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return () => unsubscribe();
  }, [authReady, firebaseUser]);

  const handleSignIn = async () => {
    if (authBusy) return;
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'تعذر تسجيل الدخول بحساب Google. تأكد من السماح بالنوافذ المنبثقة.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOpenChatWithUser = (targetUid: string) => {
    if (!firebaseUser) {
      void handleSignIn();
      return;
    }
    if (targetUid === firebaseUser.uid) {
      setActiveTab('profile');
      return;
    }
    setSelectedChatPeerId(targetUid);
    setActiveTab('messages');
  };

  const handleStartCall = (peer: UserProfile, callType: CallType) => {
    if (!profile) {
      void handleSignIn();
      return;
    }
    if (profile.isBanned) {
      setAuthError('حسابك مقيد حالياً ولا يمكنك إجراء مكالمات.');
      return;
    }
    setActiveCallSession({
      mode: 'outgoing',
      callType,
      peer: {
        uid: peer.uid,
        displayName: peer.displayName,
        photoURL: peer.photoURL,
      },
    });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComposerError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setComposerImage(compressed);
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'تعذر إرفاق الصورة.',
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      await handleSignIn();
      return;
    }
    if (profile.isBanned) {
      setComposerError('حسابك مقيد حالياً ولا يمكنك النشر.');
      return;
    }
    if (settings && !settings.allowNewPosts && !isAdmin) {
      setComposerError('تم إيقاف النشر الجديد مؤقتاً بواسطة إدارة المنصة.');
      return;
    }
    if (!composerText.trim() || composerPending) return;

    setComposerError(null);
    setComposerPending(true);
    try {
      await createPost(profile, composerText, composerImage);
      setComposerText('');
      setComposerImage('');
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : 'تعذر نشر المنشور.',
      );
    } finally {
      setComposerPending(false);
    }
  };

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicPosts.filter((post) => {
      if (feedFilter === 'mine' && profile && post.authorId !== profile.uid) {
        return false;
      }
      if (!q) return true;
      return (
        post.content.toLowerCase().includes(q) ||
        post.authorName.toLowerCase().includes(q) ||
        post.authorHandle.toLowerCase().includes(q)
      );
    });
  }, [publicPosts, feedFilter, profile, searchQuery]);

  const myPostsCount = useMemo(() => {
    if (!profile) return 0;
    return publicPosts.filter((p) => p.authorId === profile.uid).length;
  }, [publicPosts, profile]);

  const canCreatePosts =
    Boolean(profile) &&
    !profile?.isBanned &&
    (settings?.allowNewPosts !== false || isAdmin);

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900 pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className="text-xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Polo
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'feed'
                  ? 'text-stone-900 border-emerald-600 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              الرئيسية
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'messages'
                  ? 'text-stone-900 border-emerald-600 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              الرسائل
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'members'
                  ? 'text-stone-900 border-emerald-600 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              المجتمع
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'profile'
                  ? 'text-stone-900 border-emerald-600 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              حسابي
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'text-emerald-700 border-emerald-600 font-semibold'
                    : 'border-transparent text-emerald-700 hover:text-emerald-800'
                }`}
              >
                الإدارة
              </button>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('feed');
                  setTimeout(() => composerRef.current?.focus(), 60);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                منشور جديد
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="min-h-[40px] px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {authBusy ? 'جاري الدخول...' : 'تسجيل الدخول'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive Content Grid */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Start Rail: User Card & Platform Overview */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4 sticky top-20">
          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
            {profile ? (
              <>
                <div className="flex items-center gap-3">
                  <Avatar
                    src={profile.photoURL}
                    name={profile.displayName}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-stone-900 truncate">
                      {profile.displayName}
                    </h2>
                    <p
                      className="text-xs text-stone-500 font-mono-num truncate"
                      dir="ltr"
                    >
                      @{profile.handle}
                    </p>
                  </div>
                </div>
                {profile.bio && (
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {profile.bio}
                  </p>
                )}
                <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                  <span>منشوراتك</span>
                  <span className="font-mono-num font-semibold text-stone-900">
                    {myPostsCount}
                  </span>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <h2 className="text-base font-bold text-stone-900">
                  انضم إلى Polo
                </h2>
                <p className="text-xs text-stone-600 leading-relaxed">
                  منصة تواصل حقيقية مزامنة سحابياً عبر Firebase. سجّل بحساب Google لمشاركة منشوراتك وإجراء المحادثات والمكالمات.
                </p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={authBusy}
                  className="w-full min-h-[44px] rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  {authBusy ? 'جاري الدخول...' : 'الدخول بحساب Google'}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-2.5">
            <h3 className="text-xs font-bold text-stone-900">إحصائيات المنصة</h3>
            <div className="flex items-center justify-between text-xs text-stone-600">
              <span>المنشورات العامة</span>
              <span className="font-mono-num font-semibold text-stone-900">
                {publicPosts.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-stone-600">
              <span>الأعضاء الظاهرون</span>
              <span className="font-mono-num font-semibold text-stone-900">
                {members.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-stone-600">
              <span>المتصلون الآن</span>
              <span className="font-mono-num font-semibold text-emerald-700">
                {members.filter((m) => isMemberOnline(m)).length}
              </span>
            </div>
          </div>

          <PWAInstallButton variant="card" />
        </aside>

        {/* Center Main Viewport */}
        <section
          className={`${
            activeTab === 'messages' ? 'lg:col-span-9' : 'lg:col-span-6'
          } space-y-5 min-w-0`}
        >
          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-700 font-medium">
              {authError}
            </div>
          )}

          {settings?.announcement && (
            <div className="bg-white border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-800">
                  إعلان الإدارة
                </p>
                <p className="text-sm text-stone-800 mt-0.5 leading-relaxed">
                  {settings.announcement}
                </p>
              </div>
            </div>
          )}

          {firebaseUser && (
            <NotificationSettingsCard
              variant="banner"
              isSupported={notificationsSupported}
              permission={notificationPermission}
              enabled={notificationsEnabled}
              onRequestPermission={requestNotificationPermission}
              onToggleEnabled={setNotificationsEnabled}
            />
          )}

          {activeTab === 'feed' && (
            <>
              <div className="lg:hidden">
                <PWAInstallButton variant="banner" />
              </div>
              {/* Post Composer */}
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                {firebaseUser && profile ? (
                  canCreatePosts ? (
                    <form onSubmit={handlePublish} className="space-y-3">
                      <div className="flex items-start gap-3">
                        <Avatar
                          src={profile.photoURL}
                          name={profile.displayName}
                          size="md"
                        />
                        <textarea
                          ref={composerRef}
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          maxLength={BLUEPRINT_LIMITS.POST_CONTENT_MAX}
                          rows={3}
                          placeholder={`بم تفكر يا ${profile.displayName}؟`}
                          className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600 resize-none"
                        />
                      </div>

                      {composerImage && (
                        <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                          <img
                            src={composerImage}
                            alt="معاينة الصورة المرفقة"
                            className="w-full max-h-64 object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setComposerImage('')}
                            aria-label="إزالة الصورة"
                            className="absolute top-2 left-2 w-8 h-8 rounded-full bg-stone-900/80 text-white flex items-center justify-center hover:bg-stone-900 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {composerError && (
                        <p className="text-xs font-medium text-red-600">
                          {composerError}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImagePick}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[40px] px-3 rounded-xl border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <ImagePlus className="w-4 h-4 text-emerald-700" />
                            <span>إرفاق صورة</span>
                          </button>
                          <span className="text-[11px] text-stone-400 font-mono-num">
                            {composerText.length}/
                            {BLUEPRINT_LIMITS.POST_CONTENT_MAX}
                          </span>
                        </div>

                        <button
                          type="submit"
                          disabled={composerPending || !composerText.trim()}
                          className="min-h-[40px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {composerPending ? 'جاري النشر...' : 'نشر'}
                          </span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-sm text-amber-700 font-medium">
                      {profile.isBanned
                        ? 'حسابك مقيد حالياً من النشر بواسطة إدارة المنصة.'
                        : 'النشر الجديد متوقف مؤقتاً بواسطة إدارة المنصة.'}
                    </p>
                  )
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h1 className="text-base font-bold text-stone-900">
                        مرحباً بك في Polo
                      </h1>
                      <p className="text-xs text-stone-600 mt-0.5">
                        سجّل الدخول بحساب Google لمشاركة منشوراتك وبدء المحادثات والمكالمات لحظياً.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      disabled={authBusy}
                      className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      تسجيل الدخول عبر Google
                    </button>
                  </div>
                )}
              </div>

              {/* Search & Filter Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-xl w-fit">
                  <button
                    type="button"
                    onClick={() => setFeedFilter('all')}
                    className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      feedFilter === 'all'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    كل المنشورات
                  </button>
                  {profile && (
                    <button
                      type="button"
                      onClick={() => setFeedFilter('mine')}
                      className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        feedFilter === 'mine'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      منشوراتي
                    </button>
                  )}
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث في المنشورات..."
                    className="w-full min-h-[40px] pr-9 pl-3 rounded-xl border border-stone-200 bg-white text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Posts Feed */}
              {postsLoading ? (
                <div className="space-y-4">
                  {[1, 2, 3].map((item) => (
                    <div
                      key={item}
                      className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3 animate-pulse"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-stone-200" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 bg-stone-200 rounded w-1/3" />
                          <div className="h-2.5 bg-stone-100 rounded w-1/4" />
                        </div>
                      </div>
                      <div className="h-14 bg-stone-100 rounded-xl" />
                    </div>
                  ))}
                </div>
              ) : visiblePosts.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
                  <p className="text-base font-bold text-stone-900">
                    لا توجد منشورات مطابقة بعد
                  </p>
                  <p className="text-xs text-stone-500 max-w-sm mx-auto">
                    {searchQuery
                      ? 'جرّب تغيير كلمات البحث أو إزالة الفلتر.'
                      : 'اكتب أول منشور ليظهر فوراً لجميع مستخدمي Polo عبر Firestore.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visiblePosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUserProfile={profile}
                      authReady={authReady}
                      isAdmin={isAdmin}
                      onRequireAuth={handleSignIn}
                      onMessageUser={handleOpenChatWithUser}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'messages' && (
            <ChatPanel
              currentUser={profile}
              members={members}
              chats={chats}
              selectedPeerId={selectedChatPeerId}
              onSelectPeer={setSelectedChatPeerId}
              onStartCall={handleStartCall}
              onRequireAuth={handleSignIn}
            />
          )}

          {activeTab === 'members' && (
            <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
              <div className="border-b border-stone-100 pb-4">
                <h2 className="text-lg font-bold text-stone-900">
                  أعضاء مجتمع Polo
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  اضغط على أي عضو أو على زر مراسلة لبدء محادثة أو مكالمة فورية
                </p>
              </div>

              {members.length === 0 ? (
                <p className="text-sm text-stone-500 py-4">
                  لا يوجد أعضاء ظاهرون حتى الآن.
                </p>
              ) : (
                <div className="divide-y divide-stone-100">
                  {members.map((member) => {
                    const isSelf = firebaseUser?.uid === member.uid;
                    const online = isMemberOnline(member);
                    return (
                      <div
                        key={member.uid}
                        className="py-3.5 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenChatWithUser(member.uid)}
                          className="flex items-start gap-3.5 min-w-0 flex-1 text-right cursor-pointer group"
                        >
                          <div className="relative shrink-0">
                            <Avatar
                              src={member.photoURL}
                              name={member.displayName}
                              size="md"
                            />
                            <span
                              aria-label={online ? 'متصل الآن' : 'غير متصل'}
                              className={`absolute bottom-0 left-0 w-3 h-3 rounded-full border-2 border-white ${
                                online ? 'bg-emerald-500' : 'bg-stone-300'
                              }`}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-stone-900 group-hover:text-emerald-700 truncate">
                                {member.displayName}
                              </h3>
                              <span
                                className="text-xs text-stone-500 font-mono-num"
                                dir="ltr"
                              >
                                @{member.handle}
                              </span>
                              <span className="text-stone-300" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  online ? 'text-emerald-700' : 'text-stone-400'
                                }`}
                              >
                                {online ? 'متصل الآن' : 'غير متصل'}
                              </span>
                              {member.role === 'admin' && (
                                <>
                                  <span
                                    className="text-stone-300"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="text-xs font-semibold text-emerald-700">
                                    المالك
                                  </span>
                                </>
                              )}
                            </div>
                            {member.bio && (
                              <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                                {member.bio}
                              </p>
                            )}
                          </div>
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleOpenChatWithUser(member.uid)}
                            className="min-h-[40px] px-3.5 rounded-xl border border-stone-200 bg-white text-xs font-semibold text-stone-800 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>مراسلة</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              userEmail={firebaseUser?.email ?? null}
              myPostsCount={myPostsCount}
              isAdmin={isAdmin}
              onRequireAuth={handleSignIn}
              notificationConfig={{
                isSupported: notificationsSupported,
                permission: notificationPermission,
                enabled: notificationsEnabled,
                onRequestPermission: requestNotificationPermission,
                onToggleEnabled: setNotificationsEnabled,
                onTestNotification: () => {
                  void sendNotification({
                    title: 'إشعارات Polo تعمل بنجاح',
                    body: 'ستصلك تنبيهات فورية عند وصول رسالة أو مكالمة في الخلفية.',
                    tag: 'polo-test',
                    renotify: true,
                  });
                },
              }}
            />
          )}

          {activeTab === 'admin' && isAdmin && firebaseUser && (
            <AdminPanel
              adminUid={firebaseUser.uid}
              allPosts={adminAllPosts}
              members={members}
              settings={settings}
            />
          )}
        </section>

        {/* End Rail: Active Members Preview (hidden when full-width chat panel is active) */}
        {activeTab !== 'messages' && (
          <aside className="hidden lg:block lg:col-span-3 space-y-4 sticky top-20">
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-stone-900">المجتمع</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('members')}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  عرض الكل
                </button>
              </div>
              {members.length === 0 ? (
                <p className="text-xs text-stone-500">
                  سيظهر الأعضاء هنا بمجرد تسجيلهم.
                </p>
              ) : (
                <div className="space-y-3">
                  {members.slice(0, 6).map((member) => {
                    const isSelf = firebaseUser?.uid === member.uid;
                    const online = isMemberOnline(member);
                    return (
                      <div
                        key={member.uid}
                        className="flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenChatWithUser(member.uid)}
                          className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer group"
                        >
                          <div className="relative shrink-0">
                            <Avatar
                              src={member.photoURL}
                              name={member.displayName}
                              size="sm"
                            />
                            <span
                              className={`absolute bottom-0 left-0 w-2.5 h-2.5 rounded-full border-2 border-white ${
                                online ? 'bg-emerald-500' : 'bg-stone-300'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-stone-900 group-hover:text-emerald-700 truncate">
                              {member.displayName}
                            </p>
                            <p className="text-[11px] text-stone-500 truncate">
                              {online ? 'متصل الآن' : `@${member.handle}`}
                            </p>
                          </div>
                        </button>

                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleOpenChatWithUser(member.uid)}
                            aria-label={`مراسلة ${member.displayName}`}
                            title="مراسلة"
                            className="p-2 rounded-lg text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-stone-200 bg-white mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500">
          <span>تطوير وملكية: أحمد عبدالله أبو شلوع</span>
          <span>Polo Social · مزامن سحابياً عبر Firebase</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar (Admin tab strictly omitted for non-admins) */}
      <nav
        aria-label="التنقل السفلي"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200"
      >
        <div
          className={`grid h-16 items-center ${
            isAdmin ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'feed' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[11px] font-semibold whitespace-nowrap">
              الرئيسية
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'messages' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[11px] font-semibold whitespace-nowrap">
              الرسائل
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'members' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[11px] font-semibold whitespace-nowrap">
              المجتمع
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'profile' ? 'text-emerald-700' : 'text-stone-500'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span className="text-[11px] font-semibold whitespace-nowrap">
              حسابي
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'admin' ? 'text-emerald-700' : 'text-stone-500'
              }`}
            >
              <Shield className="w-5 h-5" />
              <span className="text-[11px] font-semibold whitespace-nowrap">
                الإدارة
              </span>
            </button>
          )}
        </div>
      </nav>

      {/* Active WebRTC Voice / Video Call Modal */}
      {activeCallSession && profile && (
        <CallModal
          session={activeCallSession}
          currentUser={profile}
          onClose={() => setActiveCallSession(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
