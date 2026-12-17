import React, { useState, useMemo } from 'react';
import {
  Teacher,
  Subject,
  Group,
  TimetableLesson,
  UserAccount,
  GeneratedCredential,
  ShowToastFn,
} from '../../types';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday } from '../../utils/date';
import { Modal } from '../common/Modal';
import { CredentialPrintModal } from '../common/CredentialPrintModal';
import { Plus, Search, Calendar, Edit2, Trash2, KeyRound, UserPlus } from 'lucide-react';

interface TeachersManagerProps {
  onShowToast: ShowToastFn;
}

export const TeachersManager: React.FC<TeachersManagerProps> = ({ onShowToast }) => {
  const [teachers, setTeachers] = useState<Teacher[]>(() => CollegeDataService.getTeachers());
  const [subjects, setSubjects] = useState<Subject[]>(() => CollegeDataService.getSubjects());
  const [groups, setGroups] = useState<Group[]>(() => CollegeDataService.getGroups());
  const [users, setUsers] = useState<UserAccount[]>(() => CollegeDataService.getUsers());
  const [timetable, setTimetable] = useState<TimetableLesson[]>(() =>
    CollegeDataService.getTimetable()
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingTeacher, setViewingTeacher] = useState<Teacher | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [teacherToDelete, setTeacherToDelete] = useState<Teacher | null>(null);
  const [teacherPassword, setTeacherPassword] = useState('');
  const [credentialsToPrint, setCredentialsToPrint] = useState<GeneratedCredential[]>([]);

  const [formData, setFormData] = useState<Partial<Teacher>>({
    fullName: '',
    login: '',
    phone: '',
    email: '',
    degree: 'O‘qituvchi',
    subjectIds: [],
    subjectNames: [],
    groupIds: [],
    groupNames: [],
    status: 'Faol',
  });

  React.useEffect(() => {
    const handleUpdate = () => {
      setTeachers(CollegeDataService.getTeachers());
      setGroups(CollegeDataService.getGroups());
      setSubjects(CollegeDataService.getSubjects());
      setUsers(CollegeDataService.getUsers());
      setTimetable(CollegeDataService.getTimetable());
    };
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const findLinkedUser = (t: Teacher) =>
    users.find(
      (u) =>
        u.linkedEntityId === t.id ||
        u.id === `usr-${t.id}` ||
        (t.login && (u.login || '').toLowerCase() === t.login.toLowerCase())
    );

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.fullName.toLowerCase().includes(q) ||
          (t.login || '').toLowerCase().includes(q) ||
          t.subjectNames.some((s) => s.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [teachers, searchQuery]);

  const openAddModal = () => {
    setEditingTeacher(null);
    setTeacherPassword('');
    setFormData({
      fullName: '',
      login: '',
      phone: '+998 ',
      email: '',
      degree: 'O‘qituvchi',
      subjectIds: subjects[0]?.id ? [subjects[0].id] : [],
      subjectNames: subjects[0]?.name ? [subjects[0].name] : [],
      groupIds: groups[0]?.id ? [groups[0].id] : [],
      groupNames: groups[0]?.name ? [groups[0].name] : [],
      status: 'Faol',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (t: Teacher) => {
    setEditingTeacher(t);
    setTeacherPassword('');
    const matchedSubjIds = Array.from(
      new Set([
        ...(t.subjectIds || []),
        ...subjects
          .filter((s) => (t.subjectNames || []).includes(s.name))
          .map((s) => s.id),
      ])
    );
    const matchedGroupIds = Array.from(
      new Set([
        ...(t.groupIds || []),
        ...groups
          .filter((g) => (t.groupNames || []).includes(g.name))
          .map((g) => g.id),
      ])
    );
    setFormData({
      ...t,
      subjectIds: matchedSubjIds,
      groupIds: matchedGroupIds,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName?.trim() || !formData.login?.trim()) {
      onShowToast('F.I.Sh va login kiritilishi shart', 'error');
      return;
    }

    const cleanLogin = formData.login.trim().toLowerCase();
    const allUsers = CollegeDataService.getUsers();
    const allStudents = CollegeDataService.getStudents();
    const allTeachers = CollegeDataService.getTeachers();
    const isLoginTaken =
      allTeachers.some(
        (t) => (t.login || '').toLowerCase() === cleanLogin && (!editingTeacher || t.id !== editingTeacher.id)
      ) ||
      allStudents.some((s) => (s.login || '').toLowerCase() === cleanLogin) ||
      allUsers.some(
        (u) =>
          (u.login || '').toLowerCase() === cleanLogin &&
          (!editingTeacher || (u.linkedEntityId !== editingTeacher.id && u.id !== `usr-${editingTeacher.id}`))
      );

    if (isLoginTaken) {
      onShowToast(`"${cleanLogin}" logini tizimda allaqachon band qilingan!`, 'error');
      return;
    }

    const selectedSubjIds = formData.subjectIds || [];
    const resolvedSubjNames =
      selectedSubjIds.length > 0
        ? subjects.filter((s) => selectedSubjIds.includes(s.id)).map((s) => s.name)
        : formData.subjectNames || [];

    const selectedGrpIds = formData.groupIds || [];
    const resolvedGrpNames =
      selectedGrpIds.length > 0
        ? groups.filter((g) => selectedGrpIds.includes(g.id)).map((g) => g.name)
        : formData.groupNames || [];

    setIsSaving(true);
    try {
      const payload: Teacher & { password?: string } = editingTeacher
        ? {
            ...editingTeacher,
            fullName: formData.fullName.trim(),
            login: cleanLogin,
            phone: formData.phone?.trim() || '—',
            email: formData.email?.trim() || `${cleanLogin}@syt.uz`,
            degree: formData.degree || 'O‘qituvchi',
            subjectIds: selectedSubjIds,
            subjectNames: resolvedSubjNames,
            groupIds: selectedGrpIds,
            groupNames: resolvedGrpNames,
            status: (formData.status as Teacher['status']) || 'Faol',
            ...(teacherPassword.trim() ? { password: teacherPassword.trim() } : {}),
          }
        : {
            id: `t-${Date.now()}`,
            fullName: formData.fullName.trim(),
            login: cleanLogin,
            phone: formData.phone?.trim() || '—',
            email: formData.email?.trim() || `${cleanLogin}@syt.uz`,
            degree: formData.degree || 'O‘qituvchi',
            subjectIds: selectedSubjIds,
            subjectNames: resolvedSubjNames,
            groupIds: selectedGrpIds,
            groupNames: resolvedGrpNames,
            status: (formData.status as Teacher['status']) || 'Faol',
            createdAt: getTashkentToday(),
            ...(teacherPassword.trim() ? { password: teacherPassword.trim() } : {}),
          };

      const res = await CollegeDataService.saveTeacher(payload);
      setTeachers(CollegeDataService.getTeachers());
      setIsModalOpen(false);
      onShowToast(
        editingTeacher
          ? 'O‘qituvchi ma’lumotlari saqlandi'
          : 'Yangi o‘qituvchi va vaqtinchalik parol yaratildi',
        'success'
      );
      if (res.generatedCredential) {
        setCredentialsToPrint([res.generatedCredential]);
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Saqlashda xatolik', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetPassword = async (t: Teacher) => {
    const linkedUser = findLinkedUser(t);
    if (!linkedUser) {
      onShowToast('Ushbu o‘qituvchi uchun tizim hisobi topilmadi', 'error');
      return;
    }
    try {
      const cred = await CollegeDataService.resetUserPassword(linkedUser.id);
      setCredentialsToPrint([cred]);
      onShowToast(`"${t.fullName}" uchun yangi parol yaratildi`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Parolni yangilashda xatolik', 'error');
    }
  };

  const handleCreateAccount = async (t: Teacher) => {
    try {
      const cred = await CollegeDataService.createRosterAccount('teacher', t.id);
      setCredentialsToPrint([cred]);
      onShowToast(`"${t.fullName}" uchun tizim hisobi ochildi`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Hisob ochishda xatolik', 'error');
    }
  };

  const confirmDeleteTeacher = async () => {
    if (!teacherToDelete) return;
    setIsSaving(true);
    try {
      await CollegeDataService.deleteTeacher(teacherToDelete.id);
      setTeachers(CollegeDataService.getTeachers());
      onShowToast('O‘qituvchi ro‘yxatdan o‘chirildi', 'info');
      setTeacherToDelete(null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'O‘chirishda xatolik', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Controls */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="O‘qituvchi F.I.Sh yoki fani..."
            className="pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 w-64 sm:w-80 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <button
          onClick={openAddModal}
          className="py-2 px-3.5 bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>O‘qituvchi qo‘shish</span>
        </button>
      </div>

      {/* Mobile Responsive Cards (Phone) */}
      <div className="block md:hidden space-y-3">
        {filteredTeachers.length === 0 ? (
          <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            O‘qituvchilar topilmadi.
          </div>
        ) : (
          filteredTeachers.map((t, idx) => (
            <div
              key={t.id}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-900 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900 leading-snug">
                      {t.fullName}
                    </h4>
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {t.degree || 'O‘qituvchi'} ·{' '}
                      <span className="font-mono text-blue-900">{t.login}</span>
                    </div>
                  </div>
                </div>

                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                  {t.status}
                </span>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex flex-wrap gap-1">
                  {t.subjectNames.map((s, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 font-bold text-[10px]"
                    >
                      {s}
                    </span>
                  ))}
                </div>
                <div className="text-xs text-slate-600">
                  Guruhlar:{' '}
                  <span className="font-semibold text-slate-800">
                    {t.groupNames.join(', ') || 'Tayinlanmagan'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 text-slate-500">
                <span>{t.phone}</span>

                <div className="flex items-center gap-1">
                  {findLinkedUser(t) ? (
                    <button
                      type="button"
                      onClick={() => handleResetPassword(t)}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                      title="Yangi parol berish"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCreateAccount(t)}
                      className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      title="Hisob ochish"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>Hisob ochish</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingTeacher(t)}
                    className="p-1.5 rounded-lg text-slate-600 hover:text-blue-900 hover:bg-blue-50 transition-colors cursor-pointer"
                    title="Dars jadvalini ko‘rish"
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(t)}
                    className="p-1.5 rounded-lg text-slate-600 hover:text-blue-900 hover:bg-blue-50 transition-colors cursor-pointer"
                    title="Tahrirlash"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherToDelete(t)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="O‘chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Teachers Table (Desktop / Tablet) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-extrabold uppercase tracking-wider text-[11px] border-b border-slate-200">
                <th className="py-3 px-4 w-12 text-center">№</th>
                <th className="py-3 px-4">O‘qituvchining F.I.SH</th>
                <th className="py-3 px-3">Darajasi / Lavozimi</th>
                <th className="py-3 px-4">Biriktirilgan fanlar</th>
                <th className="py-3 px-3">Guruhlar</th>
                <th className="py-3 px-3">Login</th>
                <th className="py-3 px-3">Telefon</th>
                <th className="py-3 px-3 text-center">Holat</th>
                <th className="py-3 px-4 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTeachers.map((t, idx) => (
                <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 text-center text-slate-400 font-bold">{idx + 1}</td>
                  <td className="py-3 px-4 font-bold text-slate-900">
                    <div>{t.fullName}</div>
                    <div className="text-[10px] text-slate-400 font-normal">{t.email}</div>
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-semibold">
                    {t.degree || 'O‘qituvchi'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {t.subjectNames.map((s, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 font-bold text-[10px]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-medium">
                    {t.groupNames.join(', ') || 'Tayinlanmagan'}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-blue-900 font-semibold">
                    {t.login}
                  </td>
                  <td className="py-3 px-3 text-slate-600">{t.phone}</td>
                  <td className="py-3 px-3 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      {t.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {findLinkedUser(t) ? (
                        <button
                          type="button"
                          onClick={() => handleResetPassword(t)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                          title="Yangi vaqtinchalik parol yaratish"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleCreateAccount(t)}
                          className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Tizim hisobi ochish"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Hisob ochish</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setViewingTeacher(t)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-900 hover:bg-blue-50 transition-colors cursor-pointer"
                        title="Dars jadvalini ko‘rish"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-900 hover:bg-blue-50 transition-colors cursor-pointer"
                        title="Tahrirlash"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeacherToDelete(t)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Teacher Schedule Modal */}
      {viewingTeacher && (
        <Modal
          isOpen={!!viewingTeacher}
          onClose={() => setViewingTeacher(null)}
          title={`${viewingTeacher.fullName} — Dars jadvali va yuklamasi`}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-4">
            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-blue-950">{viewingTeacher.fullName}</div>
                <div className="text-xs text-blue-700">
                  {viewingTeacher.degree} · Tel: {viewingTeacher.phone}
                </div>
              </div>
              <div className="text-xs font-bold text-blue-900">
                Fanlar: {viewingTeacher.subjectNames.join(', ')}
              </div>
            </div>

            <div className="font-bold text-xs uppercase tracking-wider text-slate-700">
              O‘qituvchining haftalik dars jadvali:
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold">
                    <th className="py-2.5 px-3">Kun</th>
                    <th className="py-2.5 px-2">Juftlik</th>
                    <th className="py-2.5 px-2">Vaqt</th>
                    <th className="py-2.5 px-3">Fan nomi</th>
                    <th className="py-2.5 px-2">Guruh</th>
                    <th className="py-2.5 px-2">Xona</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {timetable
                    .filter(
                      (l) =>
                        l.teacherName.toLowerCase().includes(viewingTeacher.fullName.toLowerCase()) ||
                        (l.splitSecondaryTeacher &&
                          l.splitSecondaryTeacher
                            .toLowerCase()
                            .includes(viewingTeacher.fullName.toLowerCase()))
                    )
                    .map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{l.day}</td>
                        <td className="py-2.5 px-2 font-black">{l.pairRoman}</td>
                        <td className="py-2.5 px-2 font-medium text-slate-600">{l.time}</td>
                        <td className="py-2.5 px-3 font-semibold text-blue-900">{l.subjectName}</td>
                        <td className="py-2.5 px-2 font-bold text-slate-700">{l.groupName}</td>
                        <td className="py-2.5 px-2 text-slate-600">
                          {l.room || "o'quv xonasi"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingTeacher ? 'O‘qituvchini tahrirlash' : 'Yangi o‘qituvchi qo‘shish'}
        >
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                F.I.SH (To‘liq ism-sharif)
              </label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="Masalan: Qurbonaliyev Diyor"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Tizim logini
                </label>
                <input
                  type="text"
                  required
                  value={formData.login}
                  onChange={(e) => setFormData({ ...formData, login: e.target.value })}
                  placeholder="diyor_q"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Lavozim / Ilmiy daraja
                </label>
                <select
                  value={formData.degree}
                  onChange={(e) => setFormData({ ...formData, degree: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                >
                  <option value="O‘qituvchi">O‘qituvchi</option>
                  <option value="Katta o‘qituvchi">Katta o‘qituvchi</option>
                  <option value="Yetakchi o‘qituvchi">Yetakchi o‘qituvchi</option>
                  <option value="Kafedra mudiri">Kafedra mudiri</option>
                  <option value="Dotsent">Dotsent</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Telefon
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="+998 90 123 45 67"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="teacher@syt.uz"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                {editingTeacher ? 'Yangi parol (ixtiyoriy)' : 'Dastlabki parol (ixtiyoriy)'}
              </label>
              <input
                type="text"
                value={teacherPassword}
                onChange={(e) => setTeacherPassword(e.target.value)}
                placeholder="Bo‘sh qoldirilsa tasodifiy parol yaratiladi"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Biriktirilgan fanlar ({(formData.subjectIds || []).length} ta tanlangan)
              </label>
              {subjects.length === 0 ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-500">
                  Avval &ldquo;Fanlar ro‘yxati&rdquo; bo‘limidan fan qo‘shing.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                  {subjects.map((subj) => {
                    const checked = (formData.subjectIds || []).includes(subj.id);
                    return (
                      <label
                        key={subj.id}
                        className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const prevIds = formData.subjectIds || [];
                            const nextIds = e.target.checked
                              ? Array.from(new Set([...prevIds, subj.id]))
                              : prevIds.filter((id) => id !== subj.id);
                            setFormData({
                              ...formData,
                              subjectIds: nextIds,
                              subjectNames: subjects
                                .filter((s) => nextIds.includes(s.id))
                                .map((s) => s.name),
                            });
                          }}
                          className="rounded border-slate-300 text-blue-900"
                        />
                        <span className="font-semibold text-slate-800 truncate">{subj.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Biriktirilgan guruhlar ({(formData.groupIds || []).length} ta tanlangan)
              </label>
              {groups.length === 0 ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-500">
                  Avval &ldquo;Guruhlar&rdquo; bo‘limidan guruh qo‘shing.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-32 overflow-y-auto p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                  {groups.map((grp) => {
                    const checked = (formData.groupIds || []).includes(grp.id);
                    return (
                      <label
                        key={grp.id}
                        className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const prevIds = formData.groupIds || [];
                            const nextIds = e.target.checked
                              ? Array.from(new Set([...prevIds, grp.id]))
                              : prevIds.filter((id) => id !== grp.id);
                            setFormData({
                              ...formData,
                              groupIds: nextIds,
                              groupNames: groups
                                .filter((g) => nextIds.includes(g.id))
                                .map((g) => g.name),
                            });
                          }}
                          className="rounded border-slate-300 text-blue-900"
                        />
                        <span className="font-semibold text-slate-800 truncate">{grp.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-900 hover:bg-blue-800 text-white cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {teacherToDelete && (
        <Modal
          isOpen={!!teacherToDelete}
          onClose={() => !isSaving && setTeacherToDelete(null)}
          title="O‘qituvchini o‘chirish"
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-700 leading-relaxed">
              Haqiqatan ham <b>{teacherToDelete.fullName}</b> o‘qituvchini tizimdan o‘chirmoqchimisiz?
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setTeacherToDelete(null)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={confirmDeleteTeacher}
                className="px-4 py-2 rounded-xl font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'O‘chirilmoqda...' : 'O‘chirish'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <CredentialPrintModal
        isOpen={credentialsToPrint.length > 0}
        onClose={() => setCredentialsToPrint([])}
        credentials={credentialsToPrint}
        collegeName={CollegeDataService.getSettings().collegeName}
        logoUrl={CollegeDataService.getLogoUrl()}
      />
    </div>
  );
};
