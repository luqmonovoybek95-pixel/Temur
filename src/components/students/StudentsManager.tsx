import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { Student, Group, Teacher, UserAccount, GradeRecord, AttendanceRecord, GeneratedCredential, ShowToastFn } from '../../types';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday } from '../../utils/date';
import { Modal } from '../common/Modal';
import { CredentialPrintModal } from '../common/CredentialPrintModal';
import {
  GraduationCap,
  Plus,
  Search,
  Upload,
  Download,
  Edit2,
  Trash2,
  Users,
  Layers,
  Briefcase,
  UserCheck,
  UserPlus,
  ShieldCheck,
  Phone,
  CheckCircle2,
  KeyRound,
  FileSpreadsheet,
} from 'lucide-react';

interface StudentsManagerProps {
  onShowToast: ShowToastFn;
}

interface ExcelStudentPreviewRow {
  fullName: string;
  groupName: string;
  phone: string;
  login?: string;
}

export const StudentsManager: React.FC<StudentsManagerProps> = ({ onShowToast }) => {
  const [students, setStudents] = useState<Student[]>(() => CollegeDataService.getStudents());
  const [groups, setGroups] = useState<Group[]>(() => CollegeDataService.getGroups());
  const [teachers, setTeachers] = useState<Teacher[]>(() => CollegeDataService.getTeachers());
  const [users, setUsers] = useState<UserAccount[]>(() => CollegeDataService.getUsers());
  const [grades, setGrades] = useState<GradeRecord[]>(() => CollegeDataService.getGrades());
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => CollegeDataService.getAttendance());

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('all');

  // Add / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formData, setFormData] = useState<Partial<Student>>({
    fullName: '',
    groupId: groups[0]?.id || '',
    login: '',
    phone: '',
    status: 'Faol',
  });
  const [studentPassword, setStudentPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Quick group creation from inside student modal
  const [isQuickGroupOpen, setIsQuickGroupOpen] = useState(false);
  const [quickGroupName, setQuickGroupName] = useState('');
  const [quickGroupSpecialty, setQuickGroupSpecialty] = useState('Yurisprudensiya');
  const [quickGroupCourse, setQuickGroupCourse] = useState(1);

  // Delete Modal
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);

  // Excel Import & Printable Credentials
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<ExcelStudentPreviewRow[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [generatedCredentials, setGeneratedCredentials] = useState<GeneratedCredential[]>([]);
  const [isCredentialModalOpen, setIsCredentialModalOpen] = useState(false);

  useEffect(() => {
    const handleUpdate = () => {
      setStudents(CollegeDataService.getStudents());
      setGroups(CollegeDataService.getGroups());
      setTeachers(CollegeDataService.getTeachers());
      setUsers(CollegeDataService.getUsers());
      setGrades(CollegeDataService.getGrades());
      setAttendance(CollegeDataService.getAttendance());
    };
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const gradedStudentIds = useMemo(() => new Set(grades.map((g) => g.studentId)), [grades]);
  const attendedStudentIds = useMemo(() => new Set(attendance.map((a) => a.studentId)), [attendance]);
  const findLinkedUser = (s: Student) =>
    users.find(
      (u) =>
        u.linkedEntityId === s.id ||
        u.id === `usr-${s.id}` ||
        (s.login && (u.login || '').toLowerCase() === s.login.toLowerCase())
    );

  // Helper: map student to their group object
  const getStudentGroup = (groupId: string): Group | undefined => {
    return groups.find((g) => g.id === groupId);
  };

  // 31. STATISTIKA HAQIQIY MA'LUMOTLAR BAZASIDAN HISOBLANADI
  const stats = useMemo(() => {
    const totalStudents = students.length;

    const count1 = students.filter((s) => {
      const g = getStudentGroup(s.groupId);
      return g?.courseYear === 1;
    }).length;

    const count2 = students.filter((s) => {
      const g = getStudentGroup(s.groupId);
      return g?.courseYear === 2;
    }).length;

    const count3 = students.filter((s) => {
      const g = getStudentGroup(s.groupId);
      return g?.courseYear === 3;
    }).length;

    const count4 = students.filter((s) => {
      const g = getStudentGroup(s.groupId);
      return g?.courseYear === 4;
    }).length;

    return {
      totalStudents,
      count1,
      count2,
      count3,
      count4,
      totalTeachers: teachers.length,
      totalGroups: groups.length,
    };
  }, [students, groups, teachers]);

  // 31. KURS VA GURUH FILTRLARI
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const g = getStudentGroup(s.groupId);
      const course = g?.courseYear || 1;

      // Course filter
      if (selectedCourseFilter !== 'all' && course !== selectedCourseFilter) {
        return false;
      }

      // Group filter
      if (selectedGroupFilter !== 'all' && s.groupId !== selectedGroupFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const curatorName = g?.curatorName || '';
        return (
          s.fullName.toLowerCase().includes(q) ||
          (s.login || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.groupName && s.groupName.toLowerCase().includes(q)) ||
          curatorName.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [students, groups, selectedCourseFilter, selectedGroupFilter, searchQuery]);

  const openAddModal = () => {
    setEditingStudent(null);
    setFormData({
      fullName: '',
      groupId: groups[0]?.id || '',
      login: '',
      phone: '+998 ',
      status: 'Faol',
    });
    setStudentPassword('');
    setIsModalOpen(true);
  };

  const openEditModal = (s: Student) => {
    setEditingStudent(s);
    setFormData(s);
    setStudentPassword('');
    setIsModalOpen(true);
  };

  const generateLoginFromName = (name: string): string => {
    return name
      .toLowerCase()
      .trim()
      .replace(/['`ʻ’]/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .slice(0, 2)
      .join('_')
      .slice(0, 20);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName || !formData.login) {
      onShowToast('F.I.Sh va login kiritilishi shart', 'error');
      return;
    }

    const cleanLogin = formData.login.trim().toLowerCase();
    const allUsers = CollegeDataService.getUsers();
    const allStudents = CollegeDataService.getStudents();
    const allTeachers = CollegeDataService.getTeachers();

    const isLoginTaken =
      allStudents.some(
        (s) => (s.login || '').toLowerCase() === cleanLogin && (!editingStudent || s.id !== editingStudent.id)
      ) ||
      allTeachers.some((t) => (t.login || '').toLowerCase() === cleanLogin) ||
      allUsers.some(
        (u) =>
          (u.login || '').toLowerCase() === cleanLogin &&
          (!editingStudent || (u.linkedEntityId !== editingStudent.id && u.id !== `usr-${editingStudent.id}`))
      );

    if (isLoginTaken) {
      onShowToast(
        `"${cleanLogin}" logini tizimda allaqachon mavjud! Iltimos, boshqa login kiriting.`,
        'error'
      );
      return;
    }

    const groupObj = groups.find((g) => g.id === formData.groupId) || groups[0];
    if (!groupObj) {
      onShowToast('Talaba biriktirilishi uchun kamida bitta guruh mavjud bo‘lishi shart', 'error');
      return;
    }

    setIsSaving(true);

    try {
      const payload: Student & { password?: string } = editingStudent
        ? {
            ...editingStudent,
            fullName: formData.fullName.trim(),
            groupId: groupObj.id,
            groupName: groupObj.name,
            login: cleanLogin,
            phone: formData.phone?.trim() || '—',
            status: (formData.status as Student['status']) || 'Faol',
          }
        : {
            id: `std-${Date.now()}`,
            fullName: formData.fullName.trim(),
            groupId: groupObj.id,
            groupName: groupObj.name,
            login: cleanLogin,
            phone: formData.phone?.trim() || '—',
            status: (formData.status as Student['status']) || 'Faol',
            averageGrade: 0,
            attendancePercent: 0,
            createdAt: getTashkentToday(),
          };

      if (studentPassword.trim()) {
        payload.password = studentPassword.trim();
      }

      const res = await CollegeDataService.saveStudent(payload);
      setStudents(CollegeDataService.getStudents());
      setIsModalOpen(false);

      if (res.generatedCredential) {
        setGeneratedCredentials([res.generatedCredential]);
        setIsCredentialModalOpen(true);
      }

      onShowToast(
        editingStudent
          ? `"${payload.fullName}" ma’lumotlari saqlandi`
          : `"${payload.fullName}" ${groupObj.name}ga qo‘shildi va serverda saqlandi`,
        'success'
      );
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Talabani saqlashda xatolik yuz berdi', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetPassword = async (student: Student) => {
    const linked = findLinkedUser(student);
    if (!linked) {
      onShowToast('Ushbu talaba uchun foydalanuvchi hisobi topilmadi', 'error');
      return;
    }
    try {
      const cred = await CollegeDataService.resetUserPassword(linked.id);
      setGeneratedCredentials([cred]);
      setIsCredentialModalOpen(true);
      onShowToast(`"${student.fullName}" uchun yangi vaqtinchalik parol yaratildi`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Parolni yangilashda xatolik', 'error');
    }
  };

  const handleCreateAccount = async (student: Student) => {
    try {
      const cred = await CollegeDataService.createRosterAccount('student', student.id);
      setGeneratedCredentials([cred]);
      setIsCredentialModalOpen(true);
      onShowToast(`"${student.fullName}" uchun tizim hisobi ochildi`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Hisob ochishda xatolik', 'error');
    }
  };

  const handleCreateQuickGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = quickGroupName.trim();
    if (!name) {
      onShowToast('Guruh nomini kiriting', 'error');
      return;
    }

    const newGroup: Group = {
      id: `grp-${Date.now()}`,
      name,
      specialty: quickGroupSpecialty.trim() || 'Yurisprudensiya',
      courseYear: quickGroupCourse,
      academicYear: '2026-2027',
      semester: 1,
      studentCount: 0,
      curatorName: 'Sinf kuratori hali tayinlanmagan',
    };

    try {
      await CollegeDataService.saveGroup(newGroup);
      setGroups(CollegeDataService.getGroups());
      setFormData((prev) => ({ ...prev, groupId: newGroup.id }));
      setIsQuickGroupOpen(false);
      setQuickGroupName('');
      onShowToast(`"${newGroup.name}" guruhi muvaffaqiyatli yaratildi va saqlandi`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Guruh yaratishda xatolik', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!studentToDelete) return;
    try {
      await CollegeDataService.deleteStudent(studentToDelete.id);
      setStudents(CollegeDataService.getStudents());
      onShowToast(`"${studentToDelete.fullName}" talaba o‘chirildi`, 'info');
      setStudentToDelete(null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'O‘chirishda xatolik yuz berdi', 'error');
    }
  };

  // Excel (.xlsx / .xls / .csv) Import File Handler
  const handleSelectExcelFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isCsv = file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.txt');
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        let workbook: XLSX.WorkBook;
        if (isCsv) {
          const text = new TextDecoder('utf-8').decode(data);
          const firstLine = text.split(/\r?\n/)[0] || '';
          const semiCount = (firstLine.match(/;/g) || []).length;
          const commaCount = (firstLine.match(/,/g) || []).length;
          workbook = XLSX.read(text, {
            type: 'string',
            FS: semiCount > commaCount ? ';' : ',',
          });
        } else {
          workbook = XLSX.read(data, { type: 'array' });
        }
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' });

        const parsed: ExcelStudentPreviewRow[] = [];
        for (const r of jsonRows) {
          const keys = Object.keys(r);
          const getVal = (candidates: string[]) => {
            const matchKey = keys.find((k) =>
              candidates.some((c) => k.toLowerCase().includes(c))
            );
            return matchKey ? String(r[matchKey]).trim() : '';
          };
          const fullName = getVal(['f.i.sh', 'fish', 'ism', 'name', 'talaba', 'o‘quvchi', "o'quvchi"]);
          const groupName = getVal(['guruh', 'group']) || groups[0]?.name || '';
          const phone = getVal(['tel', 'phone', 'raqam']) || '+998 ';
          const login = getVal(['login', 'user']);

          if (fullName) {
            parsed.push({ fullName, groupName, phone, ...(login ? { login } : {}) });
          }
        }

        if (parsed.length === 0) {
          onShowToast('Faylda mos keluvchi talaba qatorlari topilmadi (F.I.Sh ustuni majburiy)', 'error');
          return;
        }
        setImportRows(parsed);
      } catch {
        onShowToast('Excel faylini o‘qishda xatolik yuz berdi', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadSampleExcel = () => {
    const sample = [
      {
        'F.I.Sh': 'Karimov Sardorbek Akmalovich',
        Guruh: groups[0]?.name || '1-guruh',
        Telefon: '+998 90 123 45 67',
        Login: 'sardor_karimov',
      },
      {
        'F.I.Sh': 'Toshmatova Madina Ilhomovna',
        Guruh: groups[0]?.name || '1-guruh',
        Telefon: '+998 91 234 56 78',
        Login: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    ws['!cols'] = [{ wch: 32 }, { wch: 16 }, { wch: 18 }, { wch: 20 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Namuna');
    XLSX.writeFile(wb, 'talabalar-import-namuna.xlsx');
  };

  const handleConfirmExcelImport = async () => {
    if (importRows.length === 0) return;
    setIsImporting(true);
    try {
      const res = await CollegeDataService.importStudentsExcel(importRows);
      setStudents(CollegeDataService.getStudents());
      setIsImportModalOpen(false);
      setImportRows([]);
      onShowToast(`${res.data.length} ta talaba Excel’dan muvaffaqiyatli yuklandi!`, 'success');
      if (res.credentials && res.credentials.length > 0) {
        setGeneratedCredentials(res.credentials);
        setIsCredentialModalOpen(true);
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Excel importda xatolik yuz berdi', 'error');
    } finally {
      setIsImporting(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredStudents.map((s, idx) => {
      const g = getStudentGroup(s.groupId);
      const hasGrade = gradedStudentIds.has(s.id) || s.averageGrade > 0;
      const hasAtt = attendedStudentIds.has(s.id);
      return {
        '№': idx + 1,
        'F.I.Sh': s.fullName,
        Guruh: s.groupName,
        Kurs: `${g?.courseYear || 1}-kurs`,
        'Sinf kuratori': g?.curatorName || 'Tayinlanmagan',
        Login: s.login,
        Telefon: s.phone,
        Holat: s.status,
        'O‘rtacha baho': hasGrade ? s.averageGrade : '—',
        'Davomat %': hasAtt ? `${s.attendancePercent}%` : '—',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 30 },
      { wch: 14 },
      { wch: 10 },
      { wch: 24 },
      { wch: 18 },
      { wch: 16 },
      { wch: 12 },
      { wch: 14 },
      { wch: 12 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Talabalar');
    XLSX.writeFile(wb, `texnikum-talabalari-${getTashkentToday()}.xlsx`);
    onShowToast('Talabalar ro‘yxati Excel formatida yuklab olindi', 'success');
  };

  return (
    <div className="space-y-6">
      {/* 31. Header Banner */}
      <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 p-6 sm:p-7 rounded-2xl text-white shadow-lg border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-bold mb-2 border border-blue-400/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Paneli · Talabalar boshqaruvi</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Texnikum O‘quvchilari
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Barcha bosqich va mutaxassisliklar bo‘yicha talabalar kontingenti, guruhlari, sinf kuratorlari va hisoblari.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Yangi talaba qo‘shish</span>
        </button>
      </div>

      {/* 31. KPI STATISTIKA KARTALARI (HAQIQIY MA'LUMOTLAR BAZASIDAN) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {/* Jami o'quvchilar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>Jami o‘quvchilar</span>
            <Users className="w-3.5 h-3.5 text-blue-900" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.totalStudents}</div>
          <div className="text-[10px] text-blue-700 font-semibold mt-0.5">Faol talabalar</div>
        </div>

        {/* 1-kurs */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>1-kurs</span>
            <GraduationCap className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.count1}</div>
          <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">1-bosqich talabalari</div>
        </div>

        {/* 2-kurs */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>2-kurs</span>
            <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.count2}</div>
          <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">2-bosqich talabalari</div>
        </div>

        {/* 3-kurs */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>3-kurs</span>
            <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.count3}</div>
          <div className="text-[10px] text-amber-700 font-semibold mt-0.5">3-bosqich talabalari</div>
        </div>

        {/* 4-kurs (agar mavjud bo'lsa) */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>4-kurs</span>
            <GraduationCap className="w-3.5 h-3.5 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.count4}</div>
          <div className="text-[10px] text-purple-700 font-semibold mt-0.5">4-bosqich talabalari</div>
        </div>

        {/* Jami ustozlar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>Jami ustozlar</span>
            <Briefcase className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.totalTeachers}</div>
          <div className="text-[10px] text-rose-700 font-semibold mt-0.5">Pedagogik tarkib</div>
        </div>

        {/* Jami guruhlar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center justify-between">
            <span>Jami guruhlar</span>
            <Layers className="w-3.5 h-3.5 text-cyan-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{stats.totalGroups}</div>
          <div className="text-[10px] text-cyan-700 font-semibold mt-0.5">Akademik guruhlar</div>
        </div>
      </div>

      {/* 31. KURSLAR BO‘YICHA TUGMALAR VA QIDIRUV FORMASI */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Kurs tugmalari: “Barchasi”, “1-kurs”, “2-kurs”, “3-kurs”, “4-kurs” */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-500 mr-1 hidden sm:inline">Kurs:</span>
            <button
              onClick={() => setSelectedCourseFilter('all')}
              className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedCourseFilter === 'all'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Barchasi ({stats.totalStudents})
            </button>
            <button
              onClick={() => setSelectedCourseFilter(1)}
              className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedCourseFilter === 1
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              1-kurs ({stats.count1})
            </button>
            <button
              onClick={() => setSelectedCourseFilter(2)}
              className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedCourseFilter === 2
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              2-kurs ({stats.count2})
            </button>
            <button
              onClick={() => setSelectedCourseFilter(3)}
              className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedCourseFilter === 3
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              3-kurs ({stats.count3})
            </button>
            <button
              onClick={() => setSelectedCourseFilter(4)}
              className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedCourseFilter === 4
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              4-kurs ({stats.count4})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setImportRows([]);
                setIsImportModalOpen(true);
              }}
              className="py-1.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Excel (.xlsx) orqali yuklash"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Excel import</span>
            </button>

            <button
              onClick={handleExportExcel}
              className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Excel eksport"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel eksport</span>
            </button>
          </div>
        </div>

        {/* Search and Group Selector */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ism-familiya, login, guruh yoki kurator bo‘yicha qidiruv..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={selectedGroupFilter}
            onChange={(e) => setSelectedGroupFilter(e.target.value)}
            className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">Barcha guruhlar ({groups.length})</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} — {g.courseYear}-kurs ({students.filter((s) => s.groupId === g.id).length} nafar)
              </option>
            ))}
          </select>

          <span className="text-xs font-bold text-slate-500 ml-auto">
            Topildi: <span className="text-blue-900 font-extrabold">{filteredStudents.length} nafar</span>
          </span>
        </div>
      </div>

      {/* 31. O‘QUVCHILAR JADVALI (DESKTOP) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                <th className="py-3 px-3.5 text-center w-12">№</th>
                <th className="py-3 px-4">Ism-Familiyasi</th>
                <th className="py-3 px-3.5">Tizim logini</th>
                <th className="py-3 px-3">Kursi</th>
                <th className="py-3 px-3.5">Guruhi & Mutaxassislik</th>
                <th className="py-3 px-3.5">Sinf kuratori</th>
                <th className="py-3 px-3 text-center">GPA</th>
                <th className="py-3 px-3 text-center">Davomat</th>
                <th className="py-3 px-3 text-center">Holati</th>
                <th className="py-3 px-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Mos keluvchi talabalar topilmadi
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s, idx) => {
                  const grp = getStudentGroup(s.groupId);
                  const courseYear = grp?.courseYear || 1;
                  const curatorName = grp?.curatorName || 'Sinf kuratori hali tayinlanmagan';
                  const hasGrade = gradedStudentIds.has(s.id) || s.averageGrade > 0;
                  const hasAtt = attendedStudentIds.has(s.id);
                  const linkedUser = findLinkedUser(s);

                  return (
                    <tr key={s.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3 px-3.5 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900">{s.fullName}</div>
                        <div className="text-[11px] text-slate-400">{s.phone}</div>
                      </td>

                      <td className="py-3 px-3.5">
                        <span className="font-mono font-bold bg-slate-100 text-blue-900 px-2 py-0.5 rounded text-[11px]">
                          {s.login}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span className="font-extrabold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                          {courseYear}-kurs
                        </span>
                      </td>

                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900">{s.groupName}</div>
                        <div className="text-[11px] text-slate-500">{grp?.specialty || 'Yurisprudensiya'}</div>
                      </td>

                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-1 font-semibold text-slate-800">
                          <UserCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="line-clamp-1">{curatorName}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span className="font-extrabold text-slate-900">
                          {hasGrade ? s.averageGrade : '—'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span className="font-bold text-emerald-700">
                          {hasAtt ? `${s.attendancePercent}%` : '—'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-block ${
                            s.status === 'Faol'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {linkedUser ? (
                            <button
                              type="button"
                              onClick={() => handleResetPassword(s)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                              title="Vaqtinchalik parolni yangilash"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCreateAccount(s)}
                              className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                              title="Tizim hisobi ochish"
                            >
                              <UserPlus className="w-3 h-3" />
                              <span>Hisob ochish</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            title="Tahrirlash"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudentToDelete(s)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 31. O‘QUVCHILAR MOBIL KARTALARI (SMARTFON) */}
      <div className="block md:hidden space-y-3">
        {filteredStudents.length === 0 ? (
          <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-400">
            Mos keluvchi talabalar topilmadi.
          </div>
        ) : (
          filteredStudents.map((s, idx) => {
            const grp = getStudentGroup(s.groupId);
            const courseYear = grp?.courseYear || 1;
            const curatorName = grp?.curatorName || 'Sinf kuratori hali tayinlanmagan';
            const hasGrade = gradedStudentIds.has(s.id) || s.averageGrade > 0;
            const hasAtt = attendedStudentIds.has(s.id);
            const linkedUser = findLinkedUser(s);

            return (
              <div
                key={s.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 flex-1">
                    <span className="w-7 h-7 rounded-lg bg-blue-900 text-white font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900 leading-snug">
                        {s.fullName}
                      </h4>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1 flex-wrap">
                        <span className="font-mono font-bold bg-slate-100 text-blue-900 px-1.5 py-0.5 rounded">
                          {s.login}
                        </span>
                        <span>·</span>
                        <span className="font-bold text-slate-700">{courseYear}-kurs</span>
                        <span>·</span>
                        <span className="font-bold text-slate-700">{s.groupName}</span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      s.status === 'Faol'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <UserCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span className="font-bold">Kurator:</span>
                    <span className="line-clamp-1">{curatorName}</span>
                  </div>

                  {s.phone && s.phone !== '—' && (
                    <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                      <Phone className="w-3 h-3" />
                      <span>{s.phone}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-3">
                    <span className="text-slate-600">
                      GPA: <b className="text-slate-900">{hasGrade ? s.averageGrade : '—'}</b>
                    </span>
                    <span className="text-emerald-700 font-bold">
                      Davomat: {hasAtt ? `${s.attendancePercent}%` : '—'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {linkedUser ? (
                      <button
                        type="button"
                        onClick={() => handleResetPassword(s)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                        title="Parolni yangilash"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCreateAccount(s)}
                        className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1"
                        title="Hisob ochish"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>Hisob ochish</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50"
                      title="Tahrirlash"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentToDelete(s)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* TALABA QO‘SHISH / TAHRIRLASH MODALI */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingStudent ? 'Talaba ma’lumotlarini tahrirlash' : 'Yangi talaba qo‘shish'}
        >
          <form onSubmit={handleSave} className="space-y-4 text-xs pb-1">
            {/* F.I.SH */}
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                F.I.SH (To‘liq ism-sharif) <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => {
                  const val = e.target.value;
                  const updates: Partial<Student> = { fullName: val };
                  if (!editingStudent && (!formData.login || formData.login === generateLoginFromName(formData.fullName || ''))) {
                    updates.login = generateLoginFromName(val);
                  }
                  setFormData({ ...formData, ...updates });
                }}
                placeholder="Masalan: Akbarov Jasur Bobirovich"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>

            {/* Guruh va Kurs biriktirish */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-700 uppercase tracking-wider">
                    Guruh <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsQuickGroupOpen(true)}
                    className="text-[11px] font-bold text-blue-800 hover:text-blue-900 hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Guruh ochish</span>
                  </button>
                </div>
                <select
                  value={formData.groupId}
                  onChange={(e) => setFormData({ ...formData, groupId: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} — {g.courseYear}-kurs ({g.specialty})
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Admin yaratgan haqiqiy guruhlar ro‘yxati
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Akkaunt holati
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Faol">Faol</option>
                  <option value="Akademik ta'til">Akademik ta’til</option>
                  <option value="Chetlashtirilgan">Chetlashtirilgan</option>
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  O‘quv jarayonidagi holati
                </span>
              </div>
            </div>

            {/* Login va Parol */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-700 uppercase tracking-wider">
                    Tizim logini <span className="text-rose-600">*</span>
                  </label>
                  {formData.fullName && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          login: generateLoginFromName(formData.fullName || ''),
                        })
                      }
                      className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      Login yaratish
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={formData.login}
                  onChange={(e) => setFormData({ ...formData, login: e.target.value })}
                  placeholder="jasur_akbarov"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Takrorlanmaydigan unikal login
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {editingStudent ? 'Yangi parol (ixtiyoriy)' : 'Boshlang‘ich parol (ixtiyoriy)'}
                </label>
                <input
                  type="text"
                  value={studentPassword}
                  onChange={(e) => setStudentPassword(e.target.value)}
                  placeholder="Bo‘sh qolsa tasodifiy parol beriladi"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {editingStudent
                    ? 'O‘zgartirmaslik uchun bo‘sh qoldiring'
                    : 'Birinchi kirishda almashtirish majburiy bo‘ladi'}
                </span>
              </div>
            </div>

            {/* Telefon raqami */}
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Telefon raqami
              </label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+998 90 123 45 67"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* Buttons: Saqlash va Orqaga */}
            <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Orqaga
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-xl font-black bg-blue-900 hover:bg-blue-800 text-white shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{isSaving ? 'Saqlanmoqda...' : 'Saqlash'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* QUICK GURUH YARATISH MODALI */}
      {isQuickGroupOpen && (
        <Modal
          isOpen={isQuickGroupOpen}
          onClose={() => setIsQuickGroupOpen(false)}
          title="Yangi guruh yaratish (Tezkor)"
        >
          <form onSubmit={handleCreateQuickGroup} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Guruh nomi <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={quickGroupName}
                onChange={(e) => setQuickGroupName(e.target.value)}
                placeholder="Masalan: 1-guruh yoki 2-guruh"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Kursi
                </label>
                <select
                  value={quickGroupCourse}
                  onChange={(e) => setQuickGroupCourse(Number(e.target.value))}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={1}>1-kurs</option>
                  <option value={2}>2-kurs</option>
                  <option value={3}>3-kurs</option>
                  <option value={4}>4-kurs</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Mutaxassislik
                </label>
                <input
                  type="text"
                  value={quickGroupSpecialty}
                  onChange={(e) => setQuickGroupSpecialty(e.target.value)}
                  placeholder="Kompyuter tarmoqlari va IT"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsQuickGroupOpen(false)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Orqaga
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl font-black bg-blue-900 hover:bg-blue-800 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Guruhni saqlash</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* EXCEL IMPORT MODALI */}
      {isImportModalOpen && (
        <Modal
          isOpen={isImportModalOpen}
          onClose={() => !isImporting && setIsImportModalOpen(false)}
          title="O‘quvchilarni Excel fayldan import qilish"
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-950 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold">Ustunlar: F.I.Sh | Guruh | Telefon | Login (ixtiyoriy)</span>
                <button
                  type="button"
                  onClick={handleDownloadSampleExcel}
                  className="px-3 py-1.5 rounded-lg bg-white border border-blue-300 text-blue-900 font-bold hover:bg-blue-100 flex items-center gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Namuna fayl (.xlsx)</span>
                </button>
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleSelectExcelFile}
                className="w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-900 file:text-white hover:file:bg-blue-800 cursor-pointer"
              />
            </div>

            {importRows.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[11px] font-bold text-slate-700 border-b border-slate-200">
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">F.I.Sh</th>
                      <th className="py-2 px-3">Guruh</th>
                      <th className="py-2 px-3">Telefon</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-3 text-slate-400 font-bold">{idx + 1}</td>
                        <td className="py-1.5 px-3 font-bold text-slate-900">{row.fullName}</td>
                        <td className="py-1.5 px-3 text-slate-700">{row.groupName}</td>
                        <td className="py-1.5 px-3 text-slate-500">{row.phone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isImporting || importRows.length === 0}
                onClick={handleConfirmExcelImport}
                className="px-5 py-2 rounded-xl font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isImporting
                  ? 'Yuklanmoqda...'
                  : `${importRows.length} ta talabani import qilish`}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* TALABANI O‘CHIRISHNI TASDIQLASH MODALI */}
      {studentToDelete && (
        <Modal
          isOpen={!!studentToDelete}
          onClose={() => setStudentToDelete(null)}
          title="Talabani ro‘yxatdan o‘chirish"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-rose-800">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>«{studentToDelete.fullName}» talabani o‘chirish</span>
              </div>
              <p>
                Haqiqatan ham ushbu talabani ro‘yxatdan butunlay o‘chirmoqchimisiz? Guruh: <b>{studentToDelete.groupName}</b>, Login: <b>{studentToDelete.login}</b>.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStudentToDelete(null)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-5 py-2 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ha, o‘chirish</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* LOGIN VA VAQTINCHALIK PAROLLAR RO'YXATI (CHOP ETISH / EXCEL) */}
      <CredentialPrintModal
        isOpen={isCredentialModalOpen}
        onClose={() => setIsCredentialModalOpen(false)}
        credentials={generatedCredentials}
        collegeName={CollegeDataService.getSettings().collegeName}
        logoUrl={CollegeDataService.getLogoUrl()}
      />
    </div>
  );
};
