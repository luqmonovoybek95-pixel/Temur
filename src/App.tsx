import React, { useState, useEffect, useMemo, useCallback, Component, ErrorInfo, ReactNode } from 'react';
import { Lock, KeyRound, AlertTriangle, RefreshCw } from 'lucide-react';
import { UserAccount, Group } from './types';
import { CollegeDataService } from './services/storage';
import { apiFetch } from './services/api';
import { updateBrowserFavicon } from './utils/favicon';
import { LoginView } from './components/auth/LoginView';
import { Navbar } from './components/layout/Navbar';
import { Sidebar, NavTabId } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { OfflineBanner } from './components/common/OfflineBanner';
import { ToastContainer, ToastMessage, Modal } from './components/common/Modal';

// Views
import { AdminDashboard } from './components/dashboard/AdminDashboard';
import { TeacherDashboard } from './components/dashboard/TeacherDashboard';
import { StudentDashboard } from './components/dashboard/StudentDashboard';
import { TimetableTable } from './components/timetable/TimetableTable';
import { ElectronicJournal } from './components/journal/ElectronicJournal';
import { AttendanceView } from './components/attendance/AttendanceView';
import { GradesView } from './components/grades/GradesView';
import { HomeworkView } from './components/homework/HomeworkView';
import { StudentsManager } from './components/students/StudentsManager';
import { TeachersManager } from './components/teachers/TeachersManager';
import { GroupsManager } from './components/groups/GroupsManager';
import { GroupDetailView } from './components/groups/GroupDetailView';
import { CuratorWorkspace } from './components/curator/CuratorWorkspace';
import { StudentProfileView } from './components/student/StudentProfileView';
import { ImportantDatesCalendar } from './components/calendar/ImportantDatesCalendar';
import { TestsManager } from './components/tests/TestsManager';
import { SubjectsManager } from './components/subjects/SubjectsManager';
import { AnnouncementsView } from './components/announcements/AnnouncementsView';
import { ReportsView } from './components/reports/ReportsView';
import { UsersView } from './components/users/UsersView';
import { SettingsView } from './components/settings/SettingsView';
import { MaterialsManager } from './components/materials/MaterialsManager';

declare global {
  interface Window {
    __sytGoBack?: () => boolean;
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Kutilmagan interfeys xatoligi' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[UI ERROR BOUNDARY]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-black">Sahifani yuklashda xatolik yuz berdi</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {this.state.message || 'Iltimos, sahifani qayta yuklang.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Sahifani yangilash</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() =>
    CollegeDataService.getCurrentUser()
  );
  const [isBooting, setIsBooting] = useState(true);
  const [currentTab, setCurrentTab] = useState<NavTabId>('dashboard');
  const [selectedGroupForDetail, setSelectedGroupForDetail] = useState<Group | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [syncVersion, setSyncVersion] = useState(0);

  // Forced password change on first login
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [passError, setPassError] = useState('');
  const [isUpdatingPass, setIsUpdatingPass] = useState(false);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = 'toast-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5);
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Initial server session verification (httpOnly cookie)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{
          authenticated: boolean;
          user: UserAccount;
        }>('/api/auth/me');
        if (!active) return;
        if (res.authenticated && res.user) {
          CollegeDataService.setCurrentUser(res.user);
          setCurrentUser(res.user);
          await CollegeDataService.syncFromServer();
          CollegeDataService.startAutoSync();
        }
      } catch {
        // Not logged in or offline
      } finally {
        if (active) setIsBooting(false);
      }
    })();

    return () => {
      active = false;
      CollegeDataService.stopAutoSync();
    };
  }, []);

  // Listen to storage sync, auth expiration, and API mutation errors
  useEffect(() => {
    const handleUpdate = () => {
      const u = CollegeDataService.getCurrentUser();
      setCurrentUser(u);
      setSyncVersion((v) => v + 1);
    };
    const handleAuthExpired = () => {
      CollegeDataService.setCurrentUser(null);
      setCurrentUser(null);
      showToast('Sessiya muddati tugadi. Qayta tizimga kiring.', 'error');
    };
    const handleApiError = (e: Event) => {
      const msg = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (msg) showToast(msg, 'error');
    };

    window.addEventListener('syt-storage-update', handleUpdate);
    window.addEventListener('syt-auth-expired', handleAuthExpired);
    window.addEventListener('syt-api-error', handleApiError);
    return () => {
      window.removeEventListener('syt-storage-update', handleUpdate);
      window.removeEventListener('syt-auth-expired', handleAuthExpired);
      window.removeEventListener('syt-api-error', handleApiError);
    };
  }, [showToast]);

  // Dynamic canonical & OpenGraph URL resolution
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    if (!origin.startsWith('http')) return;
    const canonicalUrl = `${origin}${window.location.pathname}`;

    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;
  }, []);

  // Sync dynamic browser favicon whenever college logo version changes
  useEffect(() => {
    if (currentUser) {
      updateBrowserFavicon(CollegeDataService.getLogoUrl());
    }
  }, [currentUser, syncVersion]);

  const handleLoginSuccess = (user: UserAccount) => {
    setCurrentUser(user);
    setCurrentTab('dashboard');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    showToast(`Xush kelibsiz, ${user.fullName}!`, 'success');
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    CollegeDataService.setCurrentUser(null);
    setCurrentUser(null);
    setCurrentTab('dashboard');
    showToast('Tizimdan muvaffaqiyatli chiqildi', 'info');
  };

  // Role Access Guard
  const handleSelectTab = useCallback(
    (tab: NavTabId) => {
      if (!currentUser) return;

      if (currentUser.role === 'student') {
        const allowedForStudent: NavTabId[] = [
          'dashboard',
          'profile',
          'group_detail',
          'timetable',
          'journal',
          'grades',
          'tests',
          'attendance',
          'homework',
          'materials',
          'dates',
          'announcements',
        ];
        if (!allowedForStudent.includes(tab)) {
          showToast('Ushbu bo‘lim faqat o‘qituvchi va ma’muriyat uchun ruxsat etilgan', 'error');
          return;
        }
      }

      if (currentUser.role === 'teacher') {
        const restrictedForTeacher: NavTabId[] = [
          'students',
          'teachers',
          'users',
          'settings',
          'reports',
        ];
        if (restrictedForTeacher.includes(tab)) {
          showToast('Ushbu bo‘limga kirish faqat administrator uchun ochiq', 'error');
          return;
        }
      }

      setCurrentTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [currentUser, showToast]
  );

  // Hardware Back Button Bridge
  useEffect(() => {
    window.__sytGoBack = () => {
      if (isMobileSidebarOpen) {
        setIsMobileSidebarOpen(false);
        return true;
      }
      if (currentTab === 'group_detail') {
        setCurrentTab(currentUser?.role === 'student' ? 'dashboard' : 'groups');
        return true;
      }
      const rootTab: NavTabId = 'dashboard';
      if (currentUser && currentTab !== rootTab) {
        setCurrentTab(rootTab);
        return true;
      }
      return false;
    };
    return () => {
      delete window.__sytGoBack;
    };
  }, [isMobileSidebarOpen, currentTab, currentUser]);

  const activeStudentEntity = useMemo(() => {
    if (currentUser?.role !== 'student') return undefined;
    const allStudents = CollegeDataService.getStudents();
    return (
      allStudents.find((s) => s.id === currentUser.linkedEntityId) ||
      allStudents.find((s) => (s.login || '').toLowerCase() === (currentUser.login || '').toLowerCase()) ||
      allStudents.find((s) => s.id === currentUser.id)
    );
  }, [currentUser, syncVersion]);

  const handleForcedPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    if (newPass.trim().length < 6) {
      setPassError('Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
      return;
    }
    if (newPass.trim() !== confirmNewPass.trim()) {
      setPassError('Parollar bir-biriga mos kelmadi.');
      return;
    }
    setIsUpdatingPass(true);
    try {
      const res = await apiFetch<{ success: boolean; user: UserAccount }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ newPassword: newPass.trim() }),
        }
      );
      CollegeDataService.setCurrentUser(res.user);
      setCurrentUser(res.user);
      setNewPass('');
      setConfirmNewPass('');
      showToast('Yangi parolingiz muvaffaqiyatli saqlandi!', 'success');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Parolni yangilashda xatolik');
    } finally {
      setIsUpdatingPass(false);
    }
  };

  if (isBooting) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <OfflineBanner />
        <div className="w-12 h-12 rounded-2xl border-4 border-blue-500 border-t-transparent animate-spin mb-4" />
        <div className="text-sm font-bold text-slate-300">Tizim yuklanmoqda...</div>
      </div>
    );
  }

  // If not authenticated, render LoginView
  if (!currentUser) {
    return (
      <>
        <OfflineBanner />
        <LoginView onSuccess={handleLoginSuccess} />
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
      </>
    );
  }

  const settings = CollegeDataService.getSettings();
  const displayCollegeName = settings.collegeName || 'Sirdaryo Yuridik Texnikumi';
  const displayLogoUrl = CollegeDataService.getLogoUrl();
  const allGroups = CollegeDataService.getGroups();
  const activeStudentId = activeStudentEntity?.id || currentUser.linkedEntityId;
  const announcements = CollegeDataService.getAnnouncements();

  const renderCurrentView = () => {
    switch (currentTab) {
      case 'dashboard':
        if (currentUser.role === 'admin') {
          return <AdminDashboard onNavigate={handleSelectTab} />;
        }
        if (currentUser.role === 'teacher') {
          return <TeacherDashboard currentUser={currentUser} onNavigate={handleSelectTab} />;
        }
        return <StudentDashboard currentUser={currentUser} onNavigate={handleSelectTab} />;

      case 'timetable':
        return (
          <TimetableTable
            role={currentUser.role}
            currentUserName={currentUser.fullName}
            currentStudentGroupId={activeStudentEntity?.groupId}
            currentTeacherId={currentUser.linkedEntityId}
            onShowToast={showToast}
          />
        );

      case 'journal':
        return (
          <ElectronicJournal
            role={currentUser.role}
            currentTeacherId={currentUser.linkedEntityId}
            currentTeacherName={currentUser.fullName}
            currentStudentId={activeStudentId}
            currentStudentGroupId={activeStudentEntity?.groupId}
            onShowToast={showToast}
          />
        );

      case 'attendance':
        return (
          <AttendanceView
            role={currentUser.role}
            currentStudentId={activeStudentId}
            currentTeacherId={currentUser.linkedEntityId}
            currentTeacherName={currentUser.fullName}
            onShowToast={showToast}
          />
        );

      case 'grades':
        return (
          <GradesView
            role={currentUser.role}
            currentStudentId={activeStudentId}
            currentTeacherId={currentUser.linkedEntityId}
            currentTeacherName={currentUser.fullName}
            onShowToast={showToast}
          />
        );

      case 'tests':
        return (
          <TestsManager
            role={currentUser.role}
            currentUser={currentUser}
            onShowToast={showToast}
          />
        );

      case 'homework':
        return (
          <HomeworkView
            role={currentUser.role}
            currentGroupId={activeStudentEntity?.groupId}
            currentGroupName={activeStudentEntity?.groupName || ''}
            currentTeacherId={currentUser.linkedEntityId}
            currentTeacherName={currentUser.fullName}
            onShowToast={showToast}
          />
        );

      case 'materials':
        return (
          <MaterialsManager
            role={currentUser.role}
            currentUserName={currentUser.fullName}
            currentTeacherId={currentUser.linkedEntityId}
            currentStudentGroupId={activeStudentEntity?.groupId}
            onShowToast={showToast}
          />
        );

      case 'curator':
        return (
          <CuratorWorkspace
            currentUser={currentUser}
            onShowToast={showToast}
            onOpenTimetable={() => handleSelectTab('timetable')}
            onOpenJournal={() => handleSelectTab('journal')}
          />
        );

      case 'group_detail': {
        let targetGroup = selectedGroupForDetail;
        if (currentUser.role === 'student') {
          targetGroup = activeStudentEntity?.groupId
            ? allGroups.find((g) => g.id === activeStudentEntity.groupId) || null
            : null;
        } else if (!targetGroup) {
          targetGroup = allGroups[0] || null;
        }
        if (!targetGroup) {
          return (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <div className="text-sm font-black text-slate-900 dark:text-white">
                Guruhga biriktirilmagan
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Siz hozircha biror o‘quv guruhiga biriktirilmagansiz. Administratorga murojaat qiling.
              </p>
            </div>
          );
        }
        return (
          <GroupDetailView
            group={targetGroup}
            role={currentUser.role}
            currentUser={currentUser}
            onBack={() => handleSelectTab(currentUser.role === 'student' ? 'dashboard' : 'groups')}
            onShowToast={showToast}
            onOpenTimetable={() => handleSelectTab('timetable')}
            onOpenJournal={() => handleSelectTab('journal')}
          />
        );
      }

      case 'profile':
        return (
          <StudentProfileView
            currentUser={currentUser}
            onShowToast={showToast}
            onOpenTimetable={() => handleSelectTab('timetable')}
          />
        );

      case 'dates':
        return (
          <ImportantDatesCalendar
            role={currentUser.role}
            currentGroupId={activeStudentEntity?.groupId}
            onShowToast={showToast}
          />
        );

      case 'students':
        return <StudentsManager onShowToast={showToast} />;

      case 'teachers':
        return <TeachersManager onShowToast={showToast} />;

      case 'groups':
        return (
          <GroupsManager
            onShowToast={showToast}
            onSelectGroupForJournal={() => handleSelectTab('journal')}
            onOpenGroupDetail={(grp) => {
              setSelectedGroupForDetail(grp);
              handleSelectTab('group_detail');
            }}
          />
        );

      case 'subjects':
        return <SubjectsManager onShowToast={showToast} />;

      case 'announcements':
        return <AnnouncementsView role={currentUser.role} onShowToast={showToast} />;

      case 'reports':
        return <ReportsView onShowToast={showToast} />;

      case 'users':
        return <UsersView onShowToast={showToast} />;

      case 'settings':
        return <SettingsView onShowToast={showToast} />;

      default:
        if (currentUser.role === 'admin') {
          return <AdminDashboard onNavigate={handleSelectTab} />;
        }
        if (currentUser.role === 'teacher') {
          return <TeacherDashboard currentUser={currentUser} onNavigate={handleSelectTab} />;
        }
        return <StudentDashboard currentUser={currentUser} onNavigate={handleSelectTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      <OfflineBanner />

      <Navbar
        currentUser={currentUser}
        onLogout={handleLogout}
        onToggleMobileSidebar={() => setIsMobileSidebarOpen(true)}
        unreadAnnouncementsCount={announcements.length}
        onOpenAnnouncements={() => handleSelectTab('announcements')}
        collegeName={displayCollegeName}
        logoUrl={displayLogoUrl}
      />

      <div className="flex-1 flex w-full">
        <Sidebar
          role={currentUser.role}
          currentTab={currentTab}
          currentUserName={currentUser.fullName}
          onSelectTab={handleSelectTab}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          collegeName={displayCollegeName}
          logoUrl={displayLogoUrl}
        />

        <main
          key={`${currentTab}-${syncVersion}`}
          className="flex-1 p-2.5 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-28 lg:pb-8 main-content-area min-w-0 overflow-x-hidden"
        >
          {renderCurrentView()}
        </main>
      </div>

      <MobileNav
        role={currentUser.role}
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        onOpenSidebar={() => setIsMobileSidebarOpen(true)}
      />

      {/* Forced First-Login Password Change Modal */}
      {currentUser.mustChangePassword && (
        <Modal
          isOpen={true}
          onClose={() => {}}
          title="Xavfsizlik: Vaqtinchalik parolni almashtirish majburiy"
        >
          <form onSubmit={handleForcedPasswordSubmit} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
              <KeyRound className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Siz tizimga vaqtinchalik parol bilan birinchi marta kirdingiz. Xavfsizlik talabiga ko‘ra
                o‘zingizning doimiy maxfiy parolingizni o‘rnating (kamida 6 ta belgi).
              </p>
            </div>
            {passError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                {passError}
              </div>
            )}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Yangi parol</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="Kamida 6 ta belgi..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Yangi parolni tasdiqlang</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewPass}
                  onChange={(e) => setConfirmNewPass(e.target.value)}
                  placeholder="Parolni qayta kiriting..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-medium"
                />
              </div>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={isUpdatingPass}
                className="px-5 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-black cursor-pointer disabled:opacity-60"
              >
                {isUpdatingPass ? 'Saqlanmoqda...' : 'Parolni saqlash va davom etish'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
