import { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Eye,
  EyeOff,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../firebase';
import {
  adminSaveAppSettings,
  adminSetPostVisibility,
  adminSetUserBan,
  deletePost,
} from '../services/poloService';
import type { AppSettings, Post, UserProfile } from '../types';
import { Avatar } from './Avatar';

interface AdminPanelProps {
  adminUid: string;
  allPosts: Post[];
  members: UserProfile[];
  settings: AppSettings | null;
}

export function AdminPanel({
  adminUid,
  allPosts,
  members,
  settings,
}: AdminPanelProps) {
  const [announcement, setAnnouncement] = useState(settings?.announcement ?? '');
  const [allowNewPosts, setAllowNewPosts] = useState(
    settings?.allowNewPosts ?? true,
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setAnnouncement(settings?.announcement ?? '');
    setAllowNewPosts(settings?.allowNewPosts ?? true);
  }, [settings?.announcement, settings?.allowNewPosts]);

  const publicPostsCount = allPosts.filter((p) => p.visibility === 'public').length;
  const hiddenPostsCount = allPosts.filter((p) => p.visibility === 'hidden').length;
  const bannedCount = members.filter((m) => m.isBanned).length;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await adminSaveAppSettings(adminUid, announcement, allowNewPosts);
      setStatusMessage('تم حفظ إعدادات المنصة وتحديثها لجميع المستخدمين.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleVisibility = async (post: Post) => {
    setErrorMessage(null);
    const next = post.visibility === 'public' ? 'hidden' : 'public';
    try {
      await adminSetPostVisibility(post.id, next);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر تحديث حالة المنشور.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    setErrorMessage(null);
    try {
      await deletePost(postId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر حذف المنشور.');
    }
  };

  const handleToggleBan = async (member: UserProfile) => {
    if (member.uid === adminUid) return;
    setErrorMessage(null);
    try {
      await adminSetUserBan(member.uid, !member.isBanned);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'تعذر تحديث حالة العضو.');
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 border-b border-stone-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-900">
                لوحة إدارة المالك
              </h2>
              <p className="text-xs text-stone-500">
                مرئية ومفعّلة لحساب المالك فقط ومحمية بقواعد Firestore
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-500">المنشورات العامة</p>
            <p className="text-2xl font-bold text-stone-900 font-mono-num mt-1">
              {publicPostsCount}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-500">منشورات مخفية</p>
            <p className="text-2xl font-bold text-amber-700 font-mono-num mt-1">
              {hiddenPostsCount}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-500">إجمالي الأعضاء</p>
            <p className="text-2xl font-bold text-stone-900 font-mono-num mt-1">
              {members.length}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-500">حسابات مقيدة</p>
            <p className="text-2xl font-bold text-red-600 font-mono-num mt-1">
              {bannedCount}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4 pt-2">
          <div>
            <label className="block text-sm font-semibold text-stone-800 mb-1.5">
              إعلان عام في أعلى المنصة (اختياري)
            </label>
            <input
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              maxLength={BLUEPRINT_LIMITS.ANNOUNCEMENT_MAX}
              placeholder="مثال: أهلاً بكم في النسخة الرسمية من منصة Polo..."
              className="w-full min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-stone-200 bg-stone-50 cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-stone-900">
                السماح للأعضاء بنشر منشورات جديدة
              </span>
              <span className="block text-xs text-stone-500">
                عند الإيقاف، يمكن للمشرف فقط النشر مؤقتاً
              </span>
            </div>
            <input
              type="checkbox"
              checked={allowNewPosts}
              onChange={(e) => setAllowNewPosts(e.target.checked)}
              className="w-5 h-5 accent-emerald-600 cursor-pointer"
            />
          </label>

          {statusMessage && (
            <p className="text-xs font-semibold text-emerald-700">{statusMessage}</p>
          )}
          {errorMessage && (
            <p className="text-xs font-semibold text-red-600">{errorMessage}</p>
          )}

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ إعدادات المنصة'}</span>
          </button>
        </form>
      </section>

      <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-stone-900">
          إدارة المنشورات ({allPosts.length})
        </h3>

        {allPosts.length === 0 ? (
          <p className="text-sm text-stone-500 py-4">لا توجد منشورات بعد.</p>
        ) : (
          <div className="divide-y divide-stone-100">
            {allPosts.map((post) => (
              <div
                key={post.id}
                className="py-3.5 flex items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-stone-500">
                    <span className="font-bold text-stone-900">
                      {post.authorName}
                    </span>
                    <span dir="ltr" className="font-mono-num">
                      @{post.authorHandle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        post.visibility === 'hidden'
                          ? 'text-amber-700 font-semibold'
                          : 'text-emerald-700 font-semibold'
                      }
                    >
                      {post.visibility === 'hidden' ? 'مخفي' : 'عام'}
                    </span>
                  </div>
                  <p className="text-sm text-stone-700 line-clamp-2 break-words">
                    {post.content}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleVisibility(post)}
                    className="min-h-[40px] px-3 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {post.visibility === 'public' ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>إخفاء</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>إظهار</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePost(post.id)}
                    aria-label="حذف المنشور"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-stone-900">
          إدارة الأعضاء ({members.length})
        </h3>

        {members.length === 0 ? (
          <p className="text-sm text-stone-500 py-4">لا يوجد أعضاء مسجلون بعد.</p>
        ) : (
          <div className="divide-y divide-stone-100">
            {members.map((member) => {
              const isSelf = member.uid === adminUid;
              return (
                <div
                  key={member.uid}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={member.photoURL}
                      name={member.displayName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-stone-900 truncate">
                        {member.displayName}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-stone-500">
                        <span dir="ltr" className="font-mono-num">
                          @{member.handle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{member.role === 'admin' ? 'مشرف' : 'عضو'}</span>
                        {member.isBanned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-red-600 font-semibold">محظور</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => handleToggleBan(member)}
                      className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        member.isBanned
                          ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          : 'border-red-200 text-red-600 hover:bg-red-50'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{member.isBanned ? 'فك الحظر' : 'تقييد الحساب'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
