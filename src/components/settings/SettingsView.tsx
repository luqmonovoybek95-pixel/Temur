import React, { useState, useRef } from 'react';
import { AppSettings, ShowToastFn } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { updateBrowserFavicon } from '../../utils/favicon';
import {
  Settings,
  Save,
  Database,
  ShieldCheck,
  Palette,
  Clock,
  Download,
  FileArchive,
  FileCode,
  Image as ImageIcon,
  Upload,
  RotateCcw,
  Smartphone,
  Share,
} from 'lucide-react';

interface SettingsViewProps {
  onShowToast: ShowToastFn;
}

const ANDROID_APK_URL =
  'https://github.com/luqmonovoybek95-pixel/Temur/releases/latest/download/texnikum.apk';
const MAX_LOGO_BYTES = 500 * 1024;
const MAX_LOGO_DIM = 512;

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((b64.length * 3) / 4);
}

async function resizeAndCompressLogo(file: File): Promise<{ dataUrl: string; sizeKB: number }> {
  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Faqat PNG, JPG yoki WEBP formatidagi rasm yuklang.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, MAX_LOGO_DIM / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas muhiti ishga tushmadi.');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    // Keep PNG transparency when small enough, otherwise compress as WEBP / JPEG under 500 KB
    let outUrl = '';
    if (file.type === 'image/png') {
      const pngAttempt = canvas.toDataURL('image/png');
      if (estimateDataUrlBytes(pngAttempt) <= MAX_LOGO_BYTES) {
        outUrl = pngAttempt;
      }
    }

    if (!outUrl) {
      const preferredMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
      for (const quality of [0.92, 0.84, 0.75, 0.65, 0.55, 0.45]) {
        const attempt = canvas.toDataURL(preferredMime, quality);
        if (estimateDataUrlBytes(attempt) <= MAX_LOGO_BYTES) {
          outUrl = attempt;
          break;
        }
      }
      if (!outUrl) {
        const jpegFallback = canvas.toDataURL('image/jpeg', 0.6);
        if (estimateDataUrlBytes(jpegFallback) <= MAX_LOGO_BYTES) {
          outUrl = jpegFallback;
        }
      }
    }

    if (!outUrl || estimateDataUrlBytes(outUrl) > MAX_LOGO_BYTES) {
      throw new Error('Rasm hajmini 500 KB dan kichraytirib bo‘lmadi. Boshqa rasm tanlang.');
    }

    return {
      dataUrl: outUrl,
      sizeKB: Math.max(1, Math.round(estimateDataUrlBytes(outUrl) / 1024)),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onShowToast }) => {
  const { isIOS } = usePWAInstall();
  const [settings, setSettings] = useState<AppSettings>(() => CollegeDataService.getSettings());
  const [isSaving, setIsSaving] = useState(false);

  // Logo management state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentLogoUrl = CollegeDataService.getLogoUrl();
  const [logoPreviewDataUrl, setLogoPreviewDataUrl] = useState<string | null>(null);
  const [logoSizeKB, setLogoSizeKB] = useState<number | null>(null);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [isSavingLogo, setIsSavingLogo] = useState(false);

  const handleSelectLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingLogo(true);
    try {
      const { dataUrl, sizeKB } = await resizeAndCompressLogo(file);
      setLogoPreviewDataUrl(dataUrl);
      setLogoSizeKB(sizeKB);
      onShowToast(`Rasm tayyorlandi (${sizeKB} KB). "Saqlash" tugmasini bosing.`, 'info');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Rasmni qayta ishlashda xatolik', 'error');
      setLogoPreviewDataUrl(null);
      setLogoSizeKB(null);
    } finally {
      setIsProcessingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveLogo = async () => {
    if (!logoPreviewDataUrl) return;
    setIsSavingLogo(true);
    try {
      const res = await CollegeDataService.uploadLogo(logoPreviewDataUrl);
      updateBrowserFavicon(res.logoUrl);
      setSettings(CollegeDataService.getSettings());
      setLogoPreviewDataUrl(null);
      setLogoSizeKB(null);
      onShowToast('Texnikum logotipi saqlandi va barcha foydalanuvchilarda yangilandi!', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Logotipni saqlashda xatolik', 'error');
    } finally {
      setIsSavingLogo(false);
    }
  };

  const handleResetLogo = async () => {
    setIsSavingLogo(true);
    try {
      const res = await CollegeDataService.resetLogo();
      updateBrowserFavicon(res.logoUrl);
      setSettings(CollegeDataService.getSettings());
      setLogoPreviewDataUrl(null);
      setLogoSizeKB(null);
      onShowToast('Logotip standart holatga qaytarildi', 'info');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Asliga qaytarishda xatolik', 'error');
    } finally {
      setIsSavingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await CollegeDataService.updateSettings(settings);
      setSettings(updated);
      onShowToast('Tizim sozlamalari serverda saqlandi', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Sozlamalarni saqlashda xatolik', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-900 dark:text-blue-400" />
            <span>Platforma sozlamalari</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Logotip, dars vaqtlari, jadval ranglari ma’nosi, mobil ilova hamda HTML / ZIP eksporti.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Cloud Firestore himoyalangan</span>
        </span>
      </div>

      {/* LOGOTIP MANAGEMENT CARD (ADMIN ONLY) */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-blue-900 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Logotip</h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            PNG, JPG, WEBP · maks. 512×512 px / 500 KB
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          {/* Preview Box */}
          <div className="flex items-center gap-4">
            <div className="w-24 h-24 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 p-1.5 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={logoPreviewDataUrl || currentLogoUrl}
                alt="Texnikum logotipi ko‘rinishi"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="text-xs space-y-1">
              <div className="font-bold text-slate-900 dark:text-white">
                {logoPreviewDataUrl ? 'Yangi logotip (saqlanmagan)' : 'Amaldagi logotip'}
              </div>
              <div className="text-[11px] text-slate-500">
                {logoPreviewDataUrl && logoSizeKB
                  ? `Hajmi: ${logoSizeKB} KB · 512×512 ichiga moslashtirilgan`
                  : 'Login, yuqori panel, yon menyu, chop etish va brauzer ikonkasida ko‘rinadi.'}
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleSelectLogoFile}
              className="hidden"
            />

            <button
              type="button"
              disabled={isProcessingLogo || isSavingLogo}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isProcessingLogo ? 'Qayta ishlanmoqda...' : 'Rasm yuklash'}</span>
            </button>

            {logoPreviewDataUrl && (
              <button
                type="button"
                disabled={isSavingLogo}
                onClick={handleSaveLogo}
                className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingLogo ? 'Saqlanmoqda...' : 'Saqlash'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSavingLogo}
              onClick={handleResetLogo}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Asliga qaytarish</span>
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE APP (ANDROID APK / IPHONE) CARD */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="text-xs space-y-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Mobil ilova (Android / iPhone)
            </h3>
            <p className="text-slate-600 dark:text-slate-400">
              {isIOS
                ? 'iPhone qurilmangizda ilova sifatida o‘rnatish uchun:'
                : 'Sirdaryo Yuridik Texnikumi rasmiy Android ilovasini yuklab oling.'}
            </p>
          </div>
        </div>

        {isIOS ? (
          <div className="px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold flex items-center gap-2 shrink-0">
            <Share className="w-4 h-4 text-blue-700 shrink-0" />
            <span>Safari &gt; Ulashish &gt; Bosh ekranga qo‘shish</span>
          </div>
        ) : (
          <a
            href={ANDROID_APK_URL}
            download="texnikum.apk"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Android ilovani yuklab olish</span>
          </a>
        )}
      </div>

      {/* HTML & ZIP Code Export Card */}
      <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 text-white p-5 rounded-2xl border border-blue-800/40 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center shrink-0">
              <FileCode className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Loyihani HTML va ZIP formatda yuklab olish</span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-mono px-2 py-0.5 rounded-full border border-emerald-500/30">
                  Faol
                </span>
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Loyihani bitta mustaqil <strong>.html</strong> fayl sifatida (server yoki hech qanday o‘rnatishlarsiz to‘g‘ridan-to‘g‘ri brauzerda ochiladi) yoki to‘liq manba kodlari bilan <strong>.zip</strong> arxiv formatida yuklab olishingiz mumkin.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <a
              href="/download/standalone-html"
              download="sirdaryo-yuridik-texnikumi.html"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Bitta HTML yuklab olish (.html)</span>
            </a>

            <a
              href="/download/project-zip"
              download="sirdaryo-yuridik-texnikumi-app.zip"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              <FileArchive className="w-4 h-4" />
              <span>ZIP Arxiv (.zip)</span>
            </a>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Basic Institution Info */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
            1. Ta’lim muassasasi va o‘quv davri
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Muassasa nomi
              </label>
              <input
                type="text"
                value={settings.collegeName}
                onChange={(e) => setSettings({ ...settings, collegeName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Bo‘lim / Tizim sarlavhasi
              </label>
              <input
                type="text"
                value={settings.departmentName}
                onChange={(e) => setSettings({ ...settings, departmentName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                O‘quv yili
              </label>
              <input
                type="text"
                value={settings.academicYear}
                onChange={(e) => setSettings({ ...settings, academicYear: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Joriy semestr
              </label>
              <select
                value={settings.currentSemester}
                onChange={(e) =>
                  setSettings({ ...settings, currentSemester: Number(e.target.value) })
                }
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              >
                <option value={1}>1-semestr (Kuzgi)</option>
                <option value={2}>2-semestr (Bahorgi)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Timetable Lesson Slots */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Clock className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-bold text-slate-900">
              2. Dars vaqtlari (Juftliklar soati)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {settings.lessonSlots.map((slot, idx) => (
              <div key={slot.pairNumber} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <span className="font-extrabold text-slate-800">
                  {slot.pairRoman}-juftlik ({slot.pairNumber}-dars)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Boshlanishi:</label>
                    <input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) => {
                        const updated = [...settings.lessonSlots];
                        updated[idx].startTime = e.target.value;
                        updated[idx].timeLabel = `${e.target.value}-${updated[idx].endTime}`;
                        setSettings({ ...settings, lessonSlots: updated });
                      }}
                      className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">Tugashi:</label>
                    <input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) => {
                        const updated = [...settings.lessonSlots];
                        updated[idx].endTime = e.target.value;
                        updated[idx].timeLabel = `${updated[idx].startTime}-${e.target.value}`;
                        setSettings({ ...settings, lessonSlots: updated });
                      }}
                      className="w-full p-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Color Meanings */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Palette className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">
              3. Dars jadvalidagi ranglar ma’nosini sozlash
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3.5 h-3.5 rounded-sm bg-red-600" />
                <label className="font-bold text-slate-700">Qizil rang ma’nosi</label>
              </div>
              <input
                type="text"
                value={settings.colorMeanings.red}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    colorMeanings: { ...settings.colorMeanings, red: e.target.value },
                  })
                }
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3.5 h-3.5 rounded-sm bg-emerald-600" />
                <label className="font-bold text-slate-700">Yashil rang ma’nosi</label>
              </div>
              <input
                type="text"
                value={settings.colorMeanings.green}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    colorMeanings: { ...settings.colorMeanings, green: e.target.value },
                  })
                }
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3.5 h-3.5 rounded-sm bg-amber-400" />
                <label className="font-bold text-slate-700">Sariq rang ma’nosi</label>
              </div>
              <input
                type="text"
                value={settings.colorMeanings.amber}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    colorMeanings: { ...settings.colorMeanings, amber: e.target.value },
                  })
                }
                className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Server-managed Cloud Firestore Status */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-900" />
              <h3 className="text-sm font-bold text-slate-900">
                4. Cloud Firestore & Server Xavfsizligi
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900">
              Server orqali faol
            </span>
          </div>

          <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-950 space-y-1.5">
            <p className="font-bold">Barcha ma’lumotlar server (Express + Cloud Firestore) orqali saqlanadi.</p>
            <p className="text-slate-700 leading-relaxed">
              Brauzerdan ma’lumotlar bazasiga to‘g‘ridan-to‘g‘ri kirish yopiq (<code className="bg-white px-1 py-0.5 rounded">firestore.rules</code>), barcha o‘zgarishlar shifrlangan sessiya cookie’si asosida tekshirilib 15 soniyalik sinxronizatsiya orqali boshqa qurilmalarga yetkaziladi.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            type="submit"
            disabled={isSaving}
            className="py-2.5 px-6 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
