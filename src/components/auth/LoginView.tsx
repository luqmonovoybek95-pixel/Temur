import React, { useState, useEffect, useCallback } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  BookOpen,
  Shield,
  GraduationCap,
  Smartphone,
  Download,
  Share,
  AlertTriangle,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import { UserAccount, UserRole } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { apiFetch } from '../../services/api';
import { SytLogo } from '../common/SytLogo';
import { ThemeAndFontControls } from '../common/ThemeAndFontControls';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { updateBrowserFavicon } from '../../utils/favicon';

interface LoginViewProps {
  onSuccess: (user: UserAccount) => void;
  onOpenInstallPage: () => void;
}

const ANDROID_APK_URL =
  'https://github.com/luqmonovoybek95-pixel/Temur/releases/latest/download/texnikum.apk';

export const LoginView: React.FC<LoginViewProps> = ({ onSuccess, onOpenInstallPage }) => {
  const { isIOS } = usePWAInstall();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [collegeName, setCollegeName] = useState('Sirdaryo Yuridik Texnikumi');
  const [logoUrl, setLogoUrl] = useState('/api/logo?v=0');
  const [errorMessage, setErrorMessage] = useState('');
  const [dbError, setDbError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingInit, setIsLoadingInit] = useState(true);

  // First-time bootstrap when ADMIN_PASSWORD env secret is unset
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapConfirm, setBootstrapConfirm] = useState('');

  const loadPublicInit = useCallback(async () => {
    setIsLoadingInit(true);
    setDbError('');
    try {
      const res = await apiFetch<{
        success: boolean;
        collegeName: string;
        logoVersion: number;
        logoUrl: string;
        needsAdminSetup: boolean;
      }>('/api/auth/public-init');
      if (res.collegeName) setCollegeName(res.collegeName);
      if (res.logoUrl) {
        setLogoUrl(res.logoUrl);
        updateBrowserFavicon(res.logoUrl);
      }
      setNeedsAdminSetup(Boolean(res.needsAdminSetup));
    } catch (err) {
      setDbError(
        err instanceof Error
          ? err.message
          : 'Server yoki Cloud Firestore bazasi bilan bog‘lanib bo‘lmadi.'
      );
    } finally {
      setIsLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    loadPublicInit();
  }, [loadPublicInit]);

  const handleBootstrapSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (bootstrapPassword.length < 8) {
      setErrorMessage('Administrator paroli kamida 8 ta belgidan iborat bo‘lishi shart.');
      return;
    }
    if (bootstrapPassword !== bootstrapConfirm) {
      setErrorMessage('Parollar bir-biriga mos kelmadi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiFetch<{ success: boolean; user: UserAccount }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ password: bootstrapPassword }),
      });
      CollegeDataService.setCurrentUser(res.user);
      await CollegeDataService.syncFromServer();
      CollegeDataService.startAutoSync();
      onSuccess(res.user);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Parolni o‘rnatishda xatolik');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setIsLoading(true);

    try {
      const res = await apiFetch<{
        success: boolean;
        user: UserAccount;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          login: login.trim().toLowerCase(),
          password,
          role: selectedRole,
        }),
      });

      CollegeDataService.setCurrentUser(res.user);
      await CollegeDataService.syncFromServer();
      CollegeDataService.startAutoSync();
      onSuccess(res.user);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi. Qayta urinib ko‘ring.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-900 text-slate-100 safe-top safe-bottom">
      {/* Left visual & branding panel */}
      <div className="relative flex-1 bg-gradient-to-br from-blue-950 via-slate-900 to-indigo-950 p-6 sm:p-12 lg:p-16 flex flex-col justify-between overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Controls Row: Dynamic College Logo & Theme/Font Switcher */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <SytLogo
            size="lg"
            textColor="light"
            collegeName={collegeName}
            logoUrl={logoUrl}
            subtitle="Sirdaryo viloyati"
          />
          <ThemeAndFontControls />
        </div>

        {/* Center Presentation Copy */}
        <div className="relative z-10 my-8 lg:my-0 max-w-xl">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight leading-tight">
            {collegeName}
          </h1>
          <p className="mt-4 text-base text-slate-300 leading-relaxed">
            O‘quv jarayonini boshqarish, dars jadvallari, elektron jurnal va davomat tizimi.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {isIOS ? (
              <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-bold">
                <Share className="w-4 h-4 text-amber-400 shrink-0" />
                <span>iPhone: Safari &gt; Ulashish &gt; Bosh ekranga qo‘shish</span>
              </div>
            ) : (
              <a
                href={ANDROID_APK_URL}
                download="texnikum.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Android ilovani yuklab olish</span>
              </a>
            )}

            <button
              type="button"
              onClick={onOpenInstallPage}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition-all cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-amber-400" />
              <span>O‘rnatish yo‘riqnomasi</span>
            </button>
          </div>
        </div>

        {/* Footer info */}
        <div className="relative z-10 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-slate-800/80">
          <span>© 2026 {collegeName}. Barcha huquqlar himoyalangan.</span>
          <span className="text-slate-400">Asia/Tashkent vaqt mintaqasi</span>
        </div>
      </div>

      {/* Right Login form panel */}
      <div className="w-full lg:w-[500px] xl:w-[540px] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-6 sm:p-10 lg:p-12 flex flex-col justify-center border-l border-slate-200 dark:border-slate-800 transition-colors">
        <div className="w-full max-w-md mx-auto">
          <div className="mb-6">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-900 dark:text-blue-300 flex items-center justify-center mb-4 font-bold text-xl border border-blue-100 dark:border-blue-900">
              {needsAdminSetup ? <KeyRound className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              {needsAdminSetup ? 'Boshlang‘ich sozlash' : 'Assalomu alaykum!'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {needsAdminSetup
                ? 'Tizimga birinchi kirish uchun administrator parolini belgilang.'
                : 'O‘z rolingizni tanlab, shaxsiy hisobingizga kiring.'}
            </p>
          </div>

          {dbError && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
              <div className="flex items-center gap-2 font-black text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Baza bilan aloqa xatosi</span>
              </div>
              <p className="leading-relaxed">{dbError}</p>
              <button
                type="button"
                onClick={loadPublicInit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Qayta tekshirish</span>
              </button>
            </div>
          )}

          {needsAdminSetup ? (
            <form onSubmit={handleBootstrapSetup} className="space-y-4">
              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {errorMessage}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                  Administrator logini
                </label>
                <input
                  type="text"
                  disabled
                  value="admin"
                  className="w-full px-4 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                  Yangi administrator paroli (kamida 8 belgi)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={bootstrapPassword}
                  onChange={(e) => setBootstrapPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1.5">
                  Parolni tasdiqlang
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={bootstrapConfirm}
                  onChange={(e) => setBootstrapConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 bg-blue-900 hover:bg-blue-800 text-white text-sm font-bold rounded-xl shadow-lg cursor-pointer disabled:opacity-60"
              >
                {isLoading ? 'Saqlanmoqda...' : 'Parolni o‘rnatish va kirish →'}
              </button>
            </form>
          ) : (
            <>
              {/* Role selector tabs (Admin, Teacher, Student) */}
              <div className="mb-5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Foydalanuvchi roli
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('admin');
                      setErrorMessage('');
                    }}
                    className={`py-2.5 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      selectedRole === 'admin'
                        ? 'bg-blue-900 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <Shield className="w-4 h-4" />
                    <span>Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('teacher');
                      setErrorMessage('');
                    }}
                    className={`py-2.5 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      selectedRole === 'teacher'
                        ? 'bg-blue-900 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>O‘qituvchi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('student');
                      setErrorMessage('');
                    }}
                    className={`py-2.5 px-2 rounded-lg text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      selectedRole === 'student'
                        ? 'bg-blue-900 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                    }`}
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>O‘quvchi</span>
                  </button>
                </div>
              </div>

              {/* Error Message */}
              {errorMessage && (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-semibold leading-relaxed">
                  {errorMessage}
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Login
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      required
                      value={login}
                      onChange={(e) => setLogin(e.target.value)}
                      placeholder={selectedRole === 'admin' ? 'admin' : 'Loginni kiriting...'}
                      autoComplete="username"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Parol
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-11 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                      aria-label={showPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading || isLoadingInit}
                  className="w-full mt-2 py-3 px-4 bg-blue-900 hover:bg-blue-800 active:bg-blue-950 text-white text-sm font-bold rounded-xl shadow-lg shadow-blue-900/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isLoading ? <span>Tekshirilmoqda...</span> : <span>Tizimga kirish →</span>}
                </button>
              </form>
            </>
          )}

          {/* Device-specific Mobile App Download / iPhone Safari Instruction */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center space-y-3">
            {isIOS ? (
              <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-950 dark:text-blue-200 text-xs space-y-1.5 text-left">
                <div className="font-black flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-blue-700 dark:text-blue-300 shrink-0" />
                  <span>iPhone’da ilova sifatida o‘rnatish:</span>
                </div>
                <p className="font-bold text-blue-900 dark:text-blue-100">
                  Safari &gt; Ulashish &gt; Bosh ekranga qo‘shish
                </p>
              </div>
            ) : (
              <a
                href={ANDROID_APK_URL}
                download="texnikum.apk"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-black flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Android ilovani yuklab olish</span>
              </a>
            )}

            <button
              type="button"
              onClick={onOpenInstallPage}
              className="text-xs font-bold text-blue-800 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Batafsil o‘rnatish qo‘llanmasi →
            </button>

            <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-normal">
              Platforma httpOnly sessiya va scrypt shifrlash standarti bilan himoyalangan. Foydalanuvchi hisoblari faqat ma’muriyat tomonidan beriladi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
