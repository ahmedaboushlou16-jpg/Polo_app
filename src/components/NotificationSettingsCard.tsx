import { useState } from 'react';
import { Bell, BellOff, BellRing, Check, X } from 'lucide-react';

interface NotificationSettingsCardProps {
  variant?: 'banner' | 'card';
  isSupported: boolean;
  permission: NotificationPermission;
  enabled: boolean;
  onRequestPermission: () => Promise<NotificationPermission>;
  onToggleEnabled: (next: boolean) => void;
  onTestNotification?: () => void;
}

export function NotificationSettingsCard({
  variant = 'card',
  isSupported,
  permission,
  enabled,
  onRequestPermission,
  onToggleEnabled,
  onTestNotification,
}: NotificationSettingsCardProps) {
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleEnable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onRequestPermission();
    } finally {
      setBusy(false);
    }
  };

  if (variant === 'banner') {
    if (!isSupported || permission !== 'default' || dismissedBanner) {
      return null;
    }

    return (
      <div className="bg-white border border-stone-200 rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900 truncate">
              تفعيل إشعارات الرسائل والمكالمات
            </h3>
            <p className="text-xs text-stone-500 truncate">
              تنبيهك فوراً عند وصول رسالة أو مكالمة بينما التطبيق في الخلفية
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleEnable}
            disabled={busy}
            className="min-h-[44px] px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{busy ? 'جاري التفعيل...' : 'تفعيل'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissedBanner(true)}
            aria-label="إخفاء تنبيه الإشعارات"
            className="min-h-[44px] w-9 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isSupported && permission === 'granted' && enabled
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-stone-100 text-stone-600'
            }`}
          >
            {isSupported && permission === 'granted' && enabled ? (
              <Bell className="w-5 h-5" />
            ) : (
              <BellOff className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900">
              إشعارات المتصفح
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {!isSupported
                ? 'المتصفح الحالي لا يدعم إشعارات الخلفية.'
                : permission === 'denied'
                  ? 'تم حظر الإشعارات من إعدادات المتصفح. اسمح بها من أيقونة القفل بجانب الرابط.'
                  : permission === 'granted'
                    ? enabled
                      ? 'مفعّلة للرسائل الجديدة وطلبات المكالمات في الخلفية.'
                      : 'الإشعارات موقوفة مؤقتاً.'
                    : 'فعّل الإشعارات لاستلام تنبيهات الرسائل والمكالمات في الخلفية.'}
            </p>
          </div>
        </div>
      </div>

      {isSupported && permission === 'default' && (
        <button
          type="button"
          onClick={handleEnable}
          disabled={busy}
          className="w-full min-h-[44px] px-4 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <BellRing className="w-4 h-4" />
          <span>{busy ? 'جاري طلب الإذن...' : 'السماح بالإشعارات'}</span>
        </button>
      )}

      {isSupported && permission === 'granted' && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onToggleEnabled(!enabled)}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              enabled
                ? 'border border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            {enabled ? (
              <>
                <BellOff className="w-4 h-4" />
                <span>إيقاف مؤقت</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>إعادة التفعيل</span>
              </>
            )}
          </button>

          {enabled && onTestNotification && (
            <button
              type="button"
              onClick={onTestNotification}
              className="min-h-[44px] px-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BellRing className="w-4 h-4" />
              <span>تجربة إشعار</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
