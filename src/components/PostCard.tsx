import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Check,
  Edit3,
  EyeOff,
  Heart,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase';
import {
  addPostComment,
  deletePost,
  deletePostComment,
  togglePostLike,
  updatePostContent,
} from '../services/poloService';
import type { Post, PostComment, UserProfile } from '../types';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: Post;
  currentUserProfile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  onRequireAuth: () => void;
  onMessageUser?: (uid: string) => void;
}

function formatArabicDate(timestamp: Post['createdAt']): string {
  if (!timestamp) return 'الآن';
  const date = timestamp.toDate();
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  return new Intl.DateTimeFormat('ar-EG', {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function PostCard({
  post,
  currentUserProfile,
  authReady,
  isAdmin,
  onRequireAuth,
  onMessageUser,
}: PostCardProps) {
  const [liked, setLiked] = useState(false);
  const [likePending, setLikePending] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentPending, setCommentPending] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const [editPending, setEditPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isAuthor = currentUserProfile?.uid === post.authorId;
  const canModify = isAuthor || isAdmin;

  useEffect(() => {
    if (!authReady || !currentUserProfile) {
      setLiked(false);
      return;
    }

    const likePath = `posts/${post.id}/likes/${currentUserProfile.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'posts', post.id, 'likes', currentUserProfile.uid),
      (snap) => {
        setLiked(snap.exists());
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, likePath);
      },
    );

    return () => unsubscribe();
  }, [authReady, currentUserProfile, post.id]);

  useEffect(() => {
    if (!showComments) return;

    const commentsPath = `posts/${post.id}/comments`;
    const q = query(
      collection(db, 'posts', post.id, 'comments'),
      where('postVisibility', '==', post.visibility),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PostComment, 'id'>),
        }));
        items.sort((a, b) => {
          const aMs = a.createdAt?.toMillis() ?? 0;
          const bMs = b.createdAt?.toMillis() ?? 0;
          return aMs - bMs;
        });
        setComments(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, commentsPath);
      },
    );

    return () => unsubscribe();
  }, [showComments, post.id, post.visibility]);

  const handleLikeClick = async () => {
    if (!currentUserProfile) {
      onRequireAuth();
      return;
    }
    if (currentUserProfile.isBanned) {
      setActionError('حسابك مقيد حالياً ولا يمكنك التفاعل.');
      return;
    }
    if (likePending) return;

    setActionError(null);
    setLikePending(true);
    try {
      await togglePostLike(post, currentUserProfile.uid, liked);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحديث الإعجاب.');
    } finally {
      setLikePending(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserProfile) {
      onRequireAuth();
      return;
    }
    if (currentUserProfile.isBanned) {
      setActionError('حسابك مقيد حالياً ولا يمكنك إضافة تعليقات.');
      return;
    }
    if (!commentText.trim() || commentPending) return;

    setActionError(null);
    setCommentPending(true);
    try {
      await addPostComment(post, currentUserProfile, commentText);
      setCommentText('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر نشر التعليق.');
    } finally {
      setCommentPending(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editContent.trim() || editPending) return;
    setActionError(null);
    setEditPending(true);
    try {
      await updatePostContent(post.id, editContent, post.imageDataUrl);
      setIsEditing(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تعديل المنشور.');
    } finally {
      setEditPending(false);
    }
  };

  const handleDeletePost = async () => {
    setActionError(null);
    try {
      await deletePost(post.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف المنشور.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setActionError(null);
    try {
      await deletePostComment(post.id, commentId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف التعليق.');
    }
  };

  return (
    <article className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (!isAuthor && onMessageUser) {
                onMessageUser(post.authorId);
              }
            }}
            className={`shrink-0 rounded-full ${
              !isAuthor && onMessageUser
                ? 'cursor-pointer hover:opacity-90 transition-opacity'
                : 'cursor-default'
            }`}
            title={!isAuthor ? `مراسلة ${post.authorName}` : undefined}
          >
            <Avatar src={post.authorPhotoURL} name={post.authorName} size="md" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (!isAuthor && onMessageUser) {
                    onMessageUser(post.authorId);
                  }
                }}
                className={`text-sm font-bold text-stone-900 truncate ${
                  !isAuthor && onMessageUser
                    ? 'hover:text-emerald-700 hover:underline cursor-pointer'
                    : 'cursor-default'
                }`}
              >
                {post.authorName}
              </button>
              <span className="text-xs text-stone-500 font-mono-num" dir="ltr">
                @{post.authorHandle}
              </span>
              <span className="text-stone-300" aria-hidden="true">
                ·
              </span>
              <time className="text-xs text-stone-500 font-mono-num">
                {formatArabicDate(post.createdAt)}
              </time>
              {post.visibility === 'hidden' && (
                <>
                  <span className="text-stone-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>مخفي بواسطة الإدارة</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {canModify && (
          <div className="flex items-center gap-1 shrink-0">
            {isAuthor && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setEditContent(post.content);
                  setIsEditing(true);
                }}
                aria-label="تعديل المنشور"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleDeletePost}
              aria-label="حذف المنشور"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-3">
          <textarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.POST_CONTENT_MAX}
            rows={3}
            className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-emerald-600 resize-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء</span>
            </button>
            <button
              type="button"
              onClick={handleSaveEdit}
              disabled={editPending || !editContent.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>حفظ التعديل</span>
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[15px] leading-relaxed text-stone-800 whitespace-pre-wrap break-words">
          {post.content}
        </p>
      )}

      {post.imageDataUrl && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
          <img
            src={post.imageDataUrl}
            alt={`صورة مرفقة في منشور ${post.authorName}`}
            referrerPolicy="no-referrer"
            className="w-full max-h-[420px] object-cover"
          />
        </div>
      )}

      {actionError && (
        <p className="text-xs text-red-600 font-medium">{actionError}</p>
      )}

      <div className="pt-2 border-t border-stone-100 flex items-center gap-4">
        <button
          type="button"
          onClick={handleLikeClick}
          disabled={likePending}
          className={`min-h-[44px] px-3 rounded-xl inline-flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            liked
              ? 'text-rose-600 bg-rose-50'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
          <span className="font-mono-num">{post.likesCount}</span>
          <span>إعجاب</span>
        </button>

        <button
          type="button"
          onClick={() => setShowComments((prev) => !prev)}
          className={`min-h-[44px] px-3 rounded-xl inline-flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
            showComments
              ? 'text-emerald-700 bg-emerald-50'
              : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
          }`}
        >
          <MessageCircle className="w-4 h-4" />
          <span className="font-mono-num">{post.commentsCount}</span>
          <span>تعليق</span>
        </button>
      </div>

      {showComments && (
        <div className="pt-3 border-t border-stone-100 space-y-3">
          {comments.length === 0 ? (
            <p className="text-xs text-stone-500 py-2">
              لا توجد تعليقات بعد. كن أول من يشارك رأيه.
            </p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((comment) => {
                const canDeleteComment =
                  currentUserProfile?.uid === comment.authorId || isAdmin;
                return (
                  <div
                    key={comment.id}
                    className="flex items-start gap-2.5 py-2 border-b border-stone-100 last:border-b-0"
                  >
                    <Avatar
                      src={comment.authorPhotoURL}
                      name={comment.authorName}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-stone-900 truncate">
                            {comment.authorName}
                          </span>
                          <span className="text-stone-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] text-stone-500 font-mono-num">
                            {formatArabicDate(comment.createdAt)}
                          </span>
                        </div>
                        {canDeleteComment && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(comment.id)}
                            aria-label="حذف التعليق"
                            className="p-1 text-stone-400 hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-stone-700 mt-0.5 break-words">
                        {comment.content}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {currentUserProfile ? (
            <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.COMMENT_CONTENT_MAX}
                placeholder="اكتب تعليقاً..."
                className="flex-1 min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={commentPending || !commentText.trim()}
                aria-label="إرسال التعليق"
                className="min-h-[44px] px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>إرسال</span>
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              سجّل الدخول بحساب Google لإضافة تعليق
            </button>
          )}
        </div>
      )}
    </article>
  );
}
