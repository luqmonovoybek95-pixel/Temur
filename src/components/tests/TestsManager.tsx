import React, { useState, useMemo, useEffect } from 'react';
import {
  TestItem,
  TestQuestion,
  TestResultItem,
  Subject,
  Group,
  UserRole,
  UserAccount,
  ShowToastFn,
} from '../../types';
import { CollegeDataService } from '../../services/storage';
import { getTashkentToday, getTashkentDateOffset } from '../../utils/date';
import { Modal } from '../common/Modal';
import {
  FileQuestion,
  Plus,
  Clock,
  Award,
  CheckCircle2,
  XCircle,
  Play,
  Edit2,
  Trash2,
  Search,
  Users,
  Layers,
  BookOpen,
  Calendar,
  AlertCircle,
  HelpCircle,
  ChevronRight,
} from 'lucide-react';

interface TestsManagerProps {
  role: UserRole;
  currentUser: UserAccount;
  onShowToast: ShowToastFn;
}

export const TestsManager: React.FC<TestsManagerProps> = ({
  role,
  currentUser,
  onShowToast,
}) => {
  const [tests, setTests] = useState<TestItem[]>(() => CollegeDataService.getTests());
  const [testResults, setTestResults] = useState<TestResultItem[]>(() =>
    CollegeDataService.getTestResults()
  );
  const [subjects, setSubjects] = useState<Subject[]>(() => CollegeDataService.getSubjects());
  const [groups, setGroups] = useState<Group[]>(() => CollegeDataService.getGroups());
  const [students, setStudents] = useState(() => CollegeDataService.getStudents());

  // Listen for storage events (e.g. When a new group is saved, groups list automatically updates)
  useEffect(() => {
    const handleUpdate = () => {
      setTests(CollegeDataService.getTests());
      setTestResults(CollegeDataService.getTestResults());
      setGroups(CollegeDataService.getGroups());
      setSubjects(CollegeDataService.getSubjects());
      setStudents(CollegeDataService.getStudents());
    };
    window.addEventListener('syt-storage-update', handleUpdate);
    return () => window.removeEventListener('syt-storage-update', handleUpdate);
  }, []);

  const activeStudent = useMemo(() => {
    if (role !== 'student') return undefined;
    return (
      students.find((s) => s.id === currentUser.linkedEntityId) ||
      students.find((s) => (s.login || '').toLowerCase() === (currentUser.login || '').toLowerCase())
    );
  }, [role, students, currentUser]);

  // Filter states
  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Creation / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<TestItem | null>(null);

  // Form states
  const [formTitle, setFormTitle] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formGroupId, setFormGroupId] = useState('');
  const [formDuration, setFormDuration] = useState(30);
  const [formMaxScore, setFormMaxScore] = useState(5);
  const [formPassingScore, setFormPassingScore] = useState(3);
  const [formStartDate, setFormStartDate] = useState(() => getTashkentToday());
  const [formEndDate, setFormEndDate] = useState(() => getTashkentDateOffset(7));
  const [formStatus, setFormStatus] = useState<'Faol' | 'Rejalashtirilgan' | 'Yakunlangan'>('Faol');

  // Questions within the test
  const [questions, setQuestions] = useState<TestQuestion[]>([]);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newOptionA, setNewOptionA] = useState('');
  const [newOptionB, setNewOptionB] = useState('');
  const [newOptionC, setNewOptionC] = useState('');
  const [newOptionD, setNewOptionD] = useState('');
  const [newCorrectIndex, setNewCorrectIndex] = useState(0);

  // Interactive Test Taking (for students or read-only preview for staff)
  const [activeTakingTest, setActiveTakingTest] = useState<TestItem | null>(null);
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [testCompletedResult, setTestCompletedResult] = useState<TestResultItem | null>(null);
  const [isSubmittingTest, setIsSubmittingTest] = useState(false);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number | null>(null);
  const [isSavingTest, setIsSavingTest] = useState(false);
  const [testToDelete, setTestToDelete] = useState<TestItem | null>(null);

  // Results inspection modal
  const [inspectingTestResults, setInspectingTestResults] = useState<TestItem | null>(null);

  const openAddModal = () => {
    setEditingTest(null);
    setFormTitle('');
    setFormSubjectId(subjects[0]?.id || '');
    setFormGroupId(groups[0]?.id || '');
    setFormDuration(30);
    setFormMaxScore(5);
    setFormPassingScore(3);
    setFormStartDate(getTashkentToday());
    setFormEndDate(getTashkentDateOffset(7));
    setFormStatus('Faol');
    setQuestions([]);
    setIsModalOpen(true);
  };

  const openEditModal = (test: TestItem) => {
    setEditingTest(test);
    setFormTitle(test.title);
    setFormSubjectId(test.subjectId);
    setFormGroupId(test.groupId);
    setFormDuration(test.durationMinutes);
    setFormMaxScore(test.maxScore);
    setFormPassingScore(test.passingScore);
    setFormStartDate(test.startDate);
    setFormEndDate(test.endDate);
    setFormStatus(test.status);
    setQuestions([...test.questions]);
    setIsModalOpen(true);
  };

  const handleAddQuestionToForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim() || !newOptionA.trim() || !newOptionB.trim()) {
      onShowToast('Savol matni va kamida 2 ta variant to‘ldirilishi shart', 'error');
      return;
    }

    const q: TestQuestion = {
      id: `q-${Date.now()}`,
      questionText: newQuestionText.trim(),
      options: [
        newOptionA.trim(),
        newOptionB.trim(),
        newOptionC.trim() || 'Javob berilmagan',
        newOptionD.trim() || 'Barcha javoblar to‘g‘ri',
      ],
      correctOptionIndex: newCorrectIndex,
    };

    setQuestions([...questions, q]);
    setNewQuestionText('');
    setNewOptionA('');
    setNewOptionB('');
    setNewOptionC('');
    setNewOptionD('');
    setNewCorrectIndex(0);
    onShowToast('Savol testga qo‘shildi', 'success');
  };

  const handleRemoveQuestion = (idx: number) => {
    setQuestions(questions.filter((_, i) => i !== idx));
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'student' || isSavingTest) return;

    if (!formTitle.trim()) {
      onShowToast('Test sarlavhasi kiritilishi shart', 'error');
      return;
    }

    const selectedSubj = subjects.find((s) => s.id === formSubjectId) || subjects[0];
    const selectedGrp = groups.find((g) => g.id === formGroupId) || groups[0];

    if (!selectedGrp) {
      onShowToast('Guruh tanlanmagan. Avval guruh yarating.', 'error');
      return;
    }

    if (questions.length === 0) {
      onShowToast('Testda kamida 1 ta savol bo‘lishi lozim', 'error');
      return;
    }

    const testItem: TestItem = {
      id: editingTest ? editingTest.id : `tst-${Date.now()}`,
      title: formTitle.trim(),
      subjectId: selectedSubj?.id || 'subj-1',
      subjectName: selectedSubj?.name || 'Fan',
      groupId: selectedGrp.id,
      groupName: selectedGrp.name,
      durationMinutes: Number(formDuration) || 30,
      maxScore: Number(formMaxScore) || 5,
      passingScore: Number(formPassingScore) || 3,
      startDate: formStartDate,
      endDate: formEndDate,
      status: formStatus,
      questions,
      createdAt: editingTest ? editingTest.createdAt : getTashkentToday(),
    };

    setIsSavingTest(true);
    try {
      await CollegeDataService.saveTest(testItem);
      setTests(CollegeDataService.getTests());
      setIsModalOpen(false);
      onShowToast(`"${testItem.title}" testi serverda saqlandi!`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Testni saqlashda xatolik', 'error');
    } finally {
      setIsSavingTest(false);
    }
  };

  const confirmDeleteTest = async () => {
    if (role === 'student' || !testToDelete) return;
    try {
      await CollegeDataService.deleteTest(testToDelete.id);
      setTests(CollegeDataService.getTests());
      onShowToast(`"${testToDelete.title}" testi o‘chirildi`, 'info');
      setTestToDelete(null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Testni o‘chirishda xatolik', 'error');
    }
  };

  // Student Test Submission (Server-side grading)
  const startTestTaking = (test: TestItem, existingResult?: TestResultItem) => {
    setActiveTakingTest(test);
    setUserAnswers({});
    if (existingResult) {
      setTestCompletedResult(existingResult);
      setTimeLeftSeconds(null);
    } else {
      setTestCompletedResult(null);
      setTimeLeftSeconds(role === 'student' ? (test.durationMinutes || 30) * 60 : null);
    }
  };

  const submitTestAnswers = React.useCallback(async () => {
    if (!activeTakingTest || isSubmittingTest || role !== 'student') return;
    setIsSubmittingTest(true);
    try {
      const result = await CollegeDataService.submitTestAnswers(activeTakingTest.id, userAnswers);
      setTestResults(CollegeDataService.getTestResults());
      setTestCompletedResult(result);
      setTimeLeftSeconds(null);
      onShowToast(`Test yakunlandi! Natijangiz: ${result.score} ball (${result.percentage}%)`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Test javoblarini tekshirishda xatolik', 'error');
    } finally {
      setIsSubmittingTest(false);
    }
  }, [activeTakingTest, isSubmittingTest, role, userAnswers, onShowToast]);

  // Live countdown timer when student is actively taking a test
  useEffect(() => {
    if (
      !activeTakingTest ||
      role !== 'student' ||
      testCompletedResult ||
      timeLeftSeconds === null
    ) {
      return;
    }
    if (timeLeftSeconds <= 0) {
      void submitTestAnswers();
      return;
    }
    const timer = window.setInterval(() => {
      setTimeLeftSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTakingTest, role, testCompletedResult, timeLeftSeconds, submitTestAnswers]);

  const formatCountdown = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const today = getTashkentToday();

  // Filtered tests (student strictly sees only their own group tests)
  const filteredTests = useMemo(() => {
    return tests.filter((t) => {
      if (role === 'student') {
        if (!activeStudent?.groupId || t.groupId !== activeStudent.groupId) return false;
      } else if (filterGroup !== 'all' && t.groupId !== filterGroup) {
        return false;
      }
      if (filterSubject !== 'all' && t.subjectId !== filterSubject) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.subjectName.toLowerCase().includes(q) ||
          t.groupName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tests, role, activeStudent, filterGroup, filterSubject, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 p-6 sm:p-7 rounded-2xl text-white shadow-lg border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold mb-2 border border-amber-400/30">
            <FileQuestion className="w-3.5 h-3.5" />
            <span>Testlar va Imtihonlar Markazi (HEMIS)</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Nazorat Sinovlari va Test Boshqaruvi
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Guruhlar va fanlar bo‘yicha oraliq hamda yakuniy testlarni tuzish, o‘tkazish va natijalarni nazorat qilish.
          </p>
        </div>

        {role !== 'student' && (
          <button
            onClick={openAddModal}
            className="py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi test tuzish</span>
          </button>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Jami testlar</span>
            <FileQuestion className="w-4 h-4 text-blue-900" />
          </div>
          <div className="text-2xl font-black text-slate-900">{tests.length} ta</div>
          <div className="text-[10px] text-blue-700 font-semibold mt-1">Barcha fanlar bo‘yicha</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Faol testlar</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700">
            {tests.filter((t) => t.status === 'Faol').length} ta
          </div>
          <div className="text-[10px] text-slate-500 font-medium mt-1">Topshirishga ochiq</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Topshirilgan</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-700">{testResults.length} marta</div>
          <div className="text-[10px] text-slate-500 font-medium mt-1">Talabalar natijalari</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">O‘rtacha o‘tish</span>
            <Award className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-600">
            {testResults.length > 0
              ? `${Math.round(
                  (testResults.filter((r) => r.passed).length / testResults.length) * 100
                )}%`
              : '—'}
          </div>
          <div className="text-[10px] text-slate-500 font-medium mt-1">Muvaffaqiyat ko‘rsatkichi</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Test yoki fan nomi bo‘yicha qidirish..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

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

        <div className="text-xs font-bold text-slate-500">
          Ko‘rsatilmoqda: <span className="text-blue-900 font-black">{filteredTests.length} ta test</span>
        </div>
      </div>

      {/* Tests Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredTests.map((test) => {
          const resultsForThisTest = testResults.filter((r) => r.testId === test.id);
          const hasTaken = resultsForThisTest.some(
            (r) => r.studentId === currentUser.linkedEntityId || r.studentName === currentUser.fullName
          );
          const studentResult = resultsForThisTest.find(
            (r) => r.studentId === currentUser.linkedEntityId || r.studentName === currentUser.fullName
          );

          return (
            <div
              key={test.id}
              className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-blue-300 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <span
                    className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                      test.status === 'Faol'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : test.status === 'Rejalashtirilgan'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {test.status}
                  </span>

                  {role !== 'student' && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(test)}
                        title="Testni tahrirlash"
                        className="p-1 rounded text-slate-400 hover:text-blue-900 hover:bg-slate-100"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setTestToDelete(test)}
                        title="Testni o‘chirish"
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <h3 className="font-extrabold text-slate-900 text-sm leading-snug line-clamp-2">
                  {test.title}
                </h3>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                      <span>Fan:</span>
                    </span>
                    <span className="font-bold text-slate-900">{test.subjectName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-slate-400" />
                      <span>Guruh:</span>
                    </span>
                    <span className="font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded">
                      {test.groupName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Vaqt / Savollar:</span>
                    </span>
                    <span className="font-semibold text-slate-800">
                      {test.durationMinutes} daq · {test.questions.length} ta savol
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 text-slate-400" />
                      <span>Maksimal ball:</span>
                    </span>
                    <span className="font-extrabold text-emerald-700">
                      {test.maxScore} ball (O‘tish: {test.passingScore})
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions & Result */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                {role === 'student' ? (
                  hasTaken && studentResult ? (
                    <div className="w-full flex items-center justify-between text-xs">
                      <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                        Topshirildi: {studentResult.score} / {studentResult.maxScore} ball
                      </span>
                      <button
                        onClick={() => startTestTaking(test, studentResult)}
                        className="text-xs font-bold text-blue-900 hover:underline cursor-pointer"
                      >
                        Natijani ko‘rish
                      </button>
                    </div>
                  ) : test.status === 'Faol' &&
                    (!test.startDate || today >= test.startDate) &&
                    (!test.endDate || today <= test.endDate) ? (
                    <button
                      onClick={() => startTestTaking(test)}
                      className="w-full py-2 px-3 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Testni boshlash</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400 font-medium">
                      {test.status === 'Faol' && test.endDate && today > test.endDate
                        ? 'Topshirish muddati tugagan'
                        : test.status === 'Faol' && test.startDate && today < test.startDate
                        ? `Boshlanish sanasi: ${test.startDate}`
                        : 'Hozircha faol emas'}
                    </span>
                  )
                ) : (
                  <div className="w-full flex items-center justify-between gap-2">
                    <button
                      onClick={() => setInspectingTestResults(test)}
                      className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                    >
                      Natijalar ({resultsForThisTest.length})
                    </button>
                    <button
                      onClick={() => startTestTaking(test)}
                      className="py-1.5 px-3 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                    >
                      Ko‘rish
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredTests.length === 0 && (
          <div className="col-span-full bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-2">
            <FileQuestion className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="font-bold text-slate-700 text-sm">Testlar topilmadi</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Ushbu filtr bo‘yicha testlar kiritilmagan. Yuqoridagi «Yangi test tuzish» tugmasi orqali test qo‘shishingiz mumkin.
            </p>
          </div>
        )}
      </div>

      {/* TEST YARATISH / TAHRIRLASH MODALI */}
      {isModalOpen && (
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={editingTest ? `"${editingTest.title}" testini tahrirlash` : 'Yangi test tuzish'}
        >
          <form onSubmit={handleSaveTest} className="space-y-4 text-xs max-h-[80vh] overflow-y-auto pr-1">
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                Test sarlavhasi <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Masalan: Axborot texnologiyalari — 1-Oraliq nazorat testi"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Fan
                </label>
                <select
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Guruh
                </label>
                <select
                  value={formGroupId}
                  onChange={(e) => setFormGroupId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.specialty})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Vaqti (daq)
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={formDuration}
                  onChange={(e) => setFormDuration(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Max ball
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={formMaxScore}
                  onChange={(e) => setFormMaxScore(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  O‘tish bali
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={formPassingScore}
                  onChange={(e) => setFormPassingScore(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Boshlanish sanasi
                </label>
                <input
                  type="date"
                  value={formStartDate}
                  onChange={(e) => setFormStartDate(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Tugash sanasi
                </label>
                <input
                  type="date"
                  value={formEndDate}
                  onChange={(e) => setFormEndDate(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900"
                />
              </div>
            </div>

            {/* Test Savollari Ro‘yxati */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-slate-900 text-xs">
                  Test savollari ({questions.length} ta)
                </span>
                <span className="text-[10px] text-slate-500">To‘g‘ri javobni tanlang</span>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {questions.map((q, qIdx) => (
                  <div key={q.id || qIdx} className="p-2.5 bg-white rounded-lg border border-slate-200 text-xs space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {qIdx + 1}. {q.questionText}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 pl-2">
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={optIdx}
                          className={optIdx === q.correctOptionIndex ? 'font-bold text-emerald-700' : ''}
                        >
                          {['A', 'B', 'C', 'D'][optIdx]}) {opt} {optIdx === q.correctOptionIndex && '✓'}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Yangi savol qo‘shish formasi */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <span className="text-[11px] font-bold text-blue-900 block">
                  + Yangi savol qo‘shish:
                </span>
                <input
                  type="text"
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder="Savol matnini kiriting..."
                  className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={newOptionA}
                    onChange={(e) => setNewOptionA(e.target.value)}
                    placeholder="A varianti"
                    className="p-1.5 bg-white border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionB}
                    onChange={(e) => setNewOptionB(e.target.value)}
                    placeholder="B varianti"
                    className="p-1.5 bg-white border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionC}
                    onChange={(e) => setNewOptionC(e.target.value)}
                    placeholder="C varianti"
                    className="p-1.5 bg-white border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionD}
                    onChange={(e) => setNewOptionD(e.target.value)}
                    placeholder="D varianti"
                    className="p-1.5 bg-white border border-slate-200 rounded text-xs"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">To‘g‘ri javob:</span>
                    <select
                      value={newCorrectIndex}
                      onChange={(e) => setNewCorrectIndex(Number(e.target.value))}
                      className="p-1 bg-white border border-slate-300 rounded text-xs font-bold"
                    >
                      <option value={0}>A varianti</option>
                      <option value={1}>B varianti</option>
                      <option value={2}>C varianti</option>
                      <option value={3}>D varianti</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddQuestionToForm}
                    className="py-1 px-3 bg-blue-900 hover:bg-blue-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Savolni qo‘shish
                  </button>
                </div>
              </div>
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
                disabled={isSavingTest}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-900 hover:bg-blue-800 text-white shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{isSavingTest ? 'Saqlanmoqda...' : 'Testni saqlash'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* INTERFAOL TEST TOPSHIRISH OYNASI */}
      {activeTakingTest && (
        <Modal
          isOpen={!!activeTakingTest}
          onClose={() => setActiveTakingTest(null)}
          title={`Test: ${activeTakingTest.title}`}
        >
          <div className="space-y-5 text-xs max-h-[80vh] overflow-y-auto pr-1">
            {testCompletedResult ? (
              <div className="p-6 bg-slate-50 rounded-2xl border border-slate-200 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <Award className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-slate-900">
                  {testCompletedResult.passed ? 'Tabriklaymiz, testdan o‘tdingiz!' : 'Sinov yakunlandi'}
                </h3>
                <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto text-center">
                  <div className="p-3 bg-white rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">To‘plangan ball</span>
                    <span className="text-xl font-black text-slate-900">
                      {testCompletedResult.score} / {testCompletedResult.maxScore}
                    </span>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Foiz</span>
                    <span className="text-xl font-black text-blue-900">
                      {testCompletedResult.percentage}%
                    </span>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Holat</span>
                    <span
                      className={`text-sm font-black ${
                        testCompletedResult.passed ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {testCompletedResult.passed ? 'O‘tdi' : 'Qayta topshirish'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTakingTest(null)}
                  className="py-2.5 px-6 bg-blue-900 text-white font-bold rounded-xl"
                >
                  Yopish
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-slate-600">
                  <span>
                    Fan: <b className="text-slate-900">{activeTakingTest.subjectName}</b>
                  </span>
                  {role === 'student' && timeLeftSeconds !== null ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-black text-xs ${
                        timeLeftSeconds <= 60
                          ? 'bg-rose-100 text-rose-700 animate-pulse'
                          : 'bg-blue-50 text-blue-900 border border-blue-200'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Qolgan vaqt: {formatCountdown(timeLeftSeconds)}</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                      Faqat ko‘rish rejimi ({activeTakingTest.durationMinutes} daq)
                    </span>
                  )}
                </div>

                <div className="space-y-4">
                  {activeTakingTest.questions.map((q, idx) => (
                    <div key={q.id || idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="font-extrabold text-slate-900 text-xs">
                        {idx + 1}-savol: {q.questionText}
                      </div>

                      <div className="space-y-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isCorrectPreview =
                            role !== 'student' && q.correctOptionIndex === optIdx;
                          return (
                            <label
                              key={optIdx}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs transition-colors ${
                                role !== 'student'
                                  ? isCorrectPreview
                                    ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900'
                                    : 'bg-white border-slate-200 text-slate-700'
                                  : userAnswers[idx] === optIdx
                                  ? 'bg-blue-50 border-blue-600 font-bold text-blue-950 cursor-pointer'
                                  : 'bg-white border-slate-200 hover:bg-slate-100 cursor-pointer'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`question-${idx}`}
                                disabled={role !== 'student'}
                                checked={
                                  role !== 'student'
                                    ? isCorrectPreview
                                    : userAnswers[idx] === optIdx
                                }
                                onChange={() => {
                                  if (role === 'student') {
                                    setUserAnswers({ ...userAnswers, [idx]: optIdx });
                                  }
                                }}
                                className="w-3.5 h-3.5 text-blue-900"
                              />
                              <span>
                                <b>{['A', 'B', 'C', 'D'][optIdx]})</b> {opt}
                                {isCorrectPreview && ' ✓'}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 flex items-center justify-between border-t border-slate-100">
                  {role === 'student' ? (
                    <>
                      <span className="text-[11px] text-slate-500">
                        Javob berildi: {Object.keys(userAnswers).length} / {activeTakingTest.questions.length} ta
                      </span>
                      <button
                        type="button"
                        disabled={isSubmittingTest}
                        onClick={submitTestAnswers}
                        className="py-2.5 px-6 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                      >
                        {isSubmittingTest ? 'Tekshirilmoqda...' : 'Testni yakunlash va baholash'}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-slate-500">
                        Jami savollar: {activeTakingTest.questions.length} ta
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTakingTest(null)}
                        className="py-2 px-5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
                      >
                        Yopish
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* NATIJALARNI KO‘RISH MODALI (Admin / O‘qituvchi uchun) */}
      {inspectingTestResults && (
        <Modal
          isOpen={!!inspectingTestResults}
          onClose={() => setInspectingTestResults(null)}
          title={`"${inspectingTestResults.title}" natijalari`}
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-bold text-slate-700">
                Guruh: {inspectingTestResults.groupName} · Fan: {inspectingTestResults.subjectName}
              </span>
              <span className="font-bold text-blue-900">
                Jami topshirganlar:{' '}
                {testResults.filter((r) => r.testId === inspectingTestResults.id).length} nafar
              </span>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {testResults.filter((r) => r.testId === inspectingTestResults.id).length > 0 ? (
                testResults
                  .filter((r) => r.testId === inspectingTestResults.id)
                  .map((res) => (
                    <div
                      key={res.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-extrabold text-slate-900">{res.studentName}</div>
                        <div className="text-[11px] text-slate-500">
                          Topshirdi: {res.completedAt.slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-sm text-slate-900">
                          {res.score} / {res.maxScore} ball ({res.percentage}%)
                        </div>
                        <span
                          className={`text-[10px] font-bold ${
                            res.passed ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {res.passed ? '✓ O‘tgan' : '✗ Yiqilgan'}
                        </span>
                      </div>
                    </div>
                  ))
              ) : (
                <div className="p-6 text-center text-slate-400">
                  Hozircha ushbu test bo‘yicha talabalar natijasi mavjud emas.
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingTestResults(null)}
                className="py-2 px-4 bg-slate-100 hover:bg-slate-200 font-bold rounded-xl"
              >
                Yopish
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* TESTNI O‘CHIRISHNI TASDIQLASH MODALI */}
      {testToDelete && (
        <Modal
          isOpen={!!testToDelete}
          onClose={() => setTestToDelete(null)}
          title="Testni o‘chirishni tasdiqlang"
        >
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2">
              <div className="font-bold text-sm text-rose-800">
                «{testToDelete.title}» testini o‘chirish
              </div>
              <p>Ushbu test va uning savollarini tizimdan o‘chirmoqchimisiz?</p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTestToDelete(null)}
                className="px-4 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={confirmDeleteTest}
                className="px-5 py-2 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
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
