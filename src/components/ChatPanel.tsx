import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  MessageSquare,
  Phone,
  Search,
  Send,
  Video,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase';
import {
  getDeterministicChatId,
  isMemberOnline,
  sendChatMessage,
} from '../services/poloService';
import type { CallType, ChatMessage, ChatThread, UserProfile } from '../types';
import { Avatar } from './Avatar';

interface ChatPanelProps {
  currentUser: UserProfile | null;
  members: UserProfile[];
  chats: ChatThread[];
  selectedPeerId: string | null;
  onSelectPeer: (uid: string | null) => void;
  onStartCall: (peer: UserProfile, callType: CallType) => void;
  onRequireAuth: () => void;
}

function formatMessageTime(ts: ChatMessage['createdAt']): string {
  if (!ts) return 'الآن';
  return new Intl.DateTimeFormat('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

function formatLastSeen(member: UserProfile | undefined): string {
  if (!member) return 'غير متصل';
  if (isMemberOnline(member)) return 'متصل الآن';
  if (!member.lastSeenAt) return 'غير متصل';
  return `آخر ظهور ${new Intl.DateTimeFormat('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(member.lastSeenAt.toDate())}`;
}

export function ChatPanel({
  currentUser,
  members,
  chats,
  selectedPeerId,
  onSelectPeer,
  onStartCall,
  onRequireAuth,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const memberMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    members.forEach((m) => map.set(m.uid, m));
    return map;
  }, [members]);

  const otherMembers = useMemo(() => {
    if (!currentUser) return [];
    const q = searchTerm.trim().toLowerCase();
    return members
      .filter((m) => m.uid !== currentUser.uid)
      .filter((m) => {
        if (!q) return true;
        return (
          m.displayName.toLowerCase().includes(q) ||
          m.handle.toLowerCase().includes(q)
        );
      });
  }, [members, currentUser, searchTerm]);

  const activePeer = selectedPeerId ? memberMap.get(selectedPeerId) ?? null : null;

  const activeChatId = useMemo(() => {
    if (!currentUser || !selectedPeerId) return null;
    return getDeterministicChatId(currentUser.uid, selectedPeerId);
  }, [currentUser, selectedPeerId]);

  const activeChatExists = useMemo(() => {
    if (!activeChatId) return false;
    return chats.some((c) => c.id === activeChatId);
  }, [chats, activeChatId]);

  const chatByPeer = useMemo(() => {
    const map = new Map<string, ChatThread>();
    if (!currentUser) return map;
    chats.forEach((chat) => {
      const peerId = chat.participantIds.find((id) => id !== currentUser.uid);
      if (peerId) {
        map.set(peerId, chat);
      }
    });
    return map;
  }, [chats, currentUser]);

  const sortedContacts = useMemo(() => {
    return [...otherMembers].sort((a, b) => {
      const chatA = chatByPeer.get(a.uid);
      const chatB = chatByPeer.get(b.uid);
      const timeA = chatA?.lastMessageAt?.toMillis() ?? 0;
      const timeB = chatB?.lastMessageAt?.toMillis() ?? 0;
      if (timeB !== timeA) return timeB - timeA;
      const onlineA = isMemberOnline(a) ? 1 : 0;
      const onlineB = isMemberOnline(b) ? 1 : 0;
      return onlineB - onlineA;
    });
  }, [otherMembers, chatByPeer]);

  useEffect(() => {
    if (!currentUser || !activeChatId) {
      setMessages([]);
      return;
    }

    const path = `chats/${activeChatId}/messages`;
    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      where('participantIds', 'array-contains', currentUser.uid),
      limit(100),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        items.sort((a, b) => {
          const aMs = a.createdAt?.toMillis() ?? Date.now();
          const bMs = b.createdAt?.toMillis() ?? Date.now();
          return aMs - bMs;
        });
        setMessages(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );

    return () => unsubscribe();
  }, [currentUser, activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeChatId]);

  if (!currentUser) {
    return (
      <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-stone-900">الرسائل والمكالمات</h2>
        <p className="text-sm text-stone-600 max-w-sm mx-auto">
          سجّل الدخول بحساب Google لبدء المحادثات الفورية وإجراء مكالمات الصوت والفيديو مع أعضاء Polo.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
        >
          تسجيل الدخول عبر Google
        </button>
      </div>
    );
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeerId || !draftText.trim() || sending) return;
    if (currentUser.isBanned) {
      setSendError('حسابك مقيد حالياً ولا يمكنك إرسال رسائل.');
      return;
    }
    setSendError(null);
    setSending(true);
    try {
      await sendChatMessage(
        currentUser.uid,
        selectedPeerId,
        draftText,
        activeChatExists,
      );
      setDraftText('');
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'تعذر إرسال الرسالة.',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px] max-h-[75vh]">
      {/* Contacts & Conversations List */}
      <div
        className={`md:col-span-5 border-b md:border-b-0 md:border-l border-stone-200 flex flex-col min-h-0 ${
          selectedPeerId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-stone-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">الرسائل</h2>
            <span className="text-xs text-stone-500 font-mono-num">
              {sortedContacts.length} عضو
            </span>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث عن عضو للمراسلة..."
              className="w-full min-h-[40px] pr-9 pl-3 rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
          {sortedContacts.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-500">
              لا يوجد أعضاء آخرون متاحون للمراسلة حالياً.
            </div>
          ) : (
            sortedContacts.map((member) => {
              const chat = chatByPeer.get(member.uid);
              const online = isMemberOnline(member);
              const isSelected = selectedPeerId === member.uid;
              return (
                <button
                  key={member.uid}
                  type="button"
                  onClick={() => onSelectPeer(member.uid)}
                  className={`w-full text-right p-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-emerald-50/70' : 'hover:bg-stone-50'
                  }`}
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
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-stone-900 truncate">
                        {member.displayName}
                      </span>
                      {chat?.lastMessageAt && (
                        <span className="text-[11px] text-stone-400 font-mono-num shrink-0">
                          {formatMessageTime(chat.lastMessageAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 truncate mt-0.5">
                      {chat?.lastMessage
                        ? chat.lastMessage
                        : online
                          ? 'متصل الآن · ابدأ المحادثة'
                          : `@${member.handle}`}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Active Chat Thread */}
      <div
        className={`md:col-span-7 flex flex-col min-h-0 bg-stone-50/50 ${
          selectedPeerId ? 'flex' : 'hidden md:flex'
        }`}
      >
        {activePeer ? (
          <>
            {/* Chat Header with Voice & Video Call Actions */}
            <div className="bg-white border-b border-stone-200 px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectPeer(null)}
                  aria-label="العودة لقائمة المحادثات"
                  className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 cursor-pointer"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
                <div className="relative shrink-0">
                  <Avatar
                    src={activePeer.photoURL}
                    name={activePeer.displayName}
                    size="md"
                  />
                  <span
                    className={`absolute bottom-0 left-0 w-3 h-3 rounded-full border-2 border-white ${
                      isMemberOnline(activePeer)
                        ? 'bg-emerald-500'
                        : 'bg-stone-300'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-stone-900 truncate">
                    {activePeer.displayName}
                  </h3>
                  <p
                    className={`text-xs truncate ${
                      isMemberOnline(activePeer)
                        ? 'text-emerald-700 font-medium'
                        : 'text-stone-500'
                    }`}
                  >
                    {formatLastSeen(activePeer)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer, 'audio')}
                  aria-label="مكالمة صوتية"
                  title="مكالمة صوتية"
                  className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-stone-200 bg-white text-stone-700 hover:text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span className="hidden sm:inline text-xs font-semibold">
                    صوت
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer, 'video')}
                  aria-label="مكالمة فيديو"
                  title="مكالمة فيديو"
                  className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span className="hidden sm:inline text-xs font-semibold">
                    فيديو
                  </span>
                </button>
              </div>
            </div>

            {/* Messages Stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                  <p className="text-sm font-semibold text-stone-700">
                    ابدأ محادثة مع {activePeer.displayName}
                  </p>
                  <p className="text-xs text-stone-500 max-w-xs">
                    تصل الرسائل النصية في الوقت الفعلي، ويمكنك بدء مكالمة صوتية أو فيديو مباشرة من الأعلى.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === currentUser.uid;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isMine ? 'items-start' : 'items-end'
                      }`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words ${
                          isMine
                            ? 'bg-emerald-600 text-white rounded-br-sm'
                            : 'bg-white border border-stone-200 text-stone-900 rounded-bl-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                        <span
                          className={`block text-[10px] font-mono-num mt-1 ${
                            isMine ? 'text-emerald-100' : 'text-stone-400'
                          }`}
                        >
                          {formatMessageTime(msg.createdAt)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            <form
              onSubmit={handleSend}
              className="bg-white border-t border-stone-200 p-3 space-y-2"
            >
              {sendError && (
                <p className="text-xs text-red-600 font-medium">{sendError}</p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.CHAT_MESSAGE_MAX}
                  placeholder={`أرسل رسالة إلى ${activePeer.displayName}...`}
                  className="flex-1 min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>إرسال</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-white border border-stone-200 text-stone-500 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-stone-900">
              اختر محادثة أو عضواً
            </h3>
            <p className="text-xs text-stone-500 max-w-xs">
              اضغط على أي مستخدم من القائمة لفتح المحادثة الفورية أو بدء مكالمة صوتية أو فيديو.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
