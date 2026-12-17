import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday } from '../../utils/date';
import { Group, Student, Subject, GradeRecord, AttendanceRecord } from '../../types';
import { BarChart3, Download, Printer, TrendingUp, Award, FileSpreadsheet } from 'lucide-react';

interface ReportsViewProps {
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ onShowToast }) => {
  const [students, setStudents] = useState<Student[]>(() => CollegeDataService.getStudents());
  const [groups, setGroups] = useState<Group[]>(() => CollegeDataService.getGroups());
  const [subjects, setSubjects] = useState<Subject[]>(() => CollegeDataService.getSubjects());
  const [grades, setGrades] = useState<GradeRecord[]>(() => CollegeDataService.getGrades());
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() =>
    CollegeDataService.getAttendance()
  );

  React.useEffect(() => {
    const handleUpdate = () => {
      setStudents(CollegeDataService.getStudents());
      setGroups(CollegeDataService.getGroups());
      setSubjects(CollegeDataService.getSubjects());
      setGrades(CollegeDataService.getGrades());
      setAttendance(CollegeDataService.getAttendance());
    };
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const groupStats = groups.map((g) => {
    const gStudents = students.filter((s) => s.groupId === g.id);
    const count = gStudents.length;
    const graded = gStudents.filter((s) => s.averageGrade > 0);
    const avgGPA =
      graded.length > 0
        ? (graded.reduce((sum, s) => sum + s.averageGrade, 0) / graded.length).toFixed(1)
        : '—';
    const gAtt = attendance.filter((a) => a.groupId === g.id);
    const avgAttDisplay =
      gAtt.length > 0
        ? `${Math.round(
            (gAtt.filter((a) => a.status === 'Keldi' || a.status === 'Sababli').length /
              gAtt.length) *
              100
          )}%`
        : '—';
    return { ...g, count, avgGPA, avgAttDisplay };
  });

  const subjectStats = subjects.map((subj) => {
    const sGrades = grades.filter((g) => g.subjectId === subj.id);
    const count = sGrades.length;
    const avgGrade =
      count > 0
        ? (sGrades.reduce((sum, g) => sum + g.gradeValue, 0) / count).toFixed(2)
        : '—';
    const excellent = sGrades.filter((g) => g.gradeValue === 5).length;
    return { ...subj, count, avgGrade, excellent };
  });

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const groupSheetData = groupStats.map((g, idx) => ({
        'T/r': idx + 1,
        Guruh: g.name,
        Mutaxassislik: g.specialty,
        Kurator: g.curatorName,
        'Talabalar soni': g.count,
        "O'rtacha baho (GPA)": g.avgGPA === '—' ? '—' : Number(g.avgGPA),
        "O'rtacha davomat (%)": g.avgAttDisplay,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupSheetData), 'Guruhlar');

      const gradeSheetData = grades.map((gr, idx) => ({
        'T/r': idx + 1,
        Sana: gr.date,
        Guruh: gr.groupName,
        "O'quvchi": gr.studentName,
        Fan: gr.subjectName,
        "O'qituvchi": gr.teacherName,
        Baho: gr.gradeValue,
        Turi: gr.type,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gradeSheetData), 'Baholar');

      const attSheetData = attendance.map((a, idx) => ({
        'T/r': idx + 1,
        Sana: a.date,
        Juftlik: a.pairNumber,
        Guruh: a.groupName,
        "O'quvchi": a.studentName,
        Fan: a.subjectName,
        Holat: a.status,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attSheetData), 'Davomat');

      const studentSheetData = students.map((s, idx) => ({
        'T/r': idx + 1,
        'F.I.Sh': s.fullName,
        Guruh: s.groupName,
        Login: s.login,
        Telefon: s.phone,
        "O'rtacha baho": s.averageGrade,
        'Davomat (%)': s.attendancePercent,
        Holat: s.status,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(studentSheetData), "O'quvchilar");

      const collegeSlug = (CollegeDataService.getSettings().collegeName || 'SIRDARYO_YT')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 24);
      XLSX.writeFile(wb, `${collegeSlug}_HISOBOT_${getTashkentToday()}.xlsx`);
      onShowToast('Davomat va baholar hisoboti Excel (.xlsx) formatida yuklab olindi', 'success');
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : 'Excel eksportida xatolik yuz berdi',
        'error'
      );
    }
  };

  const handleExportFullReport = () => {
    const rows = [
      ['Guruh', 'Mutaxassislik', 'Talabalar soni', 'O‘rtacha baho (GPA)', 'O‘rtacha davomat %'],
    ];
    groupStats.forEach((g) => {
      rows.push([g.name, g.specialty, String(g.count), g.avgGPA, g.avgAttDisplay]);
    });

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      rows.map((e) => e.map((val) => `"${val}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csvContent);
    link.download = `TEXNIKUM_HISOBOTI_${getTashkentToday()}.csv`;
    link.click();
    onShowToast('Umumiy hisobot CSV formatida yuklab olindi', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Print-only Official Header with Dynamic Logo */}
      <div className="hidden print:flex items-center justify-center gap-3 pb-4 border-b-2 border-slate-900 mb-4">
        <img
          src={CollegeDataService.getLogoUrl()}
          alt={CollegeDataService.getSettings().collegeName}
          className="w-12 h-12 rounded-full object-contain border border-slate-300 bg-white"
        />
        <div className="text-center">
          <div className="text-sm font-black uppercase tracking-wide text-slate-950">
            {CollegeDataService.getSettings().collegeName || 'Sirdaryo Yuridik Texnikumi'}
          </div>
          <div className="text-xs font-bold text-slate-700">
            O‘quv jarayoni, davomat va o‘zlashtirish bo‘yicha rasmiy hisobot
          </div>
        </div>
      </div>

      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-900" />
            <span>Tahliliy hisobotlar va ko‘rsatkichlar</span>
          </h2>
          <p className="text-xs text-slate-500">
            Texnikum o‘quv jarayoni, davomat sur’ati va o‘zlashtirish tahlillari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="py-2 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            onClick={handleExportFullReport}
            className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>CSV eksport</span>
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

      {/* Group Achievement Table */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span>Guruhlar kesimida o‘zlashtirish va davomat ko‘rsatkichlari</span>
          </h3>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-extrabold uppercase tracking-wider text-[11px] border-b border-slate-200">
                <th className="py-3 px-4">Guruh nomi</th>
                <th className="py-3 px-3">Mutaxassislik</th>
                <th className="py-3 px-3 text-center">Talabalar soni</th>
                <th className="py-3 px-3 text-center">O‘rtacha baho (GPA)</th>
                <th className="py-3 px-3 text-center">Davomat ko‘rsatkichi</th>
                <th className="py-3 px-4 text-center">O‘zlashtirish darajasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupStats.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-bold text-slate-900">{g.name}</td>
                  <td className="py-3 px-3 text-slate-600 font-medium">{g.specialty}</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-700">
                    {g.count} nafar
                  </td>
                  <td className="py-3 px-3 text-center font-black text-slate-900">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800">
                      {g.avgGPA === '—' ? '—' : `${g.avgGPA} / 5.0`}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-center font-bold text-blue-900">{g.avgAttDisplay}</td>
                  <td className="py-3 px-4 text-center">
                    <div className="w-full bg-slate-100 rounded-full h-2 max-w-[120px] mx-auto overflow-hidden">
                      <div
                        className="bg-emerald-600 h-2 rounded-full"
                        style={{ width: `${Math.min(100, ((Number(g.avgGPA) || 0) / 5) * 100)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subject Statistics Table */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-600" />
            <span>Fanlar kesimida baholash va yuklama hisoboti</span>
          </h3>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 font-extrabold uppercase tracking-wider text-[11px] border-b border-slate-200">
                <th className="py-3 px-4">Fan nomi</th>
                <th className="py-3 px-3">Kodi</th>
                <th className="py-3 px-3 text-center">Haftalik soat</th>
                <th className="py-3 px-3 text-center">Qo‘yilgan baholar</th>
                <th className="py-3 px-3 text-center">O‘rtacha ko‘rsatkich</th>
                <th className="py-3 px-3 text-center">A’lo baholar (5)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subjectStats.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-bold text-slate-900">{s.name}</td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                    {s.code || '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-medium text-slate-600">
                    {s.weeklyHours} soat
                  </td>
                  <td className="py-3 px-3 text-center font-bold text-slate-800">{s.count} ta</td>
                  <td className="py-3 px-3 text-center font-bold text-slate-900">
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900">
                      {s.avgGrade}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-center font-bold text-emerald-700">
                    {s.excellent} ta
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
