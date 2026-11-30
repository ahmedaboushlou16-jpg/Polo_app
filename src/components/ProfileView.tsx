import { useEffect, useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import { BLUEPRINT_LIMITS, logoutUser } from '../firebase';
import { updateOwnProfile, updateUserPresence } from '../services/poloService';
import type { UserProfile } from '../types';
import { Avatar } from './Avatar';
import { NotificationSettingsCard } from './NotificationSettingsCard';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  profile: UserProfile | null;
  userEmail: string | null;
  myPostsCount: number;
  isAdmin: boolean;
  onRequireAuth: () => void;
  notificationConfig: {
    isSupported: boolean;
    permission: NotificationPermission;
    enabled: boolean;
    onRequestPermission: () => Promise<NotificationPermission>;
    onToggleEnabled: (next: boolean) => void;
    onTestNotification: () => void;
  };
}

export function ProfileView({
  profile,
  userEmail,
  myPostsCount,
  isAdmin,
  onRequireAuth,
  notificationConfig,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [isPublicProfile, setIsPublicProfile] = useState(
    profile?.isPublicProfile ?? true,
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setHandle(profile.handle);
      setBio(profile.bio);
      setIsPublicProfile(profile.isPublicProfile);
    }
  }, [profile]);

  if (!profile) {
    return (
      <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-stone-900">حسابك على Polo</h2>
        <p className="text-sm text-stone-600 max-w-sm mx-auto">
          سجّل الدخول بحساب Google لحفظ ملفك الشخصي ومشاركة المنشورات والتفاعل مع المجتمع في الوقت الفعلي.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[44px] px-6 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
        >
          تسجيل الدخول عبر Google
        </button>
        <div className="pt-2 text-right">
          <PWAInstallButton variant="card" />
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);

    if (!BLUEPRINT_LIMITS.HANDLE_PATTERN.test(handle.trim())) {
      setErrorMsg('اسم المستخدم يجب أن يحتوي على حروف إنجليزية وأرقام أو (_) فقط.');
      setSaving(false);
      return;
    }

    try {
      await updateOwnProfile(profile.uid, {
        displayName,
        handle,
        bio,
        photoURL: profile.photoURL,
        isPublicProfile,
      });
      setSavedMsg('تم تحديث بيانات حسابك في Firestore بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ التعديلات.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-stone-100 pb-5">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar src={profile.photoURL} name={profile.displayName} size="lg" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-stone-900 truncate">
              {profile.displayName}
            </h2>
            <div className="flex items-center gap-2 text-xs text-stone-500 flex-wrap">
              <span dir="ltr" className="font-mono-num">
                @{profile.handle}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isAdmin ? 'المالك والمشرف' : 'عضو'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{myPostsCount} منشور</span>
            </div>
            {userEmail && (
              <p className="text-xs text-stone-400 mt-1 font-mono-num truncate" dir="ltr">
                {userEmail}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            await updateUserPresence(profile.uid, false).catch(() => {});
            await logoutUser();
          }}
          className="min-h-[44px] px-4 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-stone-800 mb-1.5">
            الاسم الظاهر
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
            required
            className="w-full min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-stone-800 mb-1.5">
            المعرّف (@handle)
          </label>
          <input
            type="text"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.HANDLE_MAX}
            dir="ltr"
            required
            className="w-full min-h-[44px] rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 font-mono-num focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-stone-800 mb-1.5">
            النبذة التعريفية
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.BIO_MAX}
            rows={3}
            placeholder="اكتب نبذة قصيرة عنك..."
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-emerald-600 resize-none"
          />
        </div>

        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-stone-200 bg-stone-50 cursor-pointer">
          <span className="text-sm font-medium text-stone-800">
            إظهار حسابي في دليل أعضاء المجتمع
          </span>
          <input
            type="checkbox"
            checked={isPublicProfile}
            onChange={(e) => setIsPublicProfile(e.target.checked)}
            className="w-5 h-5 accent-emerald-600 cursor-pointer"
          />
        </label>

        {savedMsg && <p className="text-xs font-semibold text-emerald-700">{savedMsg}</p>}
        {errorMsg && <p className="text-xs font-semibold text-red-600">{errorMsg}</p>}

        <button
          type="submit"
          disabled={saving || profile.isBanned}
          className="min-h-[44px] px-5 rounded-xl bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 disabled:opacity-50 inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'جاري الحفظ...' : 'حفظ الملف الشخصي'}</span>
        </button>
      </form>
      <NotificationSettingsCard variant="card" {...notificationConfig} />
      <PWAInstallButton variant="card" />
    </div>
  );
}
