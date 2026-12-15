import React, { useState, useEffect } from 'react';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  Compass,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Monitor,
} from 'lucide-react';
import { SytLogo } from '../common/SytLogo';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { apiFetch } from '../../services/api';
import { updateBrowserFavicon } from '../../utils/favicon';

interface InstallPageProps {
  onBackToLogin: () => void;
}

const ANDROID_APK_URL =
  'https://github.com/luqmonovoybek95-pixel/Temur/releases/latest/download/texnikum.apk';

export const InstallPage: React.FC<InstallPageProps> = ({ onBackToLogin }) => {
  const { isIOS, isAndroid, canNativeInstall, isInstalled, promptInstall } = usePWAInstall();
  const [collegeName, setCollegeName] = useState('Sirdaryo Yuridik Texnikumi');
  const [logoUrl, setLogoUrl] = useState('/api/logo?v=0');

  useEffect(() => {
    apiFetch<{ collegeName?: string; logoUrl?: string }>('/api/auth/public-init')
      .then((res) => {
        if (res.collegeName) setCollegeName(res.collegeName);
        if (res.logoUrl) {
          setLogoUrl(res.logoUrl);
          updateBrowserFavicon(res.logoUrl);
        }
      })
      .catch(() => {});
  }, []);

  const [selectedTab, setSelectedTab] = useState<'android' | 'ios' | 'desktop'>(() => {
    if (isIOS) return 'ios';
    if (isAndroid) return 'android';
    return 'android';
  });

  const handleNativePwaInstall = async () => {
    await promptInstall();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col safe-top safe-bottom">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
        <SytLogo size="md" textColor="light" collegeName={collegeName} logoUrl={logoUrl} />
        <button
          type="button"
          onClick={onBackToLogin}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kirish sahifasiga qaytish</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-12 space-y-8">
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-bold">
            <Smartphone className="w-4 h-4" />
            <span>Mobil ilovani o‘rnatish markazi</span>
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            Telefoningizga ilovani o‘rnating
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl mx-auto">
            {collegeName} elektron ta’lim tizimi: dars jadvali, elektron jurnal,
            baholar va davomat endi telefoningizda alohida ilova ko‘rinishida ishlaydi.
          </p>
        </div>

        {/* Auto-detected badge + Tabs */}
        <div className="flex justify-center">
          <div className="inline-flex p-1.5 rounded-2xl bg-slate-900 border border-slate-800 gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTab('android')}
              className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                selectedTab === 'android'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>Android (APK){isAndroid ? ' • Sizning qurilmangiz' : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('ios')}
              className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                selectedTab === 'ios'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>iPhone / iPad{isIOS ? ' • Sizning qurilmangiz' : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('desktop')}
              className={`px-4 py-2.5 rounded-xl text-xs font-black hidden sm:flex items-center gap-2 transition-all cursor-pointer ${
                selectedTab === 'desktop'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Monitor className="w-4 h-4" />
              <span>Kompyuter</span>
            </button>
          </div>
        </div>

        {/* ANDROID TAB */}
        {selectedTab === 'android' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800">
              <div>
                <h2 className="text-xl font-black text-white">Android uchun rasmiy APK ilova</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Android 7.0 va undan yuqori barcha telefonlar uchun. Sayt yangilanganda ilovani qayta o‘rnatish shart emas.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                <a
                  href={ANDROID_APK_URL}
                  download="texnikum.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all"
                >
                  <Download className="w-5 h-5" />
                  <span>APK yuklab olish</span>
                </a>
                {canNativeInstall && (
                  <button
                    type="button"
                    onClick={handleNativePwaInstall}
                    className="px-4 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <PlusSquare className="w-4 h-4" />
                    <span>Brauzer orqali o‘rnatish</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                <div className="font-black text-emerald-400 text-sm">1-qadam: APK faylni yuklang</div>
                <p className="text-slate-300 leading-relaxed">
                  Yuqoridagi <b>«APK yuklab olish»</b> tugmasini bosing va <b>texnikum.apk</b> fayli telefoningizga yuklanishini kuting.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                <div className="font-black text-emerald-400 text-sm">2-qadam: Faylni oching</div>
                <p className="text-slate-300 leading-relaxed">
                  Yuklab olish tugagach xabarnoma ustiga yoki «Yuklanmalar» (Downloads) papkasidan <b>texnikum.apk</b> faylini bosing.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                <div className="font-black text-emerald-400 text-sm">3-qadam: Ruxsat bering</div>
                <p className="text-slate-300 leading-relaxed">
                  Agar telefon «Noma’lum ilovalarni o‘rnatish»ni so‘rasa, <b>«Sozlamalar» → «Ruxsat berish»</b> tugmasini yoqing.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1.5">
                <div className="font-black text-emerald-400 text-sm">4-qadam: O‘rnatish va kirish</div>
                <p className="text-slate-300 leading-relaxed">
                  <b>«O‘rnatish» (Install)</b> tugmasini bosing. Bosh ekranda texnikum logotipli ilova paydo bo‘ladi.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* IPHONE / IPAD TAB */}
        {selectedTab === 'ios' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="pb-5 border-b border-slate-800">
              <h2 className="text-xl font-black text-white">
                iPhone va iPad uchun o‘rnatish (3 oddiy qadam)
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                iPhone’da ilova App Store’siz, to‘g‘ridan-to‘g‘ri Safari brauzeri orqali rasmiy ilova sifatida o‘rnatiladi.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Step 1 */}
              <div className="p-5 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center">
                    <Compass className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-black uppercase text-blue-400">1-qadam</div>
                  <h3 className="text-base font-black text-white">Safari’da oching</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Sayt manzilini aynan <b>Safari</b> brauzerida oching (Telegram yoki Instagram ichki brauzerida «Bosh ekranga qo‘shish» ko‘rinmaydi).
                  </p>
                </div>
                <div className="mt-3 p-3 rounded-xl bg-slate-950 border border-slate-700/80">
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-800 text-[11px] text-slate-300 font-medium">
                    <Compass className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">texnikum • Safari</span>
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  </div>
                </div>
              </div>

              {/* Step 2 */}
              <div className="p-5 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center">
                    <Share className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-black uppercase text-blue-400">2-qadam</div>
                  <h3 className="text-base font-black text-white">«Ulashish» tugmasini bosing</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Ekranning pastki markazidagi kvadrat va yuqoriga qaragan strelka belgisini (<b>Ulashish / Share</b>) bosing.
                  </p>
                </div>
                <div className="mt-3 p-2.5 rounded-xl bg-slate-950 border border-slate-700/80 flex items-center justify-around text-slate-500">
                  <span className="text-xs">◀</span>
                  <span className="text-xs">▶</span>
                  <div className="px-3 py-1 rounded-lg bg-blue-600/25 border border-blue-400 text-blue-300 flex items-center gap-1 font-bold text-[11px]">
                    <Share className="w-3.5 h-3.5" />
                    <span>Ulashish</span>
                  </div>
                  <span className="text-xs">❐</span>
                </div>
              </div>

              {/* Step 3 */}
              <div className="p-5 rounded-2xl bg-slate-800/70 border border-slate-700 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
                    <PlusSquare className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-black uppercase text-emerald-400">3-qadam</div>
                  <h3 className="text-base font-black text-white">«Bosh ekranga qo‘shish»</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Ro‘yxatni pastga surib <b>«Bosh ekranga qo‘shish» (Add to Home Screen)</b> ni tanlang va yuqori o‘ng burchakdan <b>«Qo‘shish»</b> ni bosing.
                  </p>
                </div>
                <div className="mt-3 p-2.5 rounded-xl bg-slate-950 border border-slate-700/80">
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
                    <span>Bosh ekranga qo‘shish</span>
                    <PlusSquare className="w-4 h-4 shrink-0" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DESKTOP TAB */}
        {selectedTab === 'desktop' && (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5 shadow-2xl">
            <h2 className="text-xl font-black text-white">Kompyuter va noutbukga o‘rnatish</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Google Chrome yoki Microsoft Edge brauzerining manzil satri o‘ng burchagidagi <b>O‘rnatish (Install)</b> belgisini bosing yoki quyidagi tugmadan foydalaning.
            </p>
            {isInstalled ? (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Ilova allaqachon o‘rnatilgan!</span>
              </div>
            ) : canNativeInstall ? (
              <button
                type="button"
                onClick={handleNativePwaInstall}
                className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Hozir o‘rnatish</span>
              </button>
            ) : (
              <div className="text-xs text-slate-400">
                Chrome/Edge brauzer menyusidan «Ilovani o‘rnatish» bandini tanlashingiz mumkin.
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-2 text-xs text-slate-500 pt-4">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span>HTTPS himoyalangan ulanish • Barcha ma’lumotlar Cloud Firestore’da xavfsiz saqlanadi</span>
        </div>
      </main>
    </div>
  );
};
