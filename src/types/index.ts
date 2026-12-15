export type UserRole = 'admin' | 'teacher' | 'student';

export interface UserAccount {
  id: string;
  texnikumId?: string;
  login: string;
  passwordHash?: string; // Server-only; never returned to browser
  fullName: string;
  role: UserRole;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  linkedEntityId?: string; // studentId or teacherId
  createdAt: string;
  lastLogin?: string;
}

export interface Student {
  id: string;
  texnikumId?: string;
  fullName: string;
  groupId: string;
  groupName: string;
  login: string;
  phone: string;
  email?: string;
  birthDate?: string;
  address?: string;
  status: 'Faol' | "Akademik ta'til" | 'Chetlashtirilgan';
  averageGrade: number;
  attendancePercent: number;
  notes?: string;
  createdAt: string;
}

export interface Teacher {
  id: string;
  texnikumId?: string;
  fullName: string;
  login: string;
  phone: string;
  email?: string;
  degree?: string;
  subjectIds: string[];
  subjectNames: string[];
  groupIds: string[];
  groupNames: string[];
  status: 'Faol' | "Mehnat ta'tilida" | 'Nofaol';
  createdAt: string;
}

export interface Group {
  id: string;
  texnikumId?: string;
  name: string;
  specialty: string;
  courseYear: number;
  curatorTeacherId?: string;
  curatorName: string;
  curatorPhone?: string;
  curatorEmail?: string;
  curatorRoom?: string;
  academicYear: string;
  semester: number;
  studentCount: number;
}

export interface Subject {
  id: string;
  texnikumId?: string;
  code?: string;
  name: string;
  teacherIds: string[];
  teacherNames: string[];
  groupIds: string[];
  weeklyHours: number;
  totalHours: number;
  gradingSystem: '5_ball' | '100_ball';
  status: 'Faol' | 'Nofaol';
}

export type Weekday =
  | 'Dushanba'
  | 'Seshanba'
  | 'Chorshanba'
  | 'Payshanba'
  | 'Juma'
  | 'Shanba'
  | 'Yakshanba';

export interface LessonSlot {
  pairNumber: number;
  pairRoman: string;
  startTime: string;
  endTime: string;
  timeLabel: string;
}

export type SlotColorType = 'white' | 'red' | 'green' | 'amber' | 'blue' | 'purple';

export interface TimetableLesson {
  id: string;
  texnikumId?: string;
  groupId: string;
  groupName: string;
  academicYear: string;
  semester: number;
  day: Weekday;
  pairNumber: number;
  pairRoman: string;
  time: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  room: string;
  colorType?: SlotColorType;
  colorNote?: string;
  isSplit?: boolean;
  splitSecondarySubject?: string;
  splitSecondaryTeacher?: string;
  splitSecondaryRoom?: string;
  splitSecondaryColorType?: SlotColorType;
}

export type AttendanceStatus = 'Keldi' | 'Kelmadi' | 'Sababli';

export interface AttendanceRecord {
  id: string;
  texnikumId?: string;
  lessonId?: string;
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  date: string;
  pairNumber: number;
  status: AttendanceStatus;
  note?: string;
  updatedAt: string;
}

export interface GradeRecord {
  id: string;
  texnikumId?: string;
  lessonId?: string;
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  date: string;
  gradeValue: number;
  type: 'Joriy' | 'Oraliq' | 'Yakuniy' | 'Amaliy' | 'Mustaqil ish';
  note?: string;
  updatedAt: string;
}

export interface JournalLessonTopic {
  id: string;
  texnikumId?: string;
  groupId: string;
  subjectId: string;
  teacherId: string;
  date: string;
  pairNumber: number;
  topic: string;
  homework?: string;
  deadline?: string;
  resourcesUrl?: string;
}

export interface HomeworkItem {
  id: string;
  texnikumId?: string;
  groupId: string;
  groupName: string;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  dateAssigned: string;
  dueDate: string;
  topic: string;
  description: string;
  fileAttachment?: string;
  status: 'Faol' | "Muddati o'tgan";
}

export interface AnnouncementItem {
  id: string;
  texnikumId?: string;
  targetTexnikumId?: string;
  title: string;
  content: string;
  authorName: string;
  authorRole?: UserRole;
  targetRole: 'All' | 'Teacher' | 'Student';
  targetGroupId?: string;
  date: string;
  priority: 'Oddiy' | 'Muhim' | 'Shoshilinch';
}

export interface GroupMaterial {
  id: string;
  texnikumId?: string;
  groupId: string;
  groupName?: string;
  courseYear?: number;
  title: string;
  subjectName: string;
  fileType: 'pdf' | 'doc' | 'docx' | 'ppt' | 'pptx' | 'xls' | 'xlsx' | 'jpg' | 'png' | 'link';
  fileName?: string;
  fileSize?: string;
  fileUrl?: string;
  fileData?: string; // Transient upload payload or downloaded data URL; stored in chunks/Cloud Storage on server
  chunkCount?: number;
  author: string;
  uploadDate: string;
  description?: string;
}

export interface ImportantDateItem {
  id: string;
  texnikumId?: string;
  groupId?: string;
  title: string;
  date: string;
  type: 'imtihon' | 'oraliq' | 'topshiriq' | 'dam_olish' | 'tadbir';
  description?: string;
}

export interface AuditLogItem {
  id: string;
  texnikumId?: string;
  timestamp: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entity: string;
  details: string;
}

export interface TestQuestion {
  id: string;
  questionText: string;
  options: string[];
  correctOptionIndex?: number; // Stripped for students by server
}

export interface TestItem {
  id: string;
  texnikumId?: string;
  title: string;
  subjectId: string;
  subjectName: string;
  groupId: string;
  groupName: string;
  durationMinutes: number;
  maxScore: number;
  passingScore: number;
  startDate: string;
  endDate: string;
  status: 'Rejalashtirilgan' | 'Faol' | 'Yakunlangan';
  questions: TestQuestion[];
  createdAt: string;
}

export interface TestResultItem {
  id: string;
  texnikumId?: string;
  testId: string;
  studentId: string;
  studentName: string;
  groupId: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  completedAt: string;
}

export interface AppSettings {
  id?: string;
  texnikumId?: string;
  collegeName: string;
  departmentName: string;
  academicYear: string;
  currentSemester: number;
  logoVersion?: number;
  logoUrl?: string;
  lessonSlots: LessonSlot[];
  colorMeanings: {
    red: string;
    green: string;
    amber: string;
    white: string;
  };
  useFirebaseBackend: boolean;
}

export interface GeneratedCredential {
  fullName: string;
  groupName?: string;
  login: string;
  temporaryPassword: string;
  role: UserRole;
}

export type ToastType = 'success' | 'error' | 'info';
export type ShowToastFn = (msg: string, type?: ToastType) => void;
