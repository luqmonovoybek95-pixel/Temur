import { getDb, stripUndefined } from './db.ts';
import { hashPassword, generateTempPassword } from './auth.ts';
import {
  INITIAL_SETTINGS,
  INITIAL_GROUPS,
  INITIAL_TEACHERS,
  INITIAL_SUBJECTS,
  INITIAL_STUDENTS,
  INITIAL_USER_ACCOUNTS,
  INITIAL_TIMETABLE,
  INITIAL_GRADES,
  INITIAL_ATTENDANCE,
  INITIAL_HOMEWORKS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_TOPICS,
  INITIAL_AUDIT_LOGS,
  INITIAL_MATERIALS,
  INITIAL_IMPORTANT_DATES,
  INITIAL_TESTS,
  INITIAL_TEST_RESULTS,
} from '../src/services/initialData.ts';
import type { UserAccount } from '../src/types/index.ts';

export const DEFAULT_TEXNIKUM_ID = 'tex-syt';
const SEED_DOC_ID = 'seed_v1';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeedOnce().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

async function commitInBatches(
  ops: Array<{ collection: string; id: string; data: Record<string, unknown> }>
): Promise<void> {
  const db = getDb();
  const BATCH_SIZE = 400;
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const slice = ops.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const op of slice) {
      batch.set(db.collection(op.collection).doc(op.id), stripUndefined(op.data));
    }
    await batch.commit();
  }
}

async function runSeedOnce(): Promise<void> {
  const db = getDb();
  const seedRef = db.collection('systemMeta').doc(SEED_DOC_ID);
  const seedSnap = await seedRef.get();
  if (seedSnap.exists && seedSnap.data()?.seeded === true) {
    return;
  }

  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
  const ops: Array<{ collection: string; id: string; data: Record<string, unknown> }> = [];

  ops.push({
    collection: 'settings',
    id: `settings_${DEFAULT_TEXNIKUM_ID}`,
    data: {
      ...INITIAL_SETTINGS,
      id: `settings_${DEFAULT_TEXNIKUM_ID}`,
      texnikumId: DEFAULT_TEXNIKUM_ID,
      logoVersion: 0,
      useFirebaseBackend: true,
    },
  });

  // Seed initial users with scrypt hashes (NEVER hardcoded admin123/teacher123/student123)
  for (const u of INITIAL_USER_ACCOUNTS) {
    const isAdmin = u.role === 'admin';
    const rawPass = isAdmin && envAdminPass ? envAdminPass : generateTempPassword(12);
    const seededUser: UserAccount = {
      ...u,
      texnikumId: DEFAULT_TEXNIKUM_ID,
      passwordHash: isAdmin && !envAdminPass ? '' : hashPassword(rawPass),
      mustChangePassword: !isAdmin,
    };
    ops.push({
      collection: 'users',
      id: seededUser.id,
      data: seededUser as unknown as Record<string, unknown>,
    });
  }

  const mapTenant = <T extends { id: string }>(col: string, list: T[]) => {
    for (const item of list) {
      ops.push({
        collection: col,
        id: item.id,
        data: { ...item, texnikumId: DEFAULT_TEXNIKUM_ID } as unknown as Record<string, unknown>,
      });
    }
  };

  mapTenant('groups', INITIAL_GROUPS);
  mapTenant('teachers', INITIAL_TEACHERS);
  mapTenant('subjects', INITIAL_SUBJECTS);
  mapTenant('students', INITIAL_STUDENTS);
  mapTenant('schedules', INITIAL_TIMETABLE);
  mapTenant('grades', INITIAL_GRADES);
  mapTenant('attendance', INITIAL_ATTENDANCE);
  mapTenant('homework', INITIAL_HOMEWORKS);
  mapTenant('announcements', INITIAL_ANNOUNCEMENTS);
  mapTenant('topics', INITIAL_TOPICS);
  mapTenant('auditLogs', INITIAL_AUDIT_LOGS);
  mapTenant('materials', INITIAL_MATERIALS);
  mapTenant('importantDates', INITIAL_IMPORTANT_DATES);
  mapTenant('tests', INITIAL_TESTS);
  mapTenant('testResults', INITIAL_TEST_RESULTS);

  await commitInBatches(ops);
  await seedRef.set({
    seeded: true,
    seededAt: new Date().toISOString(),
    defaultTexnikumId: DEFAULT_TEXNIKUM_ID,
  });
}
