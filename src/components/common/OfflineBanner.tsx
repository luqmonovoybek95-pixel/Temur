import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw, AlertTriangle } from 'lucide-react';
import { CollegeDataService } from '../../services/storage';

export const OfflineBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [networkMsg, setNetworkMsg] = useState<string>('');
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setNetworkMsg('');
      CollegeDataService.syncFromServer().catch(() => {});
    };

    const handleOffline = () => {
      setIsOffline(true);
      setNetworkMsg('Internet aloqasi uzilgan. O‘zgarishlar serverda saqlanishi uchun internetga ulaning.');
    };

    const handleNetworkStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ online: boolean; message?: string }>).detail;
      if (!detail.online) {
        setIsOffline(true);
        setNetworkMsg(detail.message || 'Server bilan aloqa uzilgan. Internet ulanishini tekshiring.');
      } else if (navigator.onLine) {
        setIsOffline(false);
        setNetworkMsg('');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('syt-network-status', handleNetworkStatus);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('syt-network-status', handleNetworkStatus);
    };
  }, []);

  if (!isOffline) return null;

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await fetch('/api/health', { cache: 'no-store' });
      await CollegeDataService.syncFromServer();
      setIsOffline(false);
      setNetworkMsg('');
    } catch {
      setIsOffline(true);
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className="bg-rose-600 text-white px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shadow-md z-50 safe-top no-print"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span>
          {networkMsg ||
            'Internet aloqasi uzilgan! Yangi kiritilgan baho va davomatlar faqat internet tiklangach bazaga saqlanadi.'}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-rose-100">
          <AlertTriangle className="w-3.5 h-3.5" />
          Avtomatik sinxronlash kutilmoqda
        </span>
        <button
          type="button"
          onClick={handleRetry}
          disabled={isRetrying}
          className="px-3 py-1 rounded-lg bg-white text-rose-700 hover:bg-rose-50 font-black text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-70"
        >
          <RefreshCw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
          <span>{isRetrying ? 'Ulanmoqda...' : 'Qayta urinish'}</span>
        </button>
      </div>
    </div>
  );
};
