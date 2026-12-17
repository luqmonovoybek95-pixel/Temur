import express, { type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {
  getDb,
  runHealthProbe,
  listByTexnikum,
  getDocById,
  saveDocById,
  deleteDocById,
  commitBatchedOps,
  saveMaterialChunks,
  loadMaterialFileData,
  deleteMaterialChunks,
  type BatchWriteOp,
} from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  timingSafeStringMatch,
  generateTempPassword,
  createSession,
  getSessionFromRequest,
  deleteSessionFromRequest,
  deleteSessionsByUserIds,
  setSessionCookie,
  clearSessionCookie,
  updateSessionFlag,
  checkLoginLockout,
  recordFailedLogin,
  clearFailedLogins,
  requireAuth,
  requireRoles,
  sanitizeUserForClient,
  type AuthedRequest,
} from './server/auth.ts';
import { ensureSeeded, DEFAULT_TEXNIKUM_ID } from './server/seed.ts';
import { getTashkentToday, getTashkentTimestampMinute } from './server/date.ts';
import { INITIAL_SETTINGS } from './src/services/initialData.ts';
import type {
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
  UserRole,
} from './src/types/index.ts';

const DEFAULT_LOGO_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'image_25f0d01c.png'
);
const COLLEGE_LOGO_DOC_ID = 'collegeLogo';
const MAX_LOGO_BYTES = 500 * 1024;
const ALLOWED_ROLES: UserRole[] = ['admin', 'teacher', 'student'];

interface LogoDoc {
  id: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

// Block direct HTTP access to server bundles, source maps, and backend source files
app.use((req, res, next) => {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).end();
  }
  const normalized = decodedPath.toLowerCase();
  if (
    normalized.endsWith('.cjs') ||
    normalized.endsWith('.map') ||
    normalized === '/server.ts' ||
    normalized === '/server' ||
    normalized === '/dist/server.cjs' ||
    normalized.startsWith('/server/')
  ) {
    return res.status(404).end();
  }
  return next();
});

app.use(express.json({ limit: '45mb' }));

// Audit helper persisted directly to Firestore
async function writeAuditLog(
  texnikumId: string,
  userName: string,
  userRole: UserRole,
  action: string,
  entity: string,
  details: string
): Promise<void> {
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const entry: AuditLogItem = {
    id,
    texnikumId,
    timestamp: new Date().toISOString(),
    userName,
    userRole,
    action,
    entity,
    details,
  };
  await saveDocById('auditLogs', id, entry as unknown as Record<string, unknown>);
}

// Recompute student metrics safely from Firestore documents
async function recalculateStudentMetricsInDb(texnikumId: string, studentId: string): Promise<void> {
  const db = getDb();
  const studentRef = db.collection('students').doc(studentId);
  const studentSnap = await studentRef.get();
  if (!studentSnap.exists) return;

  const [gradesSnap, attSnap] = await Promise.all([
    db.collection('grades').where('texnikumId', '==', texnikumId).where('studentId', '==', studentId).get(),
    db.collection('attendance').where('texnikumId', '==', texnikumId).where('studentId', '==', studentId).get(),
  ]);

  const gradesAverage = !gradesSnap.empty
    ? Number(
        (
          gradesSnap.docs.reduce((acc, d) => acc + Number(d.data().gradeValue || 0), 0) /
          gradesSnap.size
        ).toFixed(1)
      )
    : 0;

  const attendancePercent = !attSnap.empty
    ? Math.round(
        (attSnap.docs.filter((d) => d.data().status === 'Keldi' || d.data().status === 'Sababli')
          .length /
          attSnap.size) *
          100
      )
    : 0;

  await studentRef.set(
    {
      averageGrade: gradesAverage,
      attendancePercent,
    },
    { merge: true }
  );
}

function validateLogoMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buf.slice(0, 4).toString('ascii') === 'RIFF' &&
      buf.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

async function assertLoginAvailable(
  texnikumId: string,
  cleanLogin: string,
  exclude: { studentId?: string; teacherId?: string; userId?: string } = {}
): Promise<boolean> {
  const [users, students, teachers] = await Promise.all([
    listByTexnikum<UserAccount>('users', texnikumId),
    listByTexnikum<Student>('students', texnikumId),
    listByTexnikum<Teacher>('teachers', texnikumId),
  ]);

  const userTaken = users.some((u) => {
    if ((u.login || '').toLowerCase() !== cleanLogin) return false;
    if (exclude.userId && u.id === exclude.userId) return false;
    if (exclude.studentId && (u.linkedEntityId === exclude.studentId || u.id === `usr-${exclude.studentId}`)) {
      return false;
    }
    if (exclude.teacherId && (u.linkedEntityId === exclude.teacherId || u.id === `usr-${exclude.teacherId}`)) {
      return false;
    }
    return true;
  });
  if (userTaken) return false;

  const excludeUser = exclude.userId ? users.find((u) => u.id === exclude.userId) : undefined;
  const linkedId = excludeUser?.linkedEntityId;

  const studentTaken = students.some((s) => {
    if ((s.login || '').toLowerCase() !== cleanLogin) return false;
    if (exclude.studentId && s.id === exclude.studentId) return false;
    if (linkedId && s.id === linkedId) return false;
    return true;
  });
  if (studentTaken) return false;

  const teacherTaken = teachers.some((t) => {
    if ((t.login || '').toLowerCase() !== cleanLogin) return false;
    if (exclude.teacherId && t.id === exclude.teacherId) return false;
    if (linkedId && t.id === linkedId) return false;
    return true;
  });
  return !teacherTaken;
}

async function verifyTeacherAssignment(
  texnikumId: string,
  session: NonNullable<AuthedRequest['session']>,
  opts: { groupId?: string; subjectId?: string; allowCuratorOnly?: boolean }
): Promise<{ allowed: boolean; teacher: Teacher | null }> {
  const [teachers, subjects, schedules, groups] = await Promise.all([
    listByTexnikum<Teacher>('teachers', texnikumId),
    listByTexnikum<Subject>('subjects', texnikumId),
    listByTexnikum<TimetableLesson>('schedules', texnikumId),
    listByTexnikum<Group>('groups', texnikumId),
  ]);

  const teacher =
    teachers.find((t) => t.id === session.linkedEntityId) ||
    teachers.find((t) => t.login.toLowerCase() === session.login.toLowerCase()) ||
    null;

  if (!teacher) {
    return { allowed: false, teacher: null };
  }

  const tName = teacher.fullName.trim().toLowerCase();
  const matchesTeacherName = (name?: string) => Boolean(name && name.trim().toLowerCase() === tName);

  const { groupId, subjectId, allowCuratorOnly } = opts;

  if (allowCuratorOnly && groupId) {
    const grp = groups.find((g) => g.id === groupId);
    if (grp && (grp.curatorTeacherId === teacher.id || matchesTeacherName(grp.curatorName))) {
      return { allowed: true, teacher };
    }
  }

  const lessonMatchesTeacher = (l: TimetableLesson) =>
    l.teacherId === teacher.id ||
    matchesTeacherName(l.teacherName) ||
    matchesTeacherName(l.splitSecondaryTeacher);

  const subjectMatchesTeacher = (s: Subject) =>
    (Array.isArray(s.teacherIds) && s.teacherIds.includes(teacher.id)) ||
    (Array.isArray(s.teacherNames) && s.teacherNames.some((n) => matchesTeacherName(n)));

  let groupAllowed = !groupId;
  if (groupId) {
    const inTeacherGroups = Array.isArray(teacher.groupIds) && teacher.groupIds.includes(groupId);
    const inSchedulesGroup = schedules.some((l) => l.groupId === groupId && lessonMatchesTeacher(l));
    const inSubjectsGroup = subjects.some(
      (s) =>
        subjectMatchesTeacher(s) &&
        (!Array.isArray(s.groupIds) || s.groupIds.length === 0 || s.groupIds.includes(groupId))
    );
    groupAllowed = inTeacherGroups || inSchedulesGroup || inSubjectsGroup;
  }

  let subjectAllowed = !subjectId;
  if (subjectId) {
    const inTeacherSubjects =
      Array.isArray(teacher.subjectIds) && teacher.subjectIds.includes(subjectId);
    const subjObj = subjects.find((s) => s.id === subjectId);
    const inSubjectOwners = subjObj ? subjectMatchesTeacher(subjObj) : false;
    const inScheduleForGroupAndSubject = schedules.some(
      (l) =>
        (!groupId || l.groupId === groupId) &&
        l.subjectId === subjectId &&
        lessonMatchesTeacher(l)
    );
    subjectAllowed = inTeacherSubjects || inSubjectOwners || inScheduleForGroupAndSubject;
  }

  return { allowed: groupAllowed && subjectAllowed, teacher };
}

// --- HEALTH CHECK (Write + Read Firestore Probe) ---
app.get('/api/health', async (_req, res: Response) => {
  try {
    const result = await runHealthProbe();
    return res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[HEALTH CHECK ERROR] Firestore sinov yozuvida xatolik:', err);
    return res.status(500).json({
      status: 'error',
      database: 'firestore',
      error: message,
    });
  }
});

// --- COLLEGE LOGO (Public Read + Admin Write/Reset) ---
app.get('/api/logo', async (req, res: Response) => {
  try {
    const logoDoc = await getDocById<LogoDoc>('systemMeta', COLLEGE_LOGO_DOC_ID);
    if (logoDoc && logoDoc.base64Data && logoDoc.mimeType) {
      const buf = Buffer.from(logoDoc.base64Data, 'base64');
      res.setHeader('Content-Type', logoDoc.mimeType);
      const vParam = String(req.query.v || '');
      if (vParam && vParam === String(logoDoc.version)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      return res.send(buf);
    }
  } catch {
    // Fallback cleanly to bundled default PNG if Firestore is not yet reachable
  }

  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  if (fs.existsSync(DEFAULT_LOGO_PATH)) {
    return res.sendFile(DEFAULT_LOGO_PATH);
  }
  return res.status(404).end();
});

app.post(
  '/api/logo',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const rawDataUrl = String(req.body?.dataUrl || '').trim();
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(rawDataUrl);
      if (!match) {
        return res.status(400).json({
          success: false,
          error: 'Faqat PNG, JPG yoki WEBP formatidagi rasm yuklash mumkin.',
        });
      }

      const mimeType = match[1] as LogoDoc['mimeType'];
      const cleanBase64 = match[2].replace(/\s+/g, '');
      const buf = Buffer.from(cleanBase64, 'base64');

      if (buf.length > MAX_LOGO_BYTES) {
        return res.status(413).json({
          success: false,
          error: 'Logotip hajmi 500 KB dan oshmasligi kerak.',
        });
      }

      if (!validateLogoMagicBytes(mimeType, buf)) {
        return res.status(400).json({
          success: false,
          error: 'Yuklangan fayl haqiqiy rasm fayli emas.',
        });
      }

      const version = Date.now();
      const logoDoc: LogoDoc = {
        id: COLLEGE_LOGO_DOC_ID,
        mimeType,
        base64Data: buf.toString('base64'),
        version,
        updatedAt: new Date().toISOString(),
        updatedBy: session.fullName,
      };

      await saveDocById('systemMeta', COLLEGE_LOGO_DOC_ID, logoDoc as unknown as Record<string, unknown>);
      await saveDocById('settings', `settings_${DEFAULT_TEXNIKUM_ID}`, {
        logoVersion: version,
      });

      await writeAuditLog(
        DEFAULT_TEXNIKUM_ID,
        session.fullName,
        session.role,
        'LOGOTIP_YANGILANDI',
        'Settings',
        'Sirdaryo Yuridik Texnikumi logotipi yangilandi'
      );

      return res.json({
        success: true,
        logoVersion: version,
        logoUrl: `/api/logo?v=${version}`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[UPLOAD LOGO ERROR]', err);
      return res.status(500).json({ success: false, error: message });
    }
  }
);

app.delete(
  '/api/logo',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const resetVersion = 0;
      await deleteDocById('systemMeta', COLLEGE_LOGO_DOC_ID);
      await saveDocById('settings', `settings_${DEFAULT_TEXNIKUM_ID}`, {
        logoVersion: resetVersion,
      });

      await writeAuditLog(
        DEFAULT_TEXNIKUM_ID,
        session.fullName,
        session.role,
        'LOGOTIP_TIKLANDI',
        'Settings',
        'Logotip standart (asl) holatiga qaytarildi'
      );

      return res.json({
        success: true,
        logoVersion: resetVersion,
        logoUrl: `/api/logo?v=${resetVersion}`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[RESET LOGO ERROR]', err);
      return res.status(500).json({ success: false, error: message });
    }
  }
);

// --- PUBLIC BOOTSTRAP & BRANDING FOR LOGIN / INSTALL ---
app.get('/api/auth/public-init', async (_req, res: Response) => {
  try {
    await ensureSeeded();
    const [settingsDoc, logoDoc, adminUser] = await Promise.all([
      getDocById<AppSettings>('settings', `settings_${DEFAULT_TEXNIKUM_ID}`),
      getDocById<LogoDoc>('systemMeta', COLLEGE_LOGO_DOC_ID),
      getDocById<UserAccount>('users', 'usr-admin'),
    ]);

    const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
    const needsAdminSetup = !envAdminPass && (!adminUser || !adminUser.passwordHash);
    const logoVersion = logoDoc?.version ?? settingsDoc?.logoVersion ?? 0;

    return res.json({
      success: true,
      collegeName: settingsDoc?.collegeName || 'Sirdaryo Yuridik Texnikumi',
      logoVersion,
      logoUrl: `/api/logo?v=${logoVersion}`,
      needsAdminSetup,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[PUBLIC INIT ERROR]', err);
    return res.status(503).json({
      success: false,
      databaseError: true,
      error: `Firestore bazasiga ulanib bo‘lmadi: ${message}`,
    });
  }
});

// One-time bootstrap endpoint if ADMIN_PASSWORD env var is not configured yet
app.post('/api/auth/bootstrap', async (req: AuthedRequest, res: Response) => {
  try {
    await ensureSeeded();
    const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
    const adminUser = await getDocById<UserAccount>('users', 'usr-admin');

    if (envAdminPass || (adminUser && adminUser.passwordHash)) {
      return res.status(403).json({
        success: false,
        error: 'Administrator paroli allaqachon o‘rnatilgan.',
      });
    }

    const password = String(req.body?.password || '').trim();
    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Parol kamida 8 ta belgidan iborat bo‘lishi shart.',
      });
    }
    if (['admin123', 'teacher123', 'student123', '12345678'].includes(password.toLowerCase())) {
      return res.status(400).json({
        success: false,
        error: 'Oddiy va standart parollardan foydalanish taqiqlangan. Kuchliroq parol kiriting.',
      });
    }

    const hashed = hashPassword(password);
    const db = getDb();
    await db
      .collection('users')
      .doc('usr-admin')
      .set({ passwordHash: hashed, mustChangePassword: false }, { merge: true });

    const updatedAdmin = await getDocById<UserAccount>('users', 'usr-admin');
    if (!updatedAdmin) {
      return res.status(500).json({ success: false, error: 'Administrator hisobi topilmadi.' });
    }

    const { rawToken } = await createSession(updatedAdmin);
    setSessionCookie(req, res, rawToken);
    return res.json({
      success: true,
      user: sanitizeUserForClient(updatedAdmin),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[BOOTSTRAP ERROR]', err);
    return res.status(500).json({ success: false, error: message });
  }
});

// --- LOGIN / LOGOUT / ME / CHANGE PASSWORD ---
app.post('/api/auth/login', async (req: AuthedRequest, res: Response) => {
  try {
    await ensureSeeded();
    const login = String(req.body?.login || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || '') as UserRole;

    if (!login || !password || !ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        error: 'Login, parol va to‘g‘ri rol kiritilishi shart.',
      });
    }

    const lockout = await checkLoginLockout(DEFAULT_TEXNIKUM_ID, login);
    if (lockout.locked) {
      return res.status(429).json({
        success: false,
        error: `Ketma-ket 5 marta xato parol kiritilgani sababli kirish bloklandi. ${lockout.remainingMinutes} daqiqadan keyin urinib ko‘ring.`,
      });
    }

    const db = getDb();
    const snap = await db
      .collection('users')
      .where('texnikumId', '==', DEFAULT_TEXNIKUM_ID)
      .where('login', '==', login)
      .where('role', '==', role)
      .limit(1)
      .get();

    let matchedUser: UserAccount | null = snap.empty
      ? null
      : { ...(snap.docs[0].data() as UserAccount), id: snap.docs[0].id };

    const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
    let passwordValid = false;

    if (matchedUser) {
      if (matchedUser.role === 'admin' && matchedUser.login === 'admin' && envAdminPass) {
        // Primary admin password strictly comes from ADMIN_PASSWORD secret when configured
        passwordValid = timingSafeStringMatch(password, envAdminPass);
      } else {
        passwordValid = verifyPassword(password, matchedUser.passwordHash);
      }
    }

    if (!matchedUser || !passwordValid) {
      const failState = await recordFailedLogin(DEFAULT_TEXNIKUM_ID, login);
      if (failState.locked) {
        return res.status(429).json({
          success: false,
          error: 'Ketma-ket 5 marta noto‘g‘ri parol kiritildi. Kirish 15 daqiqaga bloklandi.',
        });
      }
      return res.status(401).json({
        success: false,
        error: `Login yoki parol noto‘g‘ri (qolgan urinishlar: ${failState.attemptsLeft}).`,
      });
    }

    if (!matchedUser.isActive) {
      return res.status(403).json({
        success: false,
        error: 'Ushbu hisob faolsizlantirilgan. Ma’muriyat bilan bog‘laning.',
      });
    }

    await clearFailedLogins(DEFAULT_TEXNIKUM_ID, login);
    const nowIso = new Date().toISOString();
    await db.collection('users').doc(matchedUser.id).set({ lastLogin: nowIso }, { merge: true });
    matchedUser.lastLogin = nowIso;

    const { rawToken } = await createSession(matchedUser);
    setSessionCookie(req, res, rawToken);

    await writeAuditLog(
      DEFAULT_TEXNIKUM_ID,
      matchedUser.fullName,
      matchedUser.role,
      'LOGIN',
      'Auth',
      'Tizimga muvaffaqiyatli kirildi'
    );

    return res.json({
      success: true,
      user: sanitizeUserForClient(matchedUser),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[LOGIN ERROR]', err);
    return res.status(500).json({
      success: false,
      error: `Kirishda server xatoligi: ${message}`,
    });
  }
});

app.get('/api/auth/me', async (req: AuthedRequest, res: Response) => {
  try {
    await ensureSeeded();
    const session = await getSessionFromRequest(req);
    if (!session || !ALLOWED_ROLES.includes(session.role)) {
      return res.status(401).json({ success: false, authenticated: false });
    }
    const user = await getDocById<UserAccount>('users', session.userId);
    if (!user || !user.isActive || !ALLOWED_ROLES.includes(user.role)) {
      clearSessionCookie(req, res);
      return res.status(401).json({ success: false, authenticated: false });
    }

    return res.json({
      success: true,
      authenticated: true,
      user: sanitizeUserForClient(user),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[AUTH ME ERROR]', err);
    return res.status(500).json({ success: false, error: message });
  }
});

app.post('/api/auth/logout', async (req: AuthedRequest, res: Response) => {
  await deleteSessionFromRequest(req);
  clearSessionCookie(req, res);
  return res.json({ success: true });
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const session = req.session!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '').trim();

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Yangi parol kamida 6 ta belgidan iborat bo‘lishi kerak.',
      });
    }

    const user = await getDocById<UserAccount>('users', session.userId);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Foydalanuvchi topilmadi.' });
    }

    if (!user.mustChangePassword) {
      const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
      const valid =
        user.role === 'admin' && user.login === 'admin' && envAdminPass
          ? timingSafeStringMatch(currentPassword, envAdminPass)
          : verifyPassword(currentPassword, user.passwordHash);
      if (!valid) {
        return res.status(401).json({
          success: false,
          error: 'Amaldagi parol noto‘g‘ri kiritildi.',
        });
      }
    }

    const newHash = hashPassword(newPassword);
    await saveDocById('users', user.id, {
      passwordHash: newHash,
      mustChangePassword: false,
    });
    await updateSessionFlag(session.id, false);
    await writeAuditLog(
      DEFAULT_TEXNIKUM_ID,
      user.fullName,
      user.role,
      'PAROL_ALMASHTIRILDI',
      'Auth',
      'Foydalanuvchi parolini yangiladi'
    );

    const updated = { ...user, mustChangePassword: false };
    return res.json({
      success: true,
      message: 'Parol muvaffaqiyatli yangilandi.',
      user: sanitizeUserForClient(updated),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[CHANGE PASSWORD ERROR]', err);
    return res.status(500).json({ success: false, error: message });
  }
});

// --- FULL DATA SYNC (Polling every 15s + on demand) ---
app.get('/api/sync', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const session = req.session!;
    const texnikumId = DEFAULT_TEXNIKUM_ID;

    const [
      groups,
      teachers,
      subjects,
      students,
      schedules,
      grades,
      attendance,
      homework,
      topics,
      announcementsRaw,
      materials,
      importantDates,
      tests,
      testResults,
      settingsList,
      logoDoc,
      usersRaw,
      auditLogs,
    ] = await Promise.all([
      listByTexnikum<Group>('groups', texnikumId),
      listByTexnikum<Teacher>('teachers', texnikumId),
      listByTexnikum<Subject>('subjects', texnikumId),
      listByTexnikum<Student>('students', texnikumId),
      listByTexnikum<TimetableLesson>('schedules', texnikumId),
      listByTexnikum<GradeRecord>('grades', texnikumId),
      listByTexnikum<AttendanceRecord>('attendance', texnikumId),
      listByTexnikum<HomeworkItem>('homework', texnikumId),
      listByTexnikum<JournalLessonTopic>('topics', texnikumId),
      listByTexnikum<AnnouncementItem>('announcements', texnikumId),
      listByTexnikum<GroupMaterial>('materials', texnikumId),
      listByTexnikum<ImportantDateItem>('importantDates', texnikumId),
      listByTexnikum<TestItem>('tests', texnikumId),
      listByTexnikum<TestResultItem>('testResults', texnikumId),
      listByTexnikum<AppSettings>('settings', texnikumId),
      getDocById<LogoDoc>('systemMeta', COLLEGE_LOGO_DOC_ID),
      listByTexnikum<UserAccount>('users', texnikumId),
      session.role === 'admin'
        ? listByTexnikum<AuditLogItem>('auditLogs', texnikumId)
        : Promise.resolve([] as AuditLogItem[]),
    ]);

    const announcements = [...announcementsRaw].sort((a, b) => b.date.localeCompare(a.date));
    const isStudent = session.role === 'student';
    const studentEntityId = session.linkedEntityId;

    const myStudent = isStudent
      ? students.find(
          (s) =>
            (studentEntityId && s.id === studentEntityId) ||
            s.login.toLowerCase() === session.login.toLowerCase()
        )
      : undefined;
    const effectiveStudentId = myStudent?.id || studentEntityId || '';
    const myGroupId = myStudent?.groupId || '';

    const safeGroups = isStudent
      ? myGroupId
        ? groups.filter((g) => g.id === myGroupId)
        : []
      : groups;

    // Privacy: students only see own full record; classmates expose ONLY name + group metadata
    const safeStudents = isStudent
      ? myStudent && myGroupId
        ? students
            .filter((s) => s.groupId === myGroupId)
            .map((s) =>
              s.id === myStudent.id
                ? s
                : ({
                    id: s.id,
                    texnikumId: s.texnikumId,
                    fullName: s.fullName,
                    groupId: s.groupId,
                    groupName: s.groupName,
                    status: s.status,
                  } as unknown as Student)
            )
        : []
      : students;

    const safeTimetable = isStudent
      ? myGroupId
        ? schedules.filter((l) => l.groupId === myGroupId)
        : []
      : schedules;

    const safeHomeworks = isStudent
      ? myGroupId
        ? homework.filter((h) => h.groupId === myGroupId)
        : []
      : homework;

    const safeTopics = isStudent
      ? myGroupId
        ? topics.filter((t) => t.groupId === myGroupId)
        : []
      : topics;

    const safeMaterials = isStudent
      ? myGroupId
        ? materials.filter((m) => m.groupId === 'all' || m.groupId === myGroupId)
        : []
      : materials;

    const safeAnnouncements = isStudent
      ? announcements.filter(
          (a) =>
            (a.targetRole === 'All' || a.targetRole === 'Student') &&
            (!a.targetGroupId || (myGroupId && a.targetGroupId === myGroupId))
        )
      : announcements;

    const safeImportantDates = isStudent
      ? importantDates.filter((d) => !d.groupId || (myGroupId && d.groupId === myGroupId))
      : importantDates;

    // Security: Strip answer keys and unrelated groups for students
    const safeTests = isStudent
      ? (myGroupId ? tests.filter((t) => t.groupId === myGroupId) : []).map((t) => ({
          ...t,
          questions: (t.questions || []).map(({ correctOptionIndex: _c, ...q }) => q),
        }))
      : tests;

    const safeGrades = isStudent
      ? effectiveStudentId
        ? grades.filter((g) => g.studentId === effectiveStudentId)
        : []
      : grades;

    const safeAttendance = isStudent
      ? effectiveStudentId
        ? attendance.filter((a) => a.studentId === effectiveStudentId)
        : []
      : attendance;

    const safeTestResults = isStudent
      ? effectiveStudentId
        ? testResults.filter((r) => r.studentId === effectiveStudentId)
        : []
      : testResults;

    // Never leak passwordHash; hide any legacy non-standard roles; students only see own account
    const safeUsers = usersRaw
      .filter((u) => ALLOWED_ROLES.includes(u.role) && (!isStudent || u.id === session.userId))
      .map(sanitizeUserForClient);

    const baseSettings: AppSettings = settingsList[0] || {
      ...INITIAL_SETTINGS,
      collegeName: 'Sirdaryo Yuridik Texnikumi',
      texnikumId,
      useFirebaseBackend: true,
    };
    const logoVersion = logoDoc?.version ?? baseSettings.logoVersion ?? 0;
    const settings: AppSettings = {
      ...baseSettings,
      logoVersion,
      logoUrl: `/api/logo?v=${logoVersion}`,
    };

    const sortedAudit = auditLogs
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 200);

    return res.json({
      success: true,
      syncedAt: new Date().toISOString(),
      texnikumId,
      data: {
        settings,
        groups: safeGroups,
        teachers,
        subjects,
        students: safeStudents,
        timetable: safeTimetable,
        grades: safeGrades,
        attendance: safeAttendance,
        homeworks: safeHomeworks,
        announcements: safeAnnouncements,
        topics: safeTopics,
        auditLogs: sortedAudit,
        materials: safeMaterials,
        importantDates: safeImportantDates,
        tests: safeTests,
        testResults: safeTestResults,
        users: safeUsers,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[SYNC ERROR]', err);
    return res.status(500).json({ success: false, error: message });
  }
});

// --- GROUPS ---
app.get('/api/groups', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const data = await listByTexnikum<Group>('groups', DEFAULT_TEXNIKUM_ID);
    return res.json({ success: true, data });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post(
  '/api/groups',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as Partial<Group>;
      const trimmedName = String(body.name || '').trim();
      if (trimmedName.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Guruh nomi kamida 2 ta belgidan iborat bo‘lishi lozim.',
        });
      }

      const existingGroups = await listByTexnikum<Group>('groups', texnikumId);
      const id = body.id?.trim() || `grp-${Date.now()}`;
      const existing = existingGroups.find((g) => g.id === id);

      const duplicate = existingGroups.find(
        (g) => g.id !== id && g.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicate) {
        return res.status(409).json({
          success: false,
          error: `"${trimmedName}" nomli guruh allaqachon mavjud!`,
        });
      }

      const groupDoc: Group = {
        id,
        texnikumId,
        name: trimmedName,
        specialty: String(body.specialty || 'Yurisprudensiya').trim(),
        courseYear: Number(body.courseYear) || 1,
        curatorTeacherId: body.curatorTeacherId || undefined,
        curatorName: String(body.curatorName || 'Sinf kuratori hali tayinlanmagan').trim(),
        curatorPhone: body.curatorPhone?.trim() || undefined,
        curatorEmail: body.curatorEmail?.trim() || undefined,
        curatorRoom: body.curatorRoom?.trim() || undefined,
        academicYear: body.academicYear || '2026-2027',
        semester: Number(body.semester) || 1,
        studentCount: Number(body.studentCount) || existing?.studentCount || 0,
      };

      await saveDocById('groups', id, groupDoc as unknown as Record<string, unknown>);

      // Cascade groupName updates when an existing group is renamed
      if (existing && existing.name !== groupDoc.name) {
        const db = getDb();
        const cascadeOps: BatchWriteOp[] = [];
        const collectionsWithGroupName = [
          'students',
          'schedules',
          'grades',
          'attendance',
          'homework',
          'materials',
          'tests',
        ];

        const snaps = await Promise.all(
          collectionsWithGroupName.map((col) =>
            db
              .collection(col)
              .where('texnikumId', '==', texnikumId)
              .where('groupId', '==', id)
              .get()
          )
        );
        snaps.forEach((snap, idx) => {
          const col = collectionsWithGroupName[idx];
          snap.docs.forEach((d) => {
            cascadeOps.push({
              type: 'set',
              collection: col,
              id: d.id,
              data: { groupName: groupDoc.name },
              merge: true,
            });
          });
        });

        const teachersList = await listByTexnikum<Teacher>('teachers', texnikumId);
        for (const t of teachersList) {
          const hasGroupId = Array.isArray(t.groupIds) && t.groupIds.includes(id);
          const hasOldName = Array.isArray(t.groupNames) && t.groupNames.includes(existing.name);
          if (hasGroupId || hasOldName) {
            const nextGroupIds = hasGroupId
              ? t.groupIds
              : [...(t.groupIds || []), id];
            const nextGroupNames = Array.from(
              new Set(
                (t.groupNames || [])
                  .map((n) => (n === existing.name ? groupDoc.name : n))
                  .concat(hasGroupId && !hasOldName ? [groupDoc.name] : [])
              )
            );
            cascadeOps.push({
              type: 'set',
              collection: 'teachers',
              id: t.id,
              data: { groupIds: nextGroupIds, groupNames: nextGroupNames },
              merge: true,
            });
          }
        }
        await commitBatchedOps(cascadeOps);
      }

      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        existing ? 'GURUH_YANGILANDI' : 'GURUH_YARATILDI',
        'Groups',
        `"${groupDoc.name}" guruhi Firestore'ga saqlandi`
      );

      return res.status(existing ? 200 : 201).json({
        success: true,
        data: groupDoc,
      });
    } catch (err: unknown) {
      console.error('[SAVE GROUP ERROR]', err);
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/groups/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const existing = await getDocById<Group>('groups', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Guruh topilmadi.' });

      const db = getDb();
      const studentsSnap = await db
        .collection('students')
        .where('texnikumId', '==', texnikumId)
        .where('groupId', '==', req.params.id)
        .get();

      if (!studentsSnap.empty) {
        const moveToGroupId = String(req.query.moveToGroupId || '').trim();
        if (!moveToGroupId) {
          return res.status(409).json({
            success: false,
            error: `Ushbu guruhda ${studentsSnap.size} ta o‘quvchi bor. Avval o‘quvchilarni boshqa guruhga o‘tkazing.`,
            studentCount: studentsSnap.size,
          });
        }
        if (moveToGroupId === req.params.id) {
          return res.status(400).json({
            success: false,
            error: 'O‘quvchilarni o‘chirilayotgan guruhga o‘tkazib bo‘lmaydi.',
          });
        }
        const targetGroup = await getDocById<Group>('groups', moveToGroupId);
        if (!targetGroup) {
          return res.status(404).json({
            success: false,
            error: 'Talabalar o‘tkaziladigan maqsadli guruh topilmadi.',
          });
        }

        const moveOps: BatchWriteOp[] = studentsSnap.docs.map((d) => ({
          type: 'set',
          collection: 'students',
          id: d.id,
          data: {
            groupId: targetGroup.id,
            groupName: targetGroup.name,
          },
          merge: true,
        }));
        const targetExistingStudents = await db
          .collection('students')
          .where('texnikumId', '==', texnikumId)
          .where('groupId', '==', targetGroup.id)
          .get();
        moveOps.push({
          type: 'set',
          collection: 'groups',
          id: targetGroup.id,
          data: { studentCount: targetExistingStudents.size + studentsSnap.size },
          merge: true,
        });
        await commitBatchedOps(moveOps);
      }

      await deleteDocById('groups', req.params.id);
      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'GURUH_OCHIRILDI',
        'Groups',
        `"${existing.name}" guruhi o‘chirildi`
      );
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- STUDENTS & EXCEL IMPORT ---
app.post(
  '/api/students',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as Partial<Student> & { password?: string };

      if (!body.fullName?.trim() || !body.groupId || !body.login?.trim()) {
        return res.status(400).json({
          success: false,
          error: 'F.I.Sh, guruh va login kiritilishi shart.',
        });
      }

      const id = body.id?.trim() || `std-${Date.now()}`;
      const existing = await getDocById<Student>('students', id);

      const cleanLogin = body.login.trim().toLowerCase();
      const loginOk = await assertLoginAvailable(texnikumId, cleanLogin, { studentId: id });
      if (!loginOk) {
        return res.status(409).json({
          success: false,
          error: `"${cleanLogin}" logini tizimda allaqachon mavjud. Boshqa login kiriting.`,
        });
      }

      const groupObj = await getDocById<Group>('groups', body.groupId);
      const resolvedGroupName = groupObj?.name || body.groupName || existing?.groupName || '';

      const studentDoc: Student = {
        id,
        texnikumId,
        fullName: body.fullName.trim(),
        groupId: body.groupId,
        groupName: resolvedGroupName,
        login: cleanLogin,
        phone: body.phone?.trim() || '+998',
        email: body.email?.trim() || undefined,
        birthDate: body.birthDate || undefined,
        address: body.address || undefined,
        status: body.status || 'Faol',
        averageGrade: Number(body.averageGrade ?? existing?.averageGrade ?? 0),
        attendancePercent: Number(body.attendancePercent ?? existing?.attendancePercent ?? 0),
        notes: body.notes || undefined,
        createdAt: existing?.createdAt || getTashkentToday(),
      };

      await saveDocById('students', id, studentDoc as unknown as Record<string, unknown>);

      const db = getDb();
      const userSnap = await db
        .collection('users')
        .where('texnikumId', '==', texnikumId)
        .where('linkedEntityId', '==', id)
        .limit(1)
        .get();

      let generatedCredential: GeneratedCredential | undefined;
      if (userSnap.empty) {
        const tempPass = body.password?.trim() || generateTempPassword(8);
        const userDoc: UserAccount = {
          id: `usr-${id}`,
          texnikumId,
          login: cleanLogin,
          passwordHash: hashPassword(tempPass),
          fullName: studentDoc.fullName,
          role: 'student',
          phone: studentDoc.phone,
          email: studentDoc.email,
          isActive: studentDoc.status === 'Faol',
          mustChangePassword: true,
          linkedEntityId: id,
          createdAt: studentDoc.createdAt,
        };
        await saveDocById('users', userDoc.id, userDoc as unknown as Record<string, unknown>);
        generatedCredential = {
          fullName: studentDoc.fullName,
          groupName: studentDoc.groupName,
          login: cleanLogin,
          temporaryPassword: tempPass,
          role: 'student',
        };
      } else {
        const uRef = userSnap.docs[0];
        const updates: Record<string, unknown> = {
          fullName: studentDoc.fullName,
          login: cleanLogin,
          phone: studentDoc.phone,
          isActive: studentDoc.status === 'Faol',
        };
        if (body.password?.trim()) {
          updates.passwordHash = hashPassword(body.password.trim());
          updates.mustChangePassword = true;
        }
        await uRef.ref.set(updates, { merge: true });
        if (studentDoc.status !== 'Faol') {
          await deleteSessionsByUserIds([uRef.id]);
        }
      }

      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'TALABA_SAQLANDI',
        'Students',
        `${studentDoc.fullName} (${studentDoc.groupName})`
      );

      return res.json({ success: true, data: studentDoc, generatedCredential });
    } catch (err: unknown) {
      console.error('[SAVE STUDENT ERROR]', err);
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.post(
  '/api/students/:id/account',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const student = await getDocById<Student>('students', req.params.id);
      if (!student) {
        return res.status(404).json({ success: false, error: 'O‘quvchi topilmadi.' });
      }
      const db = getDb();
      const linkedSnap = await db
        .collection('users')
        .where('texnikumId', '==', texnikumId)
        .where('linkedEntityId', '==', student.id)
        .limit(1)
        .get();
      if (!linkedSnap.empty) {
        return res.status(409).json({
          success: false,
          error: 'Ushbu o‘quvchining tizim hisobi allaqachon mavjud.',
        });
      }

      const cleanLogin = student.login.trim().toLowerCase();
      const loginOk = await assertLoginAvailable(texnikumId, cleanLogin, { studentId: student.id });
      if (!loginOk) {
        return res.status(409).json({
          success: false,
          error: `"${cleanLogin}" logini boshqa foydalanuvchi tomonidan band qilingan. Avval o‘quvchi loginini yangilang.`,
        });
      }

      const tempPass = generateTempPassword(8);
      const userDoc: UserAccount = {
        id: `usr-${student.id}`,
        texnikumId,
        login: cleanLogin,
        passwordHash: hashPassword(tempPass),
        fullName: student.fullName,
        role: 'student',
        phone: student.phone,
        email: student.email,
        isActive: student.status === 'Faol',
        mustChangePassword: true,
        linkedEntityId: student.id,
        createdAt: getTashkentToday(),
      };
      await saveDocById('users', userDoc.id, userDoc as unknown as Record<string, unknown>);
      return res.json({
        success: true,
        generatedCredential: {
          fullName: student.fullName,
          groupName: student.groupName,
          login: cleanLogin,
          temporaryPassword: tempPass,
          role: 'student',
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.post(
  '/api/students/import',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Import uchun qatorlar topilmadi.' });
      }

      const [existingGroups, existingUsers, existingStudents, existingTeachers] = await Promise.all([
        listByTexnikum<Group>('groups', texnikumId),
        listByTexnikum<UserAccount>('users', texnikumId),
        listByTexnikum<Student>('students', texnikumId),
        listByTexnikum<Teacher>('teachers', texnikumId),
      ]);

      if (existingGroups.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Import qilishdan oldin kamida bitta guruh yarating.',
        });
      }

      const usedLogins = new Set<string>([
        ...existingUsers.map((u) => (u.login || '').toLowerCase()),
        ...existingStudents.map((s) => (s.login || '').toLowerCase()),
        ...existingTeachers.map((t) => (t.login || '').toLowerCase()),
      ]);

      const createdStudents: Student[] = [];
      const credentials: GeneratedCredential[] = [];
      const batchOps: BatchWriteOp[] = [];
      const today = getTashkentToday();

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i] as {
          fullName?: string;
          groupName?: string;
          groupId?: string;
          phone?: string;
          email?: string;
          login?: string;
        };
        const fullName = String(r.fullName || '').trim();
        if (!fullName) continue;

        const targetGroup =
          existingGroups.find((g) => g.id === r.groupId) ||
          existingGroups.find(
            (g) => g.name.toLowerCase() === String(r.groupName || '').trim().toLowerCase()
          ) ||
          existingGroups[0];

        if (!targetGroup) continue;

        let baseLogin = String(r.login || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '');
        if (!baseLogin) {
          baseLogin = fullName
            .toLowerCase()
            .replace(/['`‘’]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 20);
        }
        if (!baseLogin) baseLogin = `talaba_${Date.now()}_${i}`;

        let finalLogin = baseLogin;
        let suffix = 1;
        while (usedLogins.has(finalLogin)) {
          finalLogin = `${baseLogin}_${suffix++}`;
        }
        usedLogins.add(finalLogin);

        const stdId = `std-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
        const tempPass = generateTempPassword(8);

        const stdDoc: Student = {
          id: stdId,
          texnikumId,
          fullName,
          groupId: targetGroup.id,
          groupName: targetGroup.name,
          login: finalLogin,
          phone: String(r.phone || '+998').trim(),
          email: r.email?.trim() || undefined,
          status: 'Faol',
          averageGrade: 0,
          attendancePercent: 0,
          createdAt: today,
        };

        const usrDoc: UserAccount = {
          id: `usr-${stdId}`,
          texnikumId,
          login: finalLogin,
          passwordHash: hashPassword(tempPass),
          fullName,
          role: 'student',
          phone: stdDoc.phone,
          email: stdDoc.email,
          isActive: true,
          mustChangePassword: true,
          linkedEntityId: stdId,
          createdAt: today,
        };

        batchOps.push({
          type: 'set',
          collection: 'students',
          id: stdId,
          data: stdDoc as unknown as Record<string, unknown>,
        });
        batchOps.push({
          type: 'set',
          collection: 'users',
          id: usrDoc.id,
          data: usrDoc as unknown as Record<string, unknown>,
        });
        createdStudents.push(stdDoc);
        credentials.push({
          fullName,
          groupName: targetGroup.name,
          login: finalLogin,
          temporaryPassword: tempPass,
          role: 'student',
        });
      }

      if (createdStudents.length > 0) {
        await commitBatchedOps(batchOps);
        await writeAuditLog(
          texnikumId,
          session.fullName,
          session.role,
          'EXCEL_IMPORT',
          'Students',
          `Excel orqali ${createdStudents.length} ta o‘quvchi import qilindi`
        );
      }

      return res.json({
        success: true,
        data: createdStudents,
        credentials,
      });
    } catch (err: unknown) {
      console.error('[EXCEL IMPORT ERROR]', err);
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/students/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<Student>('students', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'O‘quvchi topilmadi.' });
      await deleteDocById('students', req.params.id);
      const db = getDb();
      const linkedUsers = await db
        .collection('users')
        .where('texnikumId', '==', existing.texnikumId || DEFAULT_TEXNIKUM_ID)
        .where('linkedEntityId', '==', req.params.id)
        .get();
      const userIdsToRevoke = [`usr-${req.params.id}`, ...linkedUsers.docs.map((d) => d.id)];
      await Promise.all([
        deleteDocById('users', `usr-${req.params.id}`).catch(() => {}),
        ...linkedUsers.docs.map((d) => d.ref.delete()),
        deleteSessionsByUserIds(userIdsToRevoke),
      ]);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- TEACHERS ---
app.post(
  '/api/teachers',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as Partial<Teacher> & { password?: string };
      if (!body.fullName?.trim() || !body.login?.trim()) {
        return res.status(400).json({ success: false, error: 'F.I.Sh va login kiritilishi shart.' });
      }

      const id = body.id?.trim() || `t-${Date.now()}`;
      const existing = await getDocById<Teacher>('teachers', id);

      const cleanLogin = body.login.trim().toLowerCase();
      const loginOk = await assertLoginAvailable(texnikumId, cleanLogin, { teacherId: id });
      if (!loginOk) {
        return res.status(409).json({
          success: false,
          error: `"${cleanLogin}" logini tizimda allaqachon mavjud. Boshqa login kiriting.`,
        });
      }

      const teacherDoc: Teacher = {
        id,
        texnikumId,
        fullName: body.fullName.trim(),
        login: cleanLogin,
        phone: body.phone?.trim() || '+998',
        email: body.email?.trim() || undefined,
        degree: body.degree?.trim() || 'O‘qituvchi',
        subjectIds: Array.isArray(body.subjectIds) ? body.subjectIds : [],
        subjectNames: Array.isArray(body.subjectNames) ? body.subjectNames : [],
        groupIds: Array.isArray(body.groupIds) ? body.groupIds : [],
        groupNames: Array.isArray(body.groupNames) ? body.groupNames : [],
        status: body.status || 'Faol',
        createdAt: existing?.createdAt || getTashkentToday(),
      };

      await saveDocById('teachers', id, teacherDoc as unknown as Record<string, unknown>);

      const db = getDb();
      const userSnap = await db
        .collection('users')
        .where('texnikumId', '==', texnikumId)
        .where('linkedEntityId', '==', id)
        .limit(1)
        .get();

      let generatedCredential: GeneratedCredential | undefined;
      if (userSnap.empty) {
        const tempPass = body.password?.trim() || generateTempPassword(8);
        const usrDoc: UserAccount = {
          id: `usr-${id}`,
          texnikumId,
          login: cleanLogin,
          passwordHash: hashPassword(tempPass),
          fullName: teacherDoc.fullName,
          role: 'teacher',
          phone: teacherDoc.phone,
          email: teacherDoc.email,
          isActive: teacherDoc.status === 'Faol',
          mustChangePassword: true,
          linkedEntityId: id,
          createdAt: teacherDoc.createdAt,
        };
        await saveDocById('users', usrDoc.id, usrDoc as unknown as Record<string, unknown>);
        generatedCredential = {
          fullName: teacherDoc.fullName,
          login: cleanLogin,
          temporaryPassword: tempPass,
          role: 'teacher',
        };
      } else {
        const uRef = userSnap.docs[0];
        const updates: Record<string, unknown> = {
          fullName: teacherDoc.fullName,
          login: cleanLogin,
          phone: teacherDoc.phone,
          email: teacherDoc.email,
          isActive: teacherDoc.status === 'Faol',
        };
        if (body.password?.trim()) {
          updates.passwordHash = hashPassword(body.password.trim());
          updates.mustChangePassword = true;
        }
        await uRef.ref.set(updates, { merge: true });
        if (teacherDoc.status !== 'Faol') {
          await deleteSessionsByUserIds([uRef.id]);
        }
      }

      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'OQITUVCHI_SAQLANDI',
        'Teachers',
        teacherDoc.fullName
      );

      return res.json({ success: true, data: teacherDoc, generatedCredential });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.post(
  '/api/teachers/:id/account',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const teacher = await getDocById<Teacher>('teachers', req.params.id);
      if (!teacher) {
        return res.status(404).json({ success: false, error: 'O‘qituvchi topilmadi.' });
      }
      const db = getDb();
      const linkedSnap = await db
        .collection('users')
        .where('texnikumId', '==', texnikumId)
        .where('linkedEntityId', '==', teacher.id)
        .limit(1)
        .get();
      if (!linkedSnap.empty) {
        return res.status(409).json({
          success: false,
          error: 'Ushbu o‘qituvchining tizim hisobi allaqachon mavjud.',
        });
      }

      const cleanLogin = teacher.login.trim().toLowerCase();
      const loginOk = await assertLoginAvailable(texnikumId, cleanLogin, { teacherId: teacher.id });
      if (!loginOk) {
        return res.status(409).json({
          success: false,
          error: `"${cleanLogin}" logini boshqa foydalanuvchi tomonidan band qilingan. Avval o‘qituvchi loginini yangilang.`,
        });
      }

      const tempPass = generateTempPassword(8);
      const usrDoc: UserAccount = {
        id: `usr-${teacher.id}`,
        texnikumId,
        login: cleanLogin,
        passwordHash: hashPassword(tempPass),
        fullName: teacher.fullName,
        role: 'teacher',
        phone: teacher.phone,
        email: teacher.email,
        isActive: teacher.status === 'Faol',
        mustChangePassword: true,
        linkedEntityId: teacher.id,
        createdAt: getTashkentToday(),
      };
      await saveDocById('users', usrDoc.id, usrDoc as unknown as Record<string, unknown>);
      return res.json({
        success: true,
        generatedCredential: {
          fullName: teacher.fullName,
          login: cleanLogin,
          temporaryPassword: tempPass,
          role: 'teacher',
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/teachers/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<Teacher>('teachers', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'O‘qituvchi topilmadi.' });
      await deleteDocById('teachers', req.params.id);
      const db = getDb();
      const linkedUsers = await db
        .collection('users')
        .where('texnikumId', '==', existing.texnikumId || DEFAULT_TEXNIKUM_ID)
        .where('linkedEntityId', '==', req.params.id)
        .get();
      const userIdsToRevoke = [`usr-${req.params.id}`, ...linkedUsers.docs.map((d) => d.id)];
      await Promise.all([
        deleteDocById('users', `usr-${req.params.id}`).catch(() => {}),
        ...linkedUsers.docs.map((d) => d.ref.delete()),
        deleteSessionsByUserIds(userIdsToRevoke),
      ]);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- SUBJECTS ---
app.post(
  '/api/subjects',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as Partial<Subject>;
      const id = body.id?.trim() || `subj-${Date.now()}`;
      const docData: Subject = {
        id,
        texnikumId,
        code: body.code || '',
        name: String(body.name || '').trim(),
        teacherIds: body.teacherIds || [],
        teacherNames: body.teacherNames || [],
        groupIds: body.groupIds || [],
        weeklyHours: Number(body.weeklyHours) || 2,
        totalHours: Number(body.totalHours) || 36,
        gradingSystem: body.gradingSystem || '5_ball',
        status: body.status || 'Faol',
      };
      await saveDocById('subjects', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/subjects/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<Subject>('subjects', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Fan topilmadi.' });
      await deleteDocById('subjects', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- TIMETABLE ---
app.post(
  '/api/timetable',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const lesson = req.body as TimetableLesson;
      const id = lesson.id?.trim() || `tt-${Date.now()}`;

      // Block double-booking a group in the same day + pairNumber slot
      const db = getDb();
      const slotSnap = await db
        .collection('schedules')
        .where('texnikumId', '==', texnikumId)
        .where('groupId', '==', lesson.groupId)
        .where('day', '==', lesson.day)
        .where('pairNumber', '==', Number(lesson.pairNumber))
        .get();

      const conflict = slotSnap.docs.find((d) => d.id !== id);
      if (conflict) {
        const cData = conflict.data() as TimetableLesson;
        return res.status(409).json({
          success: false,
          error: `"${lesson.groupName}" guruhi uchun ${lesson.day} ${lesson.pairNumber}-juftlikda "${cData.subjectName}" darsi allaqachon belgilangan.`,
        });
      }

      const docData: TimetableLesson = { ...lesson, id, texnikumId };
      await saveDocById('schedules', id, docData as unknown as Record<string, unknown>);
      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'DARS_JADVALI_TAHRIRLANDI',
        'Timetable',
        `${docData.groupName} - ${docData.day} ${docData.time}`
      );
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/timetable/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<TimetableLesson>('schedules', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Dars topilmadi.' });
      await deleteDocById('schedules', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- GRADES (Strictly teacher only; admin and student forbidden) ---
app.post('/api/grades', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const session = req.session!;
    if (session.role === 'admin') {
      return res.status(403).json({
        success: false,
        error: 'QAT’IY XAVFSIZLIK CHEKLOVI: Administrator baho qo‘ya olmaydi va o‘zgartira olmaydi. Bahoni faqat vakolatli o‘qituvchi qo‘yadi.',
      });
    }
    if (session.role === 'student') {
      return res.status(403).json({
        success: false,
        error: 'Talaba o‘ziga yoki boshqalarga baho qo‘ya olmaydi.',
      });
    }

    const texnikumId = DEFAULT_TEXNIKUM_ID;
    const body = req.body as GradeRecord;
    const id = body.id?.trim() || `grd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const student = await getDocById<Student>('students', body.studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Talaba topilmadi.' });
    }

    const targetGroupId = body.groupId || student.groupId;
    const assignment = await verifyTeacherAssignment(texnikumId, session, {
      groupId: targetGroupId,
      subjectId: body.subjectId,
    });
    if (!assignment.allowed) {
      return res.status(403).json({
        success: false,
        error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan bo‘yicha baho qo‘ya olasiz.',
      });
    }

    const docData: GradeRecord = {
      ...body,
      id,
      texnikumId,
      groupId: targetGroupId,
      groupName: body.groupName || student.groupName,
      teacherId: assignment.teacher?.id || session.linkedEntityId || session.userId,
      teacherName: assignment.teacher?.fullName || session.fullName,
      updatedAt: new Date().toISOString(),
    };
    await saveDocById('grades', id, docData as unknown as Record<string, unknown>);
    await recalculateStudentMetricsInDb(texnikumId, body.studentId);
    await writeAuditLog(
      texnikumId,
      docData.teacherName,
      session.role,
      "BAHO_QO'YILDI",
      'Grades',
      `${docData.studentName}: ${docData.subjectName} - ${docData.gradeValue} ball`
    );

    return res.json({ success: true, data: docData });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.delete('/api/grades/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const session = req.session!;
    if (session.role !== 'teacher') {
      return res.status(403).json({
        success: false,
        error: 'Bahoni faqat vakolatli o‘qituvchi o‘chira oladi.',
      });
    }
    const texnikumId = DEFAULT_TEXNIKUM_ID;
    const existing = await getDocById<GradeRecord>('grades', req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Baho topilmadi.' });

    const assignment = await verifyTeacherAssignment(texnikumId, session, {
      groupId: existing.groupId,
      subjectId: existing.subjectId,
    });
    if (!assignment.allowed) {
      return res.status(403).json({
        success: false,
        error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan bahosini o‘chira olasiz.',
      });
    }

    await deleteDocById('grades', req.params.id);
    await recalculateStudentMetricsInDb(texnikumId, existing.studentId);
    return res.json({ success: true });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// --- ATTENDANCE (Individual docs + batch safe concurrency) ---
app.post(
  '/api/attendance',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const rec = req.body as AttendanceRecord;
      const deterministicId =
        rec.id?.trim() ||
        `att_${rec.studentId}_${rec.date}_${rec.subjectId}_${rec.pairNumber}`;

      const student = await getDocById<Student>('students', rec.studentId);
      if (!student) {
        return res.status(404).json({ success: false, error: 'Talaba topilmadi.' });
      }

      const targetGroupId = rec.groupId || student.groupId;
      let resolvedTeacherId = rec.teacherId;
      let resolvedTeacherName = rec.teacherName;

      if (session.role === 'teacher') {
        const assignment = await verifyTeacherAssignment(texnikumId, session, {
          groupId: targetGroupId,
          subjectId: rec.subjectId,
          allowCuratorOnly: true,
        });
        if (!assignment.allowed) {
          return res.status(403).json({
            success: false,
            error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan bo‘yicha davomat belgilay olasiz.',
          });
        }
        resolvedTeacherId = assignment.teacher?.id || session.linkedEntityId || session.userId;
        resolvedTeacherName = assignment.teacher?.fullName || session.fullName;
      }

      const docData: AttendanceRecord = {
        ...rec,
        id: deterministicId,
        texnikumId,
        groupId: targetGroupId,
        groupName: rec.groupName || student.groupName,
        teacherId: resolvedTeacherId || session.userId,
        teacherName: resolvedTeacherName || session.fullName,
        updatedAt: new Date().toISOString(),
      };
      await saveDocById('attendance', deterministicId, docData as unknown as Record<string, unknown>);
      await recalculateStudentMetricsInDb(texnikumId, rec.studentId);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.post(
  '/api/attendance/batch',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const records = Array.isArray(req.body?.records) ? (req.body.records as AttendanceRecord[]) : [];
      if (records.length === 0) {
        return res.status(400).json({ success: false, error: 'Davomat yozuvlari bo‘sh.' });
      }

      const db = getDb();
      const tenantStudentsSnap = await db
        .collection('students')
        .where('texnikumId', '==', texnikumId)
        .get();
      const studentMap = new Map<string, Student>();
      tenantStudentsSnap.docs.forEach((d) => {
        studentMap.set(d.id, { ...(d.data() as Student), id: d.id });
      });

      let enforcedTeacherId: string | undefined;
      let enforcedTeacherName: string | undefined;
      if (session.role === 'teacher') {
        const checkedPairs = new Set<string>();
        for (const rec of records) {
          const st = studentMap.get(rec.studentId);
          const gId = rec.groupId || st?.groupId || '';
          const sId = rec.subjectId || '';
          const key = `${gId}::${sId}`;
          if (!checkedPairs.has(key)) {
            checkedPairs.add(key);
            const assignment = await verifyTeacherAssignment(texnikumId, session, {
              groupId: gId,
              subjectId: sId,
              allowCuratorOnly: true,
            });
            if (!assignment.allowed) {
              return res.status(403).json({
                success: false,
                error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan bo‘yicha davomat belgilay olasiz.',
              });
            }
            enforcedTeacherId = assignment.teacher?.id || session.linkedEntityId || session.userId;
            enforcedTeacherName = assignment.teacher?.fullName || session.fullName;
          }
        }
      }

      const batchOps: BatchWriteOp[] = [];
      const saved: AttendanceRecord[] = [];
      const now = new Date().toISOString();

      for (const rec of records) {
        const st = studentMap.get(rec.studentId);
        if (!st) {
          return res.status(404).json({
            success: false,
            error: 'Ro‘yxatda mavjud bo‘lmagan talaba aniqlandi.',
          });
        }
        const docId =
          rec.id?.trim() ||
          `att_${rec.studentId}_${rec.date}_${rec.subjectId}_${rec.pairNumber}`;
        const docData: AttendanceRecord = {
          ...rec,
          id: docId,
          texnikumId,
          groupId: rec.groupId || st.groupId,
          groupName: rec.groupName || st.groupName,
          teacherId: enforcedTeacherId || rec.teacherId || session.userId,
          teacherName: enforcedTeacherName || rec.teacherName || session.fullName,
          updatedAt: now,
        };
        batchOps.push({
          type: 'set',
          collection: 'attendance',
          id: docId,
          data: docData as unknown as Record<string, unknown>,
          merge: true,
        });
        saved.push(docData);
      }

      await commitBatchedOps(batchOps);

      const studentIds = Array.from(new Set(saved.map((r) => r.studentId)));
      await Promise.all(studentIds.map((id) => recalculateStudentMetricsInDb(texnikumId, id)));

      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'DAVOMAT_BELGILANDI',
        'Attendance',
        `${saved.length} ta o‘quvchi uchun davomat Firestore'ga saqlandi`
      );

      return res.json({ success: true, data: saved });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- TOPICS ---
app.post(
  '/api/topics',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as JournalLessonTopic;
      let resolvedTeacherId = body.teacherId || session.linkedEntityId || session.userId;

      if (session.role === 'teacher') {
        const assignment = await verifyTeacherAssignment(texnikumId, session, {
          groupId: body.groupId,
          subjectId: body.subjectId,
        });
        if (!assignment.allowed) {
          return res.status(403).json({
            success: false,
            error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan mavzusini kirita olasiz.',
          });
        }
        resolvedTeacherId = assignment.teacher?.id || session.linkedEntityId || session.userId;
      }

      const id = body.id?.trim() || `top-${Date.now()}`;
      const docData: JournalLessonTopic = {
        ...body,
        id,
        texnikumId,
        teacherId: resolvedTeacherId,
      };
      await saveDocById('topics', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- HOMEWORK ---
app.post(
  '/api/homework',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as HomeworkItem;
      let resolvedTeacherId = body.teacherId || session.linkedEntityId || session.userId;
      let resolvedTeacherName = body.teacherName || session.fullName;

      if (session.role === 'teacher') {
        const assignment = await verifyTeacherAssignment(texnikumId, session, {
          groupId: body.groupId,
          subjectId: body.subjectId,
        });
        if (!assignment.allowed) {
          return res.status(403).json({
            success: false,
            error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan bo‘yicha vazifa bera olasiz.',
          });
        }
        resolvedTeacherId = assignment.teacher?.id || session.linkedEntityId || session.userId;
        resolvedTeacherName = assignment.teacher?.fullName || session.fullName;
      }

      const id = body.id?.trim() || `hw-${Date.now()}`;
      const docData: HomeworkItem = {
        ...body,
        id,
        texnikumId,
        teacherId: resolvedTeacherId,
        teacherName: resolvedTeacherName,
      };
      await saveDocById('homework', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/homework/:id',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const existing = await getDocById<HomeworkItem>('homework', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Topilmadi.' });
      if (session.role === 'teacher') {
        const assignment = await verifyTeacherAssignment(texnikumId, session, {
          groupId: existing.groupId,
          subjectId: existing.subjectId,
        });
        if (!assignment.allowed) {
          return res.status(403).json({
            success: false,
            error: 'Siz faqat o‘zingizga biriktirilgan guruh va fan vazifasini o‘chira olasiz.',
          });
        }
      }
      await deleteDocById('homework', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- ANNOUNCEMENTS ---
app.post(
  '/api/announcements',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as AnnouncementItem;
      const id = body.id?.trim() || `ann-${Date.now()}`;

      const docData: AnnouncementItem = {
        ...body,
        id,
        texnikumId,
        authorName: session.fullName,
        authorRole: session.role,
      };
      await saveDocById('announcements', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/announcements/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<AnnouncementItem>('announcements', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Topilmadi.' });
      await deleteDocById('announcements', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- MATERIALS (Up to 25MB via chunked Firestore storage) ---
app.get('/api/materials', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const data = await listByTexnikum<GroupMaterial>('materials', DEFAULT_TEXNIKUM_ID);
    return res.json({ success: true, data });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/materials/:id/file', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const mat = await getDocById<GroupMaterial>('materials', req.params.id);
    if (!mat) return res.status(404).json({ success: false, error: 'Darslik topilmadi.' });

    const fileData = mat.fileData || (await loadMaterialFileData(mat.id));
    if (!fileData) {
      return res.status(404).json({ success: false, error: 'Fayl tarkibi topilmadi.' });
    }

    if (req.query.download === '1' && fileData.startsWith('data:')) {
      const commaIdx = fileData.indexOf(',');
      const meta = fileData.slice(5, commaIdx);
      const mime = meta.split(';')[0] || 'application/octet-stream';
      const b64 = fileData.slice(commaIdx + 1);
      const buf = Buffer.from(b64, 'base64');
      const safeName = encodeURIComponent(mat.fileName || `${mat.title}.${mat.fileType}`);
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${safeName}`);
      return res.send(buf);
    }

    return res.json({ success: true, fileData });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.post(
  '/api/materials',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const session = req.session!;
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as GroupMaterial;
      if (!body.title?.trim() || !body.subjectName?.trim() || !body.groupId) {
        return res.status(400).json({ success: false, error: 'Maydonlar to‘liq emas.' });
      }

      const id = body.id?.trim() || `mat-${Date.now()}`;
      let chunkCount = 0;
      const rawFileData = body.fileData;
      if (rawFileData) {
        if (rawFileData.length > 36 * 1024 * 1024) {
          return res.status(413).json({
            success: false,
            error: 'Fayl hajmi 25 MB limitidan oshib ketdi.',
          });
        }
        chunkCount = await saveMaterialChunks(id, texnikumId, rawFileData);
      }

      const { fileData: _omitted, ...metaOnly } = body;
      const matMeta: GroupMaterial = {
        ...metaOnly,
        id,
        texnikumId,
        author: session.fullName,
        chunkCount,
      };
      await saveDocById('materials', id, matMeta as unknown as Record<string, unknown>);
      await writeAuditLog(
        texnikumId,
        session.fullName,
        session.role,
        'MATERIAL_YUKLANDI',
        'Materials',
        `${matMeta.title} (${matMeta.fileSize || ''})`
      );

      return res.status(201).json({ success: true, data: matMeta });
    } catch (err: unknown) {
      console.error('[SAVE MATERIAL ERROR]', err);
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/materials/:id',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<GroupMaterial>('materials', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Topilmadi.' });
      await Promise.all([
        deleteDocById('materials', req.params.id),
        deleteMaterialChunks(req.params.id),
      ]);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- IMPORTANT DATES ---
app.post(
  '/api/important-dates',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as ImportantDateItem;
      const id = body.id?.trim() || `dt-${Date.now()}`;
      const docData: ImportantDateItem = { ...body, id, texnikumId };
      await saveDocById('importantDates', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/important-dates/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<ImportantDateItem>('importantDates', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Topilmadi.' });
      await deleteDocById('importantDates', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- TESTS & SERVER-SIDE TEST GRADING ---
app.post(
  '/api/tests',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as TestItem;
      const id = body.id?.trim() || `tst-${Date.now()}`;
      const docData: TestItem = { ...body, id, texnikumId };
      await saveDocById('tests', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/tests/:id',
  requireAuth,
  requireRoles('teacher', 'admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<TestItem>('tests', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Test topilmadi.' });
      await deleteDocById('tests', req.params.id);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// Server-side test answer grading (answers verified strictly on server)
app.post('/api/tests/:id/submit', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const session = req.session!;
    if (session.role !== 'student') {
      return res.status(403).json({
        success: false,
        error: 'Testni faqat o‘quvchi topshira oladi.',
      });
    }

    const texnikumId = DEFAULT_TEXNIKUM_ID;
    const test = await getDocById<TestItem>('tests', req.params.id);
    if (!test) return res.status(404).json({ success: false, error: 'Test topilmadi.' });

    const allStudents = await listByTexnikum<Student>('students', texnikumId);
    const student =
      allStudents.find((s) => s.id === session.linkedEntityId) ||
      allStudents.find((s) => s.login.toLowerCase() === session.login.toLowerCase());

    if (!student) {
      return res.status(403).json({
        success: false,
        error: 'Sizning o‘quvchi profilingiz topilmadi. Administratorga murojaat qiling.',
      });
    }
    if (student.groupId !== test.groupId) {
      return res.status(403).json({
        success: false,
        error: 'Bu test sizning guruhingiz uchun mo‘ljallanmagan.',
      });
    }

    const today = getTashkentToday();
    if (test.status !== 'Faol' || (test.startDate && today < test.startDate) || (test.endDate && today > test.endDate)) {
      return res.status(400).json({
        success: false,
        error: 'Ushbu test hozirda faol emas yoki topshirish muddati tugagan.',
      });
    }

    const studentId = student.id;
    const db = getDb();
    const existingAttemptSnap = await db
      .collection('testResults')
      .where('texnikumId', '==', texnikumId)
      .where('testId', '==', test.id)
      .where('studentId', '==', studentId)
      .limit(1)
      .get();

    if (!existingAttemptSnap.empty) {
      return res.status(409).json({
        success: false,
        error: 'Siz ushbu testni allaqachon topshirgansiz. Qayta topshirish mumkin emas.',
      });
    }

    const answers = (req.body?.answers || {}) as Record<string, number>;
    let correctCount = 0;
    const questions = test.questions || [];
    questions.forEach((q, idx) => {
      const chosen = answers[String(idx)] ?? answers[q.id];
      if (typeof chosen === 'number' && chosen === q.correctOptionIndex) {
        correctCount++;
      }
    });

    const totalQuestions = questions.length;
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const score =
      totalQuestions > 0
        ? Math.round((correctCount / totalQuestions) * test.maxScore * 10) / 10
        : 0;

    const resultId = `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const resultDoc: TestResultItem = {
      id: resultId,
      texnikumId,
      testId: test.id,
      studentId,
      studentName: student.fullName || session.fullName,
      groupId: test.groupId,
      score,
      maxScore: test.maxScore,
      percentage,
      passed: score >= test.passingScore,
      completedAt: getTashkentTimestampMinute(),
    };

    await saveDocById('testResults', resultId, resultDoc as unknown as Record<string, unknown>);
    await writeAuditLog(
      texnikumId,
      session.fullName,
      session.role,
      'TEST_TOPSHIRILDI',
      'Tests',
      `${test.title}: ${score}/${test.maxScore} ball (${percentage}%)`
    );

    return res.json({ success: true, data: resultDoc });
  } catch (err: unknown) {
    return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});

// --- USERS MANAGEMENT ---
app.post(
  '/api/users',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const body = req.body as Partial<UserAccount> & { password?: string };

      if (!body.fullName?.trim() || !body.login?.trim()) {
        return res.status(400).json({ success: false, error: 'F.I.Sh va login majburiy.' });
      }
      const requestedRole = (body.role as UserRole) || 'teacher';
      if (!ALLOWED_ROLES.includes(requestedRole)) {
        return res.status(400).json({ success: false, error: 'Noto‘g‘ri foydalanuvchi roli.' });
      }

      const id = body.id?.trim() || `usr-${Date.now()}`;
      const existing = await getDocById<UserAccount>('users', id);

      const cleanLogin = body.login.trim().toLowerCase();
      const loginOk = await assertLoginAvailable(texnikumId, cleanLogin, { userId: id });
      if (!loginOk) {
        return res.status(409).json({ success: false, error: 'Ushbu login tizimda allaqachon mavjud.' });
      }

      let generatedCredential: GeneratedCredential | undefined;
      let passwordHash = existing?.passwordHash || '';
      let mustChangePassword = existing?.mustChangePassword ?? true;

      if (!existing) {
        const tempPass = body.password?.trim() || generateTempPassword(8);
        passwordHash = hashPassword(tempPass);
        mustChangePassword = true;
        generatedCredential = {
          fullName: body.fullName.trim(),
          login: cleanLogin,
          temporaryPassword: tempPass,
          role: requestedRole,
        };
      } else if (body.password?.trim()) {
        passwordHash = hashPassword(body.password.trim());
        mustChangePassword = true;
      }

      const userDoc: UserAccount = {
        id,
        texnikumId,
        login: cleanLogin,
        passwordHash,
        fullName: body.fullName.trim(),
        role: requestedRole,
        phone: body.phone?.trim() || existing?.phone || '—',
        email: body.email?.trim() || existing?.email,
        isActive: body.isActive ?? existing?.isActive ?? true,
        mustChangePassword,
        linkedEntityId: body.linkedEntityId || existing?.linkedEntityId,
        createdAt: existing?.createdAt || getTashkentToday(),
        lastLogin: existing?.lastLogin,
      };

      await saveDocById('users', id, userDoc as unknown as Record<string, unknown>);
      if (!userDoc.isActive) {
        await deleteSessionsByUserIds([userDoc.id]);
      }

      return res.json({
        success: true,
        data: sanitizeUserForClient(userDoc),
        generatedCredential,
      });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.post(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<UserAccount>('users', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Foydalanuvchi topilmadi.' });

      const customPass = String(req.body?.newPassword || '').trim();
      const tempPass = customPass.length >= 6 ? customPass : generateTempPassword(8);
      await saveDocById('users', existing.id, {
        passwordHash: hashPassword(tempPass),
        mustChangePassword: true,
      });
      await clearFailedLogins(existing.texnikumId || DEFAULT_TEXNIKUM_ID, existing.login);

      return res.json({
        success: true,
        generatedCredential: {
          fullName: existing.fullName,
          login: existing.login,
          temporaryPassword: tempPass,
          role: existing.role,
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

app.delete(
  '/api/users/:id',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const existing = await getDocById<UserAccount>('users', req.params.id);
      if (!existing) return res.status(404).json({ success: false, error: 'Foydalanuvchi topilmadi.' });
      if (existing.login === 'admin') {
        return res.status(403).json({ success: false, error: 'Asosiy administrator hisobini o‘chirib bo‘lmaydi.' });
      }
      await Promise.all([
        deleteDocById('users', req.params.id),
        deleteSessionsByUserIds([req.params.id]),
      ]);
      return res.json({ success: true });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- SETTINGS ---
app.post(
  '/api/settings',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthedRequest, res: Response) => {
    try {
      const texnikumId = DEFAULT_TEXNIKUM_ID;
      const id = `settings_${texnikumId}`;
      const existing = await getDocById<AppSettings>('settings', id);
      const body = req.body as AppSettings;
      const logoVersion = existing?.logoVersion ?? body.logoVersion ?? 0;
      const docData: AppSettings = {
        ...body,
        id,
        texnikumId,
        logoVersion,
        logoUrl: `/api/logo?v=${logoVersion}`,
        useFirebaseBackend: true,
      };
      await saveDocById('settings', id, docData as unknown as Record<string, unknown>);
      return res.json({ success: true, data: docData });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
);

// --- SEO: Dynamic robots.txt and sitemap.xml ---
function resolveBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.type('text/plain');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  const lastMod = getTashkentToday();
  res.type('application/xml');
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      `  <url>\n` +
      `    <loc>${baseUrl}/</loc>\n` +
      `    <lastmod>${lastMod}</lastmod>\n` +
      `    <changefreq>daily</changefreq>\n` +
      `    <priority>1.0</priority>\n` +
      `  </url>\n` +
      `</urlset>\n`
  );
});

// --- Mount Vite (Dev) or Static Files (Prod) ---
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
