import {
  UserAccount,
  Student,
  Teacher,
  Group,
  Subject,
  TimetableLesson,
  AttendanceRecord,
  GradeRecord,
  HomeworkItem,
  AnnouncementItem,
  JournalLessonTopic,
  AuditLogItem,
  AppSettings,
  GroupMaterial,
  ImportantDateItem,
  TestItem,
  TestResultItem,
  GeneratedCredential,
} from '../types';
import { INITIAL_SETTINGS } from './initialData';
import { apiFetch } from './api';

interface SyncStore {
  texnikumId: string;
  settings: AppSettings;
  groups: Group[];
  teachers: Teacher[];
  subjects: Subject[];
  students: Student[];
  timetable: TimetableLesson[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  homeworks: HomeworkItem[];
  announcements: AnnouncementItem[];
  topics: JournalLessonTopic[];
  auditLogs: AuditLogItem[];
  materials: GroupMaterial[];
  importantDates: ImportantDateItem[];
  tests: TestItem[];
  testResults: TestResultItem[];
  users: UserAccount[];
}

export interface ConsecutiveAbsenceAlert {
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  phone: string;
  consecutiveCount: number;
  dates: string[];
}

const CACHE_PREFIX = 'syt_temp_cache_v4_';
const DEFAULT_TEXNIKUM_ID = 'tex-syt';

const emptyStore = (): SyncStore => ({
  texnikumId: DEFAULT_TEXNIKUM_ID,
  settings: { ...INITIAL_SETTINGS, logoVersion: 0, useFirebaseBackend: true },
  groups: [],
  teachers: [],
  subjects: [],
  students: [],
  timetable: [],
  grades: [],
  attendance: [],
  homeworks: [],
  announcements: [],
  topics: [],
  auditLogs: [],
  materials: [],
  importantDates: [],
  tests: [],
  testResults: [],
  users: [],
});

let memoryStore: SyncStore = emptyStore();
let currentUserMemory: UserAccount | null = null;
let autoSyncTimer: number | null = null;

function emitUpdate() {
  window.dispatchEvent(new CustomEvent('syt-storage-update'));
}

function writeTempCache(data: SyncStore): void {
  try {
    const lightweight: SyncStore = {
      ...data,
      materials: data.materials.map(({ fileData: _fd, ...rest }) => rest),
      users: data.users.map(({ passwordHash: _ph, ...rest }) => rest),
    };
    localStorage.setItem(`${CACHE_PREFIX}${DEFAULT_TEXNIKUM_ID}`, JSON.stringify(lightweight));
  } catch {
    // Ignore quota errors on temporary cache
  }
}

function normalizeStore(raw: Partial<SyncStore> | null | undefined): SyncStore {
  const base = emptyStore();
  if (!raw || typeof raw !== 'object') return base;
  return {
    texnikumId: raw.texnikumId || DEFAULT_TEXNIKUM_ID,
    settings: raw.settings || base.settings,
    groups: Array.isArray(raw.groups) ? raw.groups : [],
    teachers: Array.isArray(raw.teachers) ? raw.teachers : [],
    subjects: Array.isArray(raw.subjects) ? raw.subjects : [],
    students: Array.isArray(raw.students) ? raw.students : [],
    timetable: Array.isArray(raw.timetable) ? raw.timetable : [],
    grades: Array.isArray(raw.grades) ? raw.grades : [],
    attendance: Array.isArray(raw.attendance) ? raw.attendance : [],
    homeworks: Array.isArray(raw.homeworks) ? raw.homeworks : [],
    announcements: Array.isArray(raw.announcements) ? raw.announcements : [],
    topics: Array.isArray(raw.topics) ? raw.topics : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    materials: Array.isArray(raw.materials) ? raw.materials : [],
    importantDates: Array.isArray(raw.importantDates) ? raw.importantDates : [],
    tests: Array.isArray(raw.tests) ? raw.tests : [],
    testResults: Array.isArray(raw.testResults) ? raw.testResults : [],
    users: Array.isArray(raw.users) ? raw.users : [],
  };
}

function readTempCache(): SyncStore | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${DEFAULT_TEXNIKUM_ID}`);
    if (!raw) return null;
    return normalizeStore(JSON.parse(raw) as Partial<SyncStore>);
  } catch {
    return null;
  }
}

function clearAllTempCaches(): void {
  try {
    Object.keys(localStorage).forEach((k) => {
      if (
        k.startsWith(CACHE_PREFIX) ||
        k.startsWith('syt_temp_cache_') ||
        k.startsWith('syt_db_') ||
        k === 'syt_auth_current_user'
      ) {
        localStorage.removeItem(k);
      }
    });
  } catch {
    // Ignore
  }
}

function emitMutationError(err: unknown): void {
  const message = err instanceof Error ? err.message : 'Serverda saqlashda xatolik yuz berdi';
  window.dispatchEvent(
    new CustomEvent('syt-api-error', {
      detail: { message },
    })
  );
}

export class CollegeDataService {
  static getCurrentUser(): UserAccount | null {
    return currentUserMemory;
  }

  static setCurrentUser(user: UserAccount | null): void {
    currentUserMemory = user;
    if (!user) {
      memoryStore = emptyStore();
      this.stopAutoSync();
      clearAllTempCaches();
    } else {
      const cached = readTempCache();
      if (cached) {
        memoryStore = cached;
      }
    }
    emitUpdate();
  }

  static getLogoUrl(): string {
    const ver = memoryStore.settings?.logoVersion ?? 0;
    return `/api/logo?v=${ver}`;
  }

  static async syncFromServer(): Promise<void> {
    if (!currentUserMemory) return;
    const res = await apiFetch<{
      success: boolean;
      texnikumId: string;
      data: Omit<SyncStore, 'texnikumId'>;
    }>('/api/sync');

    memoryStore = normalizeStore({
      texnikumId: res.texnikumId || DEFAULT_TEXNIKUM_ID,
      ...res.data,
    });
    writeTempCache(memoryStore);
    emitUpdate();
  }

  static startAutoSync(): void {
    this.stopAutoSync();
    // Poll every 15 seconds so updates appear across devices within 20 seconds
    autoSyncTimer = window.setInterval(() => {
      if (currentUserMemory && navigator.onLine) {
        this.syncFromServer().catch(() => {});
      }
    }, 15000);
  }

  static stopAutoSync(): void {
    if (autoSyncTimer !== null) {
      window.clearInterval(autoSyncTimer);
      autoSyncTimer = null;
    }
  }

  // --- Synchronous Getters (Backed by Firestore sync cache) ---
  static getSettings(): AppSettings {
    return memoryStore.settings || INITIAL_SETTINGS;
  }

  static getGroups(): Group[] {
    return memoryStore.groups;
  }

  static getTeachers(): Teacher[] {
    return memoryStore.teachers;
  }

  static getSubjects(): Subject[] {
    return memoryStore.subjects;
  }

  static getStudents(): Student[] {
    return memoryStore.students;
  }

  static getUsers(): UserAccount[] {
    return memoryStore.users;
  }

  static getTimetable(): TimetableLesson[] {
    return memoryStore.timetable;
  }

  static getGrades(): GradeRecord[] {
    return memoryStore.grades;
  }

  static getAttendance(): AttendanceRecord[] {
    return memoryStore.attendance;
  }

  static getTopics(): JournalLessonTopic[] {
    return memoryStore.topics;
  }

  static getHomeworks(): HomeworkItem[] {
    return memoryStore.homeworks;
  }

  static getAnnouncements(): AnnouncementItem[] {
    return memoryStore.announcements;
  }

  static getAuditLogs(): AuditLogItem[] {
    return memoryStore.auditLogs;
  }

  static getMaterials(): GroupMaterial[] {
    return memoryStore.materials;
  }

  static getImportantDates(): ImportantDateItem[] {
    return memoryStore.importantDates;
  }

  static getTests(): TestItem[] {
    return memoryStore.tests;
  }

  static getTestResults(): TestResultItem[] {
    return memoryStore.testResults;
  }

  // --- Consecutive 3+ Absences Alert Calculation for Curators ---
  static getConsecutiveAbsenceAlerts(groupId?: string): ConsecutiveAbsenceAlert[] {
    const students = this.getStudents().filter((s) => !groupId || s.groupId === groupId);
    const attendance = this.getAttendance();
    const alerts: ConsecutiveAbsenceAlert[] = [];

    for (const student of students) {
      const records = attendance
        .filter((a) => a.studentId === student.id)
        .sort((a, b) => {
          const dateCmp = a.date.localeCompare(b.date);
          return dateCmp !== 0 ? dateCmp : (a.pairNumber || 0) - (b.pairNumber || 0);
        });

      let streak = 0;
      let maxStreak = 0;
      let currentDates: string[] = [];
      let streakDates: string[] = [];

      for (const rec of records) {
        if (rec.status === 'Kelmadi') {
          streak++;
          currentDates.push(rec.date);
          if (streak >= maxStreak) {
            maxStreak = streak;
            streakDates = [...currentDates];
          }
        } else {
          streak = 0;
          currentDates = [];
        }
      }

      if (maxStreak >= 3) {
        alerts.push({
          studentId: student.id,
          studentName: student.fullName,
          groupId: student.groupId,
          groupName: student.groupName,
          phone: student.phone || '—',
          consecutiveCount: maxStreak,
          dates: Array.from(new Set(streakDates)),
        });
      }
    }

    return alerts.sort((a, b) => b.consecutiveCount - a.consecutiveCount);
  }

  // --- Logo Upload & Reset (Admin Only) ---
  static async uploadLogo(dataUrl: string): Promise<{ logoVersion: number; logoUrl: string }> {
    try {
      const res = await apiFetch<{ success: boolean; logoVersion: number; logoUrl: string }>(
        '/api/logo',
        {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        }
      );
      memoryStore.settings = {
        ...memoryStore.settings,
        logoVersion: res.logoVersion,
        logoUrl: res.logoUrl,
      };
      writeTempCache(memoryStore);
      emitUpdate();
      return { logoVersion: res.logoVersion, logoUrl: res.logoUrl };
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async resetLogo(): Promise<{ logoVersion: number; logoUrl: string }> {
    try {
      const res = await apiFetch<{ success: boolean; logoVersion: number; logoUrl: string }>(
        '/api/logo',
        {
          method: 'DELETE',
        }
      );
      memoryStore.settings = {
        ...memoryStore.settings,
        logoVersion: res.logoVersion,
        logoUrl: res.logoUrl,
      };
      writeTempCache(memoryStore);
      emitUpdate();
      return { logoVersion: res.logoVersion, logoUrl: res.logoUrl };
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  // --- Server-Confirmed Async Mutations ---
  static async updateSettings(settings: AppSettings): Promise<AppSettings> {
    try {
      const res = await apiFetch<{ data: AppSettings }>('/api/settings', {
        method: 'POST',
        body: JSON.stringify(settings),
      });
      memoryStore.settings = res.data;
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveGroup(group: Group): Promise<Group> {
    try {
      const res = await apiFetch<{ data: Group }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify(group),
      });
      await this.syncFromServer();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteGroup(groupId: string, moveToGroupId?: string): Promise<void> {
    try {
      const query = moveToGroupId
        ? `?moveToGroupId=${encodeURIComponent(moveToGroupId)}`
        : '';
      await apiFetch(`/api/groups/${encodeURIComponent(groupId)}${query}`, {
        method: 'DELETE',
      });
      await this.syncFromServer();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async createRosterAccount(
    kind: 'student' | 'teacher',
    id: string
  ): Promise<GeneratedCredential> {
    try {
      const res = await apiFetch<{
        success: boolean;
        generatedCredential: GeneratedCredential;
      }>(`/api/${kind}s/${encodeURIComponent(id)}/account`, {
        method: 'POST',
      });
      await this.syncFromServer();
      return res.generatedCredential;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveTeacher(
    teacher: Teacher & { password?: string }
  ): Promise<{ data: Teacher; generatedCredential?: GeneratedCredential }> {
    try {
      const res = await apiFetch<{ data: Teacher; generatedCredential?: GeneratedCredential }>(
        '/api/teachers',
        {
          method: 'POST',
          body: JSON.stringify(teacher),
        }
      );
      await this.syncFromServer();
      return res;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteTeacher(teacherId: string): Promise<void> {
    try {
      await apiFetch(`/api/teachers/${encodeURIComponent(teacherId)}`, { method: 'DELETE' });
      await this.syncFromServer();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveSubject(subject: Subject): Promise<Subject> {
    try {
      const res = await apiFetch<{ data: Subject }>('/api/subjects', {
        method: 'POST',
        body: JSON.stringify(subject),
      });
      const idx = memoryStore.subjects.findIndex((s) => s.id === res.data.id);
      if (idx >= 0) memoryStore.subjects[idx] = res.data;
      else memoryStore.subjects.push(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteSubject(subjectId: string): Promise<void> {
    try {
      await apiFetch(`/api/subjects/${encodeURIComponent(subjectId)}`, { method: 'DELETE' });
      memoryStore.subjects = memoryStore.subjects.filter((s) => s.id !== subjectId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveStudent(
    student: Student & { password?: string }
  ): Promise<{ data: Student; generatedCredential?: GeneratedCredential }> {
    try {
      const res = await apiFetch<{ data: Student; generatedCredential?: GeneratedCredential }>(
        '/api/students',
        {
          method: 'POST',
          body: JSON.stringify(student),
        }
      );
      await this.syncFromServer();
      return res;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async importStudentsExcel(
    rows: Array<{
      fullName: string;
      groupName?: string;
      groupId?: string;
      phone?: string;
      email?: string;
      login?: string;
    }>
  ): Promise<{ data: Student[]; credentials: GeneratedCredential[] }> {
    try {
      const res = await apiFetch<{ data: Student[]; credentials: GeneratedCredential[] }>(
        '/api/students/import',
        {
          method: 'POST',
          body: JSON.stringify({ rows }),
        }
      );
      await this.syncFromServer();
      return res;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteStudent(studentId: string): Promise<void> {
    try {
      await apiFetch(`/api/students/${encodeURIComponent(studentId)}`, { method: 'DELETE' });
      await this.syncFromServer();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveUser(
    account: Partial<UserAccount> & { password?: string }
  ): Promise<{ data: UserAccount; generatedCredential?: GeneratedCredential }> {
    try {
      const res = await apiFetch<{
        data: UserAccount;
        generatedCredential?: GeneratedCredential;
      }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(account),
      });
      const idx = memoryStore.users.findIndex((u) => u.id === res.data.id);
      if (idx >= 0) memoryStore.users[idx] = res.data;
      else memoryStore.users.push(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async resetUserPassword(
    userId: string,
    newPassword?: string
  ): Promise<GeneratedCredential> {
    try {
      const res = await apiFetch<{ generatedCredential: GeneratedCredential }>(
        `/api/users/${encodeURIComponent(userId)}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({ newPassword }),
        }
      );
      await this.syncFromServer();
      return res.generatedCredential;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteUser(userId: string): Promise<void> {
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
      await this.syncFromServer();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveLesson(lesson: TimetableLesson): Promise<TimetableLesson> {
    try {
      const res = await apiFetch<{ data: TimetableLesson }>('/api/timetable', {
        method: 'POST',
        body: JSON.stringify(lesson),
      });
      const idx = memoryStore.timetable.findIndex((l) => l.id === res.data.id);
      if (idx >= 0) memoryStore.timetable[idx] = res.data;
      else memoryStore.timetable.push(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteLesson(lessonId: string): Promise<void> {
    try {
      await apiFetch(`/api/timetable/${encodeURIComponent(lessonId)}`, { method: 'DELETE' });
      memoryStore.timetable = memoryStore.timetable.filter((l) => l.id !== lessonId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveGrade(grade: GradeRecord): Promise<GradeRecord> {
    try {
      const res = await apiFetch<{ data: GradeRecord }>('/api/grades', {
        method: 'POST',
        body: JSON.stringify(grade),
      });
      await this.syncFromServer();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteGrade(gradeId: string): Promise<void> {
    try {
      await apiFetch(`/api/grades/${encodeURIComponent(gradeId)}`, { method: 'DELETE' });
      await this.syncFromServer();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveAttendance(record: AttendanceRecord): Promise<AttendanceRecord> {
    try {
      const res = await apiFetch<{ data: AttendanceRecord }>('/api/attendance', {
        method: 'POST',
        body: JSON.stringify(record),
      });
      await this.syncFromServer();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async batchSaveAttendance(records: AttendanceRecord[]): Promise<AttendanceRecord[]> {
    try {
      const res = await apiFetch<{ data: AttendanceRecord[] }>('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({ records }),
      });
      await this.syncFromServer();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveTopic(topic: JournalLessonTopic): Promise<JournalLessonTopic> {
    try {
      const res = await apiFetch<{ data: JournalLessonTopic }>('/api/topics', {
        method: 'POST',
        body: JSON.stringify(topic),
      });
      const idx = memoryStore.topics.findIndex((t) => t.id === res.data.id);
      if (idx >= 0) memoryStore.topics[idx] = res.data;
      else memoryStore.topics.push(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveHomework(hw: HomeworkItem): Promise<HomeworkItem> {
    try {
      const res = await apiFetch<{ data: HomeworkItem }>('/api/homework', {
        method: 'POST',
        body: JSON.stringify(hw),
      });
      const idx = memoryStore.homeworks.findIndex((h) => h.id === res.data.id);
      if (idx >= 0) memoryStore.homeworks[idx] = res.data;
      else memoryStore.homeworks.unshift(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteHomework(hwId: string): Promise<void> {
    try {
      await apiFetch(`/api/homework/${encodeURIComponent(hwId)}`, { method: 'DELETE' });
      memoryStore.homeworks = memoryStore.homeworks.filter((h) => h.id !== hwId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveAnnouncement(ann: AnnouncementItem): Promise<AnnouncementItem> {
    try {
      const res = await apiFetch<{ data: AnnouncementItem }>('/api/announcements', {
        method: 'POST',
        body: JSON.stringify(ann),
      });
      const idx = memoryStore.announcements.findIndex((a) => a.id === res.data.id);
      if (idx >= 0) memoryStore.announcements[idx] = res.data;
      else memoryStore.announcements.unshift(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteAnnouncement(annId: string): Promise<void> {
    try {
      await apiFetch(`/api/announcements/${encodeURIComponent(annId)}`, { method: 'DELETE' });
      memoryStore.announcements = memoryStore.announcements.filter((a) => a.id !== annId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveMaterial(material: GroupMaterial): Promise<GroupMaterial> {
    try {
      const res = await apiFetch<{ data: GroupMaterial }>('/api/materials', {
        method: 'POST',
        body: JSON.stringify(material),
      });
      const idx = memoryStore.materials.findIndex((m) => m.id === res.data.id);
      if (idx >= 0) memoryStore.materials[idx] = res.data;
      else memoryStore.materials.unshift(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async fetchMaterialFile(materialId: string): Promise<string> {
    const res = await apiFetch<{ fileData: string }>(
      `/api/materials/${encodeURIComponent(materialId)}/file`
    );
    return res.fileData;
  }

  static async deleteMaterial(materialId: string): Promise<void> {
    try {
      await apiFetch(`/api/materials/${encodeURIComponent(materialId)}`, { method: 'DELETE' });
      memoryStore.materials = memoryStore.materials.filter((m) => m.id !== materialId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveImportantDate(dateItem: ImportantDateItem): Promise<ImportantDateItem> {
    try {
      const res = await apiFetch<{ data: ImportantDateItem }>('/api/important-dates', {
        method: 'POST',
        body: JSON.stringify(dateItem),
      });
      const idx = memoryStore.importantDates.findIndex((d) => d.id === res.data.id);
      if (idx >= 0) memoryStore.importantDates[idx] = res.data;
      else memoryStore.importantDates.push(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteImportantDate(dateId: string): Promise<void> {
    try {
      await apiFetch(`/api/important-dates/${encodeURIComponent(dateId)}`, { method: 'DELETE' });
      memoryStore.importantDates = memoryStore.importantDates.filter((d) => d.id !== dateId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveTest(test: TestItem): Promise<TestItem> {
    try {
      const res = await apiFetch<{ data: TestItem }>('/api/tests', {
        method: 'POST',
        body: JSON.stringify(test),
      });
      const idx = memoryStore.tests.findIndex((t) => t.id === res.data.id);
      if (idx >= 0) memoryStore.tests[idx] = res.data;
      else memoryStore.tests.unshift(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async deleteTest(testId: string): Promise<void> {
    try {
      await apiFetch(`/api/tests/${encodeURIComponent(testId)}`, { method: 'DELETE' });
      memoryStore.tests = memoryStore.tests.filter((t) => t.id !== testId);
      writeTempCache(memoryStore);
      emitUpdate();
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async submitTestAnswers(
    testId: string,
    answers: Record<number, number>
  ): Promise<TestResultItem> {
    try {
      const res = await apiFetch<{ data: TestResultItem }>(
        `/api/tests/${encodeURIComponent(testId)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      memoryStore.testResults.unshift(res.data);
      writeTempCache(memoryStore);
      emitUpdate();
      return res.data;
    } catch (err) {
      emitMutationError(err);
      throw err;
    }
  }

  static async saveTestResult(_result: TestResultItem): Promise<void> {
    await this.syncFromServer();
  }
}
