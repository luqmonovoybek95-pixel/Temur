import React, { useState } from 'react';
import { AnnouncementItem, UserRole, ShowToastFn } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday } from '../../utils/date';
import { Modal } from '../common/Modal';
import { Bell, Plus, Trash2 } from 'lucide-react';

interface AnnouncementsViewProps {
  role: UserRole;
  onShowToast: ShowToastFn;
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({ role, onShowToast }) => {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(() =>
    CollegeDataService.getAnnouncements()
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [announcementToDelete, setAnnouncementToDelete] = useState<AnnouncementItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const collegeName = CollegeDataService.getSettings().collegeName || 'Sirdaryo Yuridik Texnikumi';
  const [formData, setFormData] = useState<Partial<AnnouncementItem>>({
    title: '',
    content: '',
    targetRole: 'All',
    priority: 'Muhim',
  });

  React.useEffect(() => {
    const handleUpdate = () => setAnnouncements(CollegeDataService.getAnnouncements());
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const canManage = role === 'admin';

  const filtered = announcements.filter((a) => {
    if (a.targetRole === 'All') return true;
    if (role === 'teacher' && a.targetRole === 'Teacher') return true;
    if (role === 'student' && a.targetRole === 'Student') return true;
    if (role === 'admin') return true;
    return false;
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.content) {
      onShowToast('Sarlavha va matn kiritilishi shart', 'error');
      return;
    }

    const actor = CollegeDataService.getCurrentUser();
    const newAnn: AnnouncementItem = {
      id: `ann-${Date.now()}`,
      title: formData.title.trim(),
      content: formData.content.trim(),
      authorName:
        role === 'admin'
          ? `${collegeName} Rahbariyati`
          : actor?.fullName || '',
      authorRole: role,
      targetRole: (formData.targetRole as any) || 'All',
      date: getTashkentToday(),
      priority: (formData.priority as any) || 'Muhim',
    };

    setIsSaving(true);
    try {
      await CollegeDataService.saveAnnouncement(newAnn);
      setAnnouncements(CollegeDataService.getAnnouncements());
      setIsModalOpen(false);
      setFormData({
        title: '',
        content: '',
        targetRole: 'All',
        priority: 'Muhim',
      });
      onShowToast('E’lon serverda muvaffaqiyatli saqlandi va chop etildi', 'success');
    } catch {
      // Handled by api error listener
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canManage || !announcementToDelete) return;
    setIsSaving(true);
    try {
      await CollegeDataService.deleteAnnouncement(announcementToDelete.id);
      setAnnouncements(CollegeDataService.getAnnouncements());
      setAnnouncementToDelete(null);
      onShowToast('E’lon o‘chirildi', 'info');
    } catch {
      // Handled by api error listener
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-900" />
            <span>Texnikum rasmiy e’lonlari</span>
          </h2>
          <p className="text-xs text-slate-500">
            Muhim xabarlar, oraliq nazoratlar va tadbirlar haqida rasmiy bildirishnomalar.
          </p>
        </div>

        {canManage && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="py-2 px-3.5 bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi e’lon joylash</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            Hozircha e’lonlar mavjud emas.
          </div>
        ) : (
          filtered.map((item) => {
            const priorityBadge =
              item.priority === 'Shoshilinch'
                ? 'bg-rose-100 text-rose-800 border-rose-200'
                : item.priority === 'Muhim'
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-blue-50 text-blue-800 border-blue-200';

            return (
              <div
                key={item.id}
                className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-slate-300 transition-all flex flex-col sm:flex-row items-start justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${priorityBadge}`}
                    >
                      {item.priority}
                    </span>
                    <span className="text-xs text-slate-600 font-semibold">
                      {item.authorName}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">· {item.date}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 tracking-tight leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                    {item.content}
                  </p>
                </div>

                {canManage && (
                  <button
                    type="button"
                    onClick={() => setAnnouncementToDelete(item)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                    title="E’lonni o‘chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Yangi e’lon berish"
        >
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                E’lon sarlavhasi
              </label>
              <input
                type="text"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Masalan: Dars jadvalidagi o‘zgarishlar haqida"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Muhimlik darajasi
                </label>
                <select
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                >
                  <option value="Oddiy">Oddiy</option>
                  <option value="Muhim">Muhim</option>
                  <option value="Shoshilinch">Shoshilinch</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Kimlar uchun
                </label>
                <select
                  value={formData.targetRole}
                  onChange={(e) => setFormData({ ...formData, targetRole: e.target.value as any })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                >
                  <option value="All">Barchaga (Talabalar & O‘qituvchilar)</option>
                  <option value="Student">Faqat o‘quvchilar uchun</option>
                  <option value="Teacher">Faqat o‘qituvchilar uchun</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                E’lon matni
              </label>
              <textarea
                required
                rows={4}
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="E’lon matnini kiriting..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-60"
              >
                {isSaving ? 'Saqlanmoqda...' : 'E’lonni chop etish'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {announcementToDelete && (
        <Modal
          isOpen={!!announcementToDelete}
          onClose={() => setAnnouncementToDelete(null)}
          title="E’lonni o‘chirishni tasdiqlang"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
              Haqiqatan ham <b>«{announcementToDelete.title}»</b> e’lonini o‘chirmoqchimisiz?
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAnnouncementToDelete(null)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'O‘chirilmoqda...' : 'Ha, o‘chirish'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
