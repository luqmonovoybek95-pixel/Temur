import React from 'react';

interface SytLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  textColor?: 'dark' | 'light';
  className?: string;
  collegeName?: string;
  logoUrl?: string;
  subtitle?: string;
}

export const SytLogo: React.FC<SytLogoProps> = ({
  size = 'md',
  showText = true,
  textColor = 'dark',
  className = '',
  collegeName = 'Sirdaryo Yuridik Texnikumi',
  logoUrl = '/api/logo?v=0',
  subtitle = 'Elektron ta’lim tizimi',
}) => {
  const sizeMap = {
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-11 h-11 rounded-xl',
    lg: 'w-16 h-16 rounded-2xl',
    xl: 'w-20 h-20 rounded-2xl',
  };

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div
        className={`${sizeMap[size]} bg-white border border-slate-200/80 p-0.5 overflow-hidden shrink-0 flex items-center justify-center shadow-xs`}
      >
        <img
          src={logoUrl || '/api/logo?v=0'}
          alt={`${collegeName} rasmiy logotipi`}
          className="w-full h-full object-contain scale-110"
          loading="eager"
        />
      </div>
      {showText && (
        <div className="leading-tight">
          <div
            className={`font-black uppercase tracking-wider text-xs sm:text-sm ${
              textColor === 'light' ? 'text-white' : 'text-slate-900 dark:text-white'
            }`}
          >
            {collegeName}
          </div>
          <div
            className={`text-[10px] sm:text-[11px] font-semibold tracking-tight ${
              textColor === 'light' ? 'text-amber-400' : 'text-blue-900 dark:text-amber-400'
            }`}
          >
            {subtitle}
          </div>
        </div>
      )}
    </div>
  );
};
