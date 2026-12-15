import React from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenInstallPage?: () => void;
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onOpenInstallPage,
  variant = 'compact',
}) => {
  const { canNativeInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled && variant === 'compact') {
    return null;
  }

  const handleClick = async () => {
    if (canNativeInstall) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
    }
    if (onOpenInstallPage) {
      onOpenInstallPage();
    } else {
      window.history.pushState({}, '', '/install');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>
          {canNativeInstall
            ? 'Ilovani ekranga o‘rnatish'
            : 'Ilovani o‘rnatish (Android / iPhone)'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-200 text-xs font-bold transition-colors cursor-pointer"
      title="Mobil ilovani o‘rnatish"
    >
      <Smartphone className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">Ilovani o‘rnatish</span>
    </button>
  );
};
