import { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [showRestored, setShowRestored] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      setShowRestored(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setShowRestored(true);
      const timer = setTimeout(() => setShowRestored(false), 3000);
      return () => clearTimeout(timer);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!isOffline && !showRestored) return null;

  return (
    <div
      className={`fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[#0D0D0D] pointer-events-none select-none border ${
        isOffline
          ? 'text-red-400 border-red-500/40'
          : 'text-[#00E5F0] border-[#00E5F0]/50'
      }`}
      role="status"
      aria-live="polite"
    >
      {isOffline ? (
        <>
          <WifiOff className="h-3.5 w-3.5 animate-pulse text-red-400 shrink-0" />
          <span>Offline mode &mdash; using cached application</span>
        </>
      ) : (
        <>
          <Wifi className="h-3.5 w-3.5 text-[#00E5F0] shrink-0" />
          <span>Connection restored</span>
        </>
      )}
    </div>
  );
}
