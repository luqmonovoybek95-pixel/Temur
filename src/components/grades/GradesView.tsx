import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { GradeRecord, Group, Subject, Student, UserRole, ShowToastFn } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday } from '../../utils/date';
import { getTeacherAssignedScope } from '../../utils/teacherScope';
import { Plus, Download, Printer, TrendingUp, Star } from 'lucide-react';
import { Modal } from '../common/Modal';

interface GradesViewProps {
  role: UserRole;
  currentStudentId?: string;
  currentTeacherId?: string;
  currentTeacherName?: string;
  onShowToast: ShowToastFn;
}

export const GradesView: React.FC<GradesViewProps> = ({
  role,
  currentStudentId,
  currentTeacherId,
  currentTeacherName,
  onShowToast,
}) => {
  const [grades, setGrades] = useState<GradeRecord[]>(() => CollegeDataService.getGrades());
  const [students, setStudents] = useState<Student[]>(() => CollegeDataService.getStudents());
  const [groups, setGroups] = useState<Group[]>(() => CollegeDataService.getGroups());
  const [subjects, setSubjects] = useState<Subject[]>(() => CollegeDataService.getSubjects());
  const [teachers, setTeachers] = useState(() => CollegeDataService.getTeachers());
  const [timetable, setTimetable] = useState(() => CollegeDataService.getTimetable());

  const actor = CollegeDataService.getCurrentUser();
  const teacherScope = useMemo(() => {
    if (role !== 'teacher') {
      return { assignedGroups: groups, assignedSubjects: subjects };
    }
    return getTeacherAssignedScope({
      groups,
      subjects,
      teachers,
      timetable,
      currentUser: actor,
      currentTeacherId,
      currentTeacherName,
    });
  }, [role, groups, subjects, teachers, timetable, actor, currentTeacherId, currentTeacherName]);

  const assignableStudents = useMemo(() => {
    if (role !== 'teacher') return students;
    const gIds = new Set(teacherScope.assignedGroups.map((g) => g.id));
    return students.filter((s) => gIds.has(s.groupId));
  }, [role, students, teacherScope.assignedGroups]);

  const assignableSubjects = role === 'teacher' ? teacherScope.assignedSubjects : subjects;

  // Filters
  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Add Grade Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [gradeToDelete, setGradeToDelete] = useState<string | null>(null);
  const [newGrade, setNewGrade] = useState<{
    studentId: string;
    subjectId: string;
    gradeValue: number;
    type: GradeRecord['type'];
    date: string;
    note: string;
  }>({
    studentId: assignableStudents[0]?.id || '',
    subjectId: assignableSubjects[0]?.id || '',
    gradeValue: 5,
    type: 'Joriy',
    date: getTashkentToday(),
    note: '',
  });
  const canEditGrades = role === 'teacher';

  React.useEffect(() => {
    setNewGrade((prev) => ({
      ...prev,
      studentId:
        prev.studentId && assignableStudents.some((s) => s.id === prev.studentId)
          ? prev.studentId
          : assignableStudents[0]?.id || '',
      subjectId:
        prev.subjectId && assignableSubjects.some((s) => s.id === prev.subjectId)
          ? prev.subjectId
          : assignableSubjects[0]?.id || '',
    }));
  }, [assignableStudents, assignableSubjects]);

  React.useEffect(() => {
    const handleUpdate = () => {
      setGrades(CollegeDataService.getGrades());
      setGroups(CollegeDataService.getGroups());
      setStudents(CollegeDataService.getStudents());
      setSubjects(CollegeDataService.getSubjects());
      setTeachers(CollegeDataService.getTeachers());
      setTimetable(CollegeDataService.getTimetable());
    };
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const filteredGrades = useMemo(() => {
    return grades.filter((g) => {
      if (role === 'student' && currentStudentId && g.studentId !== currentStudentId) {
        return false;
      }
      if (filterGroup !== 'all' && g.groupId !== filterGroup) return false;
      if (filterSubject !== 'all' && g.subjectId !== filterSubject) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          g.studentName.toLowerCase().includes(q) ||
          g.subjectName.toLowerCase().includes(q) ||
          g.groupName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [grades, role, currentStudentId, filterGroup, filterSubject, searchQuery]);

  // Overall statistics
  const totalGradesCount = filteredGrades.length;
  const gradeSum = filteredGrades.reduce((acc, curr) => acc + curr.gradeValue, 0);
  const overallAvg = totalGradesCount > 0 ? (gradeSum / totalGradesCount).toFixed(2) : '—';
  const excellentCount = filteredGrades.filter((g) => g.gradeValue === 5).length;
  const goodCount = filteredGrades.filter((g) => g.gradeValue === 4).length;
  const satisfactoryCount = filteredGrades.filter((g) => g.gradeValue === 3).length;

  const handleCreateGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditGrades || isSaving) return;
    const st = assignableStudents.find((s) => s.id === newGrade.studentId);
    const sb = assignableSubjects.find((s) => s.id === newGrade.subjectId);
    if (!st || !sb) {
      onShowToast('Sizga biriktirilgan o‘quvchi va fanni tanlang', 'error');
      return;
    }

    const resolvedTeacherId =
      teacherScope.teacherEntity?.id || actor?.linkedEntityId || currentTeacherId || actor?.id || '';
    const resolvedTeacherName =
      teacherScope.teacherEntity?.fullName || currentTeacherName || actor?.fullName || '';

    const record: GradeRecord = {
      id: `grd-${Date.now()}`,
      studentId: st.id,
      studentName: st.fullName,
      groupId: st.groupId,
      groupName: st.groupName,
      subjectId: sb.id,
      subjectName: sb.name,
      teacherId: resolvedTeacherId,
      teacherName: resolvedTeacherName,
      date: newGrade.date,
      gradeValue: Number(newGrade.gradeValue),
      type: newGrade.type,
      note: newGrade.note.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    setIsSaving(true);
    try {
      await CollegeDataService.saveGrade(record);
      setGrades(CollegeDataService.getGrades());
      setIsModalOpen(false);
      onShowToast('Baho jurnalga serverda muvaffaqiyatli saqlandi', 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Bahoni saqlashda xatolik', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeleteGrade = async () => {
    if (!canEditGrades || !gradeToDelete) return;
    try {
      await CollegeDataService.deleteGrade(gradeToDelete);
      setGrades(CollegeDataService.getGrades());
      onShowToast('Baho o‘chirildi', 'info');
      setGradeToDelete(null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Bahoni o‘chirishda xatolik', 'error');
    }
  };

  const handleExportExcel = () => {
    const rows = filteredGrades.map((g, idx) => ({
      '№': idx + 1,
      'O‘quvchi': g.studentName,
      Guruh: g.groupName,
      Fan: g.subjectName,
      'Baho turi': g.type,
      Sana: g.date,
      Baho: g.gradeValue,
      Izoh: g.note || '—',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 28 },
      { wch: 14 },
      { wch: 24 },
      { wch: 14 },
      { wch: 12 },
      { wch: 8 },
      { wch: 26 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Baholar');
    XLSX.writeFile(wb, `baholar-hisoboti-${getTashkentToday()}.xlsx`);
    onShowToast('Baholar hisoboti Excel formatida yuklandi', 'success');
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">O‘rtacha ko‘rsatkich</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{overallAvg} / 5.0</div>
          <div className="text-[10px] text-slate-400 font-semibold mt-1">5 ballik baholash tizimi</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">A’lo (5)</span>
            <Star className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700">{excellentCount} ta</div>
          <div className="text-[10px] text-emerald-600 font-medium mt-1">A’lo baholar ulushi</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Yaxshi (4)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
          </div>
          <div className="text-2xl font-black text-blue-700">{goodCount} ta</div>
          <div className="text-[10px] text-slate-400 font-medium mt-1">Yaxshi o‘zlashtirish</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Qoniqarli (3)</span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600">{satisfactoryCount} ta</div>
          <div className="text-[10px] text-slate-400 font-medium mt-1">Nazorat talab</div>
        </div>
      </div>

      {/* Control Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="O‘quvchi yoki fan bo‘yicha qidirish..."
            className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          {role !== 'student' && (
            <select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            >
              <option value="all">Barcha guruhlar</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
          >
            <option value="all">Barcha fanlar</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {canEditGrades && (
            <button
              onClick={() => setIsModalOpen(true)}
              className="py-2 px-3 bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Baho qo‘yish</span>
            </button>
          )}
          <button
            onClick={handleExportExcel}
            className="py-2 px-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            onClick={() => window.print()}
            className="py-2 px-3 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Chop etish</span>
          </button>
        </div>
      </div>

      {/* Mobile Responsive Cards (Phone) */}
      <div className="block md:hidden space-y-3">
        {filteredGrades.length === 0 ? (
          <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            Hozircha baholar yozuvi topilmadi.
          </div>
        ) : (
          filteredGrades.map((g, idx) => {
            const badgeColor =
              g.gradeValue === 5
                ? 'bg-emerald-600 text-white'
                : g.gradeValue === 4
                ? 'bg-blue-600 text-white'
                : g.gradeValue === 3
                ? 'bg-amber-500 text-white'
                : 'bg-rose-600 text-white';

            return (
              <div
                key={g.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900 leading-snug">
                      {g.studentName}
                    </h4>
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {g.groupName} · {g.subjectName}
                    </div>
                  </div>
                  <span
                    className={`w-8 h-8 rounded-xl inline-flex items-center justify-center font-black text-sm shadow-2xs shrink-0 ${badgeColor}`}
                  >
                    {g.gradeValue}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                      {g.type}
                    </span>
                    <span>{g.date}</span>
                  </div>
                  {canEditGrades && (
                    <button
                      type="button"
                      onClick={() => setGradeToDelete(g.id)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      O‘chirish
                    </button>
                  )}
                </div>

                {g.note && (
                  <div className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded-lg">
                    {g.note}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Grades Table (Desktop / Tablet) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-extrabold uppercase tracking-wider text-[11px] border-b border-slate-200">
                <th className="py-3 px-4 w-12 text-center">№</th>
                <th className="py-3 px-4">O‘quvchining F.I.SH</th>
                <th className="py-3 px-3">Guruh</th>
                <th className="py-3 px-3">Fan</th>
                <th className="py-3 px-3">Baho turi</th>
                <th className="py-3 px-3">Sana</th>
                <th className="py-3 px-4 text-center">Baho</th>
                <th className="py-3 px-3">Izoh</th>
                {canEditGrades && <th className="py-3 px-3 text-right">Amal</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGrades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Hozircha baholar yozuvi topilmadi.
                  </td>
                </tr>
              ) : (
                filteredGrades.map((g, idx) => {
                  const badgeColor =
                    g.gradeValue === 5
                      ? 'bg-emerald-600 text-white'
                      : g.gradeValue === 4
                      ? 'bg-blue-600 text-white'
                      : g.gradeValue === 3
                      ? 'bg-amber-500 text-white'
                      : 'bg-rose-600 text-white';

                  return (
                    <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-center text-slate-400 font-bold">{idx + 1}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{g.studentName}</td>
                      <td className="py-3 px-3 font-semibold text-slate-700">{g.groupName}</td>
                      <td className="py-3 px-3 text-slate-800 font-medium">{g.subjectName}</td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {g.type}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 font-medium">{g.date}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`w-7 h-7 rounded-lg inline-flex items-center justify-center font-black text-xs ${badgeColor}`}>
                          {g.gradeValue}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-500 italic max-w-xs truncate">
                        {g.note || '—'}
                      </td>
                      {canEditGrades && (
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setGradeToDelete(g.id)}
                            className="text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            O‘chirish
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Grade Modal */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Yangi baho qo‘yish"
        >
          <form onSubmit={handleCreateGrade} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                O‘quvchi
              </label>
              <select
                value={newGrade.studentId}
                onChange={(e) => setNewGrade({ ...newGrade, studentId: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              >
                {assignableStudents.length === 0 && <option value="">Biriktirilgan o‘quvchi yo‘q</option>}
                {assignableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.groupName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Fan
              </label>
              <select
                value={newGrade.subjectId}
                onChange={(e) => setNewGrade({ ...newGrade, subjectId: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              >
                {assignableSubjects.length === 0 && <option value="">Biriktirilgan fan yo‘q</option>}
                {assignableSubjects.map((sb) => (
                  <option key={sb.id} value={sb.id}>
                    {sb.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Baho qiymati
                </label>
                <select
                  value={newGrade.gradeValue}
                  onChange={(e) => setNewGrade({ ...newGrade, gradeValue: Number(e.target.value) })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900"
                >
                  <option value={5}>5 — A’lo</option>
                  <option value={4}>4 — Yaxshi</option>
                  <option value={3}>3 — Qoniqarli</option>
                  <option value={2}>2 — Qoniqarsiz</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Baho turi
                </label>
                <select
                  value={newGrade.type}
                  onChange={(e) => setNewGrade({ ...newGrade, type: e.target.value as any })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
                >
                  <option value="Joriy">Joriy nazorat</option>
                  <option value="Oraliq">Oraliq nazorat</option>
                  <option value="Yakuniy">Yakuniy nazorat</option>
                  <option value="Amaliy">Amaliy mashg‘ulot</option>
                  <option value="Mustaqil ish">Mustaqil ish</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Sana
              </label>
              <input
                type="date"
                value={newGrade.date}
                onChange={(e) => setNewGrade({ ...newGrade, date: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Izoh (ixtiyoriy)
              </label>
              <input
                type="text"
                value={newGrade.note}
                onChange={(e) => setNewGrade({ ...newGrade, note: e.target.value })}
                placeholder="Masalan: Faol qatnashganligi uchun"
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
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? 'Saqlanmoqda...' : 'Bahoni saqlash'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {gradeToDelete && (
        <Modal
          isOpen={!!gradeToDelete}
          onClose={() => setGradeToDelete(null)}
          title="Bahoni o‘chirishni tasdiqlang"
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-700">Ushbu baho yozuvini tizimdan o‘chirmoqchimisiz?</p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setGradeToDelete(null)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={confirmDeleteGrade}
                className="px-4 py-2 rounded-xl font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Ha, o‘chirish
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
