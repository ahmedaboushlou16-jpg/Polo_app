import { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'card' | 'banner' | 'compact';
}

export function PWAInstallButton({
  variant = 'card',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  const guideModal = showGuideModal && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white border border-stone-200 p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="pwa-install-guide-title"
                className="text-base font-bold text-stone-900"
              >
                {isIOS
                  ? 'تثبيت Polo على iPhone / iPad'
                  : 'تثبيت Polo على هاتفك'}
              </h3>
              <p className="text-xs text-stone-500">
                تشغيل سريع بملء الشاشة كتطبيق مستقل
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl text-stone-500 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-3 text-sm text-stone-700 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                افتح التطبيق في متصفح <strong>Safari</strong> واضغط على أيقونة{' '}
                <strong className="inline-flex items-center gap-1 text-emerald-700">
                  مشاركة <Share className="w-3.5 h-3.5" />
                </strong>{' '}
                في شريط المتصفح.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                مرّر للأسفل واختر{' '}
                <strong>إضافة إلى الشاشة الرئيسية</strong> (Add to Home Screen).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                اضغط <strong>إضافة</strong> ليظهر تطبيق Polo مباشرة على هاتفك.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-sm text-stone-700 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                افتح رابط التطبيق في متصفح <strong>Chrome</strong> على هاتفك
                الأندرويد (خارج العرض المضمن إن لزم).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                اضغط على قائمة المتصفح{' '}
                <strong className="inline-flex items-center gap-0.5 text-emerald-700">
                  <MoreVertical className="w-3.5 h-3.5" />
                </strong>{' '}
                في أعلى الزاوية.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                اختر <strong>تثبيت التطبيق</strong> أو{' '}
                <strong>الإضافة إلى الشاشة الرئيسية</strong>.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuideModal(false)}
          className="w-full min-h-[44px] rounded-xl bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 transition-colors cursor-pointer"
        >
          حسناً
        </button>
      </div>
    </div>
  );

  if (variant === 'compact') {
    if (!isInstallable && !isIOS) {
      return null;
    }
    return (
      <>
        <button
          type="button"
          onClick={handleAction}
          className="min-h-[40px] px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isIOS ? 'تثبيت على iPhone' : 'تثبيت التطبيق'}</span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'banner') {
    if (dismissedBanner) {
      return null;
    }
    return (
      <>
        <div className="bg-white border border-stone-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="أيقونة تطبيق Polo"
              className="w-11 h-11 rounded-xl shrink-0 border border-stone-200"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 truncate">
                تثبيت تطبيق Polo على هاتفك
              </h3>
              <p className="text-xs text-stone-500 truncate">
                {isInstallable
                  ? 'أضفه للشاشة الرئيسية لتجربة تطبيق كاملة وسريعة'
                  : isIOS
                    ? 'متاح للتثبيت عبر متصفح Safari على iPhone'
                    : 'احفظه على الشاشة الرئيسية للوصول الفوري'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleAction}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تثبيت</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedBanner(true)}
              aria-label="إخفاء تنبيه التثبيت"
              className="min-h-[44px] w-9 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="أيقونة تطبيق Polo"
            className="w-10 h-10 rounded-xl shrink-0 border border-stone-200"
          />
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-stone-900">
              تطبيق Polo للهاتف
            </h3>
            <p className="text-[11px] text-stone-500">
              تثبيت مباشر بدون متجر
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleAction}
          className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>
            {isInstallable
              ? 'تثبيت التطبيق الآن'
              : isIOS
                ? 'طريقة التثبيت على iPhone'
                : 'تثبيت التطبيق على الهاتف'}
          </span>
        </button>
      </div>
      {guideModal}
    </>
  );
}
