import React from 'react';
import * as XLSX from 'xlsx';
import { Printer, FileSpreadsheet, KeyRound, CheckCircle2, Copy } from 'lucide-react';
import { GeneratedCredential } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { Modal } from './Modal';

interface CredentialPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  credentials: GeneratedCredential[];
  title?: string;
  collegeName?: string;
  logoUrl?: string;
}

export const CredentialPrintModal: React.FC<CredentialPrintModalProps> = ({
  isOpen,
  onClose,
  credentials,
  title = 'Yangi login va vaqtinchalik parollar ro‘yxati',
  collegeName = 'Sirdaryo Yuridik Texnikumi',
  logoUrl,
}) => {
  const [copiedLogin, setCopiedLogin] = React.useState<string | null>(null);
  const effectiveLogoUrl = logoUrl || CollegeDataService.getLogoUrl();

  if (!isOpen || credentials.length === 0) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadExcel = () => {
    const rows = credentials.map((c, idx) => ({
      'T/r': idx + 1,
      'F.I.Sh': c.fullName,
      'Guruh / Rol':
        c.groupName ||
        (c.role === 'admin'
          ? 'Administrator'
          : c.role === 'teacher'
          ? 'O‘qituvchi'
          : 'O‘quvchi'),
      Login: c.login,
      'Vaqtinchalik parol': c.temporaryPassword,
      Eslatma: 'Birinchi kirishda parolni almashtirish majburiy',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 36 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Login va Parollar');
    XLSX.writeFile(wb, `login-parollar-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const copyRow = (c: GeneratedCredential) => {
    const txt = `Login: ${c.login} | Parol: ${c.temporaryPassword}`;
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedLogin(c.login);
    setTimeout(() => setCopiedLogin(null), 2000);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="max-w-3xl">
      <div className="space-y-4 text-xs">
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5 no-print">
          <KeyRound className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-black text-amber-950">Muhim xavfsizlik eslatmasi</div>
            <p className="mt-0.5 leading-relaxed">
              Ushbu vaqtinchalik parollar xavfsiz tasodifiy generator orqali yaratildi va server bazasida
              shifrlangan holda saqlandi. Foydalanuvchi tizimga birinchi marta kirganida parolni almashtirishi
              majburiy. Ro‘yxatni hozir chop eting yoki Excel faylga saqlab oling.
            </p>
          </div>
        </div>

        {/* Printable Table Area */}
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-center gap-3 text-center">
            <img
              src={effectiveLogoUrl}
              alt={collegeName}
              className="w-10 h-10 object-contain rounded-lg bg-white border border-slate-200 p-0.5 shrink-0"
            />
            <div>
              <div className="font-black text-sm text-slate-900">{collegeName}</div>
              <div className="text-[11px] font-bold text-slate-600">{title}</div>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-extrabold text-slate-700 uppercase">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">F.I.Sh</th>
                  <th className="py-2 px-3">Guruh / Rol</th>
                  <th className="py-2 px-3">Login</th>
                  <th className="py-2 px-3">Vaqtinchalik parol</th>
                  <th className="py-2 px-3 text-right no-print">Nusxa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {credentials.map((c, idx) => (
                  <tr key={`${c.login}-${idx}`} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-bold text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">{c.fullName}</td>
                    <td className="py-2 px-3 text-slate-700">
                      {c.groupName ||
                        (c.role === 'admin'
                          ? 'Administrator'
                          : c.role === 'teacher'
                          ? 'O‘qituvchi'
                          : 'O‘quvchi')}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-blue-900">{c.login}</td>
                    <td className="py-2 px-3 font-mono font-black text-emerald-700 bg-emerald-50/50">
                      {c.temporaryPassword}
                    </td>
                    <td className="py-2 px-3 text-right no-print">
                      <button
                        type="button"
                        onClick={() => copyRow(c)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        {copiedLogin === c.login ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Olindi</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Nusxa</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Chop etish (A4)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel’ga yuklab olish</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
          >
            Yopish
          </button>
        </div>
      </div>
    </Modal>
  );
};
