import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'polo_browser_notifications';

export interface BrowserNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  tag?: string;
  renotify?: boolean;
  requireInteraction?: boolean;
  data?: Record<string, string>;
  onClick?: () => void;
}

export function useBrowserNotifications() {
  const isSupported =
    typeof window !== 'undefined' && 'Notification' in window;

  const [permission, setPermission] = useState<NotificationPermission>(() => {
    if (!isSupported) return 'denied';
    return window.Notification.permission;
  });

  const [enabled, setEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  });

  useEffect(() => {
    if (!isSupported) return;
    setPermission(window.Notification.permission);
  }, [isSupported]);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (!isSupported) return 'denied' as NotificationPermission;
    const result = await window.Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      setEnabled(true);
    }
    return result;
  }, [isSupported, setEnabled]);

  const sendNotification = useCallback(
    async ({
      title,
      body,
      icon,
      tag,
      renotify = false,
      requireInteraction = false,
      data,
      onClick,
    }: BrowserNotificationPayload) => {
      if (!isSupported) return false;
      const currentPermission = window.Notification.permission;
      if (currentPermission !== permission) {
        setPermission(currentPermission);
      }
      if (currentPermission !== 'granted' || !enabled) {
        return false;
      }

      const iconUrl = icon || '/pwa-192x192.png';

      try {
        const notification = new window.Notification(title, {
          body,
          icon: iconUrl,
          badge: '/pwa-192x192.png',
          tag,
          dir: 'rtl',
          lang: 'ar',
          requireInteraction,
          data,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
          onClick?.();
        };
        return true;
      } catch {
        // Android Chrome requires ServiceWorkerRegistration.showNotification()
        if ('serviceWorker' in navigator) {
          try {
            const reg = await navigator.serviceWorker.ready;
            await reg.showNotification(title, {
              body,
              icon: iconUrl,
              badge: '/pwa-192x192.png',
              tag,
              dir: 'rtl',
              lang: 'ar',
              requireInteraction,
              data,
              ...(renotify ? { renotify: true } : {}),
            } as NotificationOptions);
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }
    },
    [isSupported, permission, enabled],
  );

  return {
    isSupported,
    permission,
    enabled,
    setEnabled,
    requestPermission,
    sendNotification,
  };
}
