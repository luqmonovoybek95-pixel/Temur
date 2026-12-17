import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps, getApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface FirebaseAppletConfig {
  projectId: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');

let cachedConfig: FirebaseAppletConfig | null = null;
let firebaseApp: App | null = null;
let firestoreDb: Firestore | null = null;

export function loadFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json fayli topilmadi');
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId) {
    throw new Error('firebase-applet-config.json ichida projectId ko‘rsatilmagan');
  }
  cachedConfig = parsed;
  return parsed;
}

export function getDb(): Firestore {
  if (firestoreDb) return firestoreDb;
  const cfg = loadFirebaseConfig();
  firebaseApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId: cfg.projectId,
        storageBucket: cfg.storageBucket || undefined,
      });

  firestoreDb =
    cfg.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)'
      ? getFirestore(firebaseApp, cfg.firestoreDatabaseId)
      : getFirestore(firebaseApp);

  return firestoreDb;
}

export async function runHealthProbe(): Promise<{
  status: 'ok';
  database: 'firestore';
  projectId: string;
  databaseId: string;
  timestamp: string;
}> {
  const cfg = loadFirebaseConfig();
  const db = getDb();
  const ref = db.collection('systemMeta').doc('healthProbe');
  const probePayload = {
    status: 'ok',
    checkedAt: new Date().toISOString(),
    nonce: Math.random().toString(36).slice(2, 10),
  };
  await ref.set(probePayload);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.nonce !== probePayload.nonce) {
    throw new Error('Firestore sinov yozuvini qayta o‘qishda nomuvofiqlik');
  }
  return {
    status: 'ok',
    database: 'firestore',
    projectId: cfg.projectId,
    databaseId: cfg.firestoreDatabaseId || '(default)',
    timestamp: probePayload.checkedAt,
  };
}

export async function listByTexnikum<T extends object>(
  collectionName: string,
  texnikumId: string
): Promise<T[]> {
  const db = getDb();
  const snap = await db.collection(collectionName).where('texnikumId', '==', texnikumId).get();
  return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
}

export async function listAllDocs<T extends object>(
  collectionName: string
): Promise<T[]> {
  const db = getDb();
  const snap = await db.collection(collectionName).get();
  return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
}

export async function getDocById<T extends object>(
  collectionName: string,
  id: string
): Promise<T | null> {
  const db = getDb();
  const snap = await db.collection(collectionName).doc(id).get();
  if (!snap.exists) return null;
  return { ...(snap.data() as T), id: snap.id };
}

export async function saveDocById<T extends object>(
  collectionName: string,
  id: string,
  data: T
): Promise<T> {
  const db = getDb();
  const cleanData = stripUndefined({ ...data, id });
  await db
    .collection(collectionName)
    .doc(id)
    .set(cleanData as Record<string, unknown>, { merge: true });
  return cleanData as T;
}

export async function deleteDocById(collectionName: string, id: string): Promise<void> {
  const db = getDb();
  await db.collection(collectionName).doc(id).delete();
}

export interface BatchWriteOp {
  type: 'set' | 'delete';
  collection: string;
  id: string;
  data?: Record<string, unknown>;
  merge?: boolean;
}

export async function commitBatchedOps(ops: BatchWriteOp[]): Promise<void> {
  if (ops.length === 0) return;
  const db = getDb();
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of slice) {
      const ref = db.collection(op.collection).doc(op.id);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else {
        batch.set(ref, stripUndefined(op.data || {}), op.merge ? { merge: true } : {});
      }
    }
    await batch.commit();
  }
}

export function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (obj && typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return obj;
}

// Chunk large base64 material payloads (up to 25 MB) into < 600 KB Firestore documents
const CHUNK_CHAR_LIMIT = 550000;

export async function saveMaterialChunks(
  materialId: string,
  texnikumId: string,
  fileData: string
): Promise<number> {
  const db = getDb();
  // Remove previous chunks for this material
  const existing = await db
    .collection('materialChunks')
    .where('materialId', '==', materialId)
    .get();
  if (!existing.empty) {
    const delBatch = db.batch();
    existing.docs.forEach((d) => delBatch.delete(d.ref));
    await delBatch.commit();
  }

  const totalChunks = Math.ceil(fileData.length / CHUNK_CHAR_LIMIT);
  // Firestore batch max is 500 ops; 25MB base64 is ~35MB chars => ~64 chunks, well under 500
  const batch = db.batch();
  for (let i = 0; i < totalChunks; i++) {
    const slice = fileData.slice(i * CHUNK_CHAR_LIMIT, (i + 1) * CHUNK_CHAR_LIMIT);
    const chunkId = `${materialId}_chunk_${i}`;
    batch.set(db.collection('materialChunks').doc(chunkId), {
      id: chunkId,
      materialId,
      texnikumId,
      index: i,
      data: slice,
    });
  }
  await batch.commit();
  return totalChunks;
}

export async function loadMaterialFileData(materialId: string): Promise<string | null> {
  const db = getDb();
  const snap = await db
    .collection('materialChunks')
    .where('materialId', '==', materialId)
    .get();
  if (snap.empty) return null;
  const docs = snap.docs
    .map((d) => d.data() as { index: number; data: string })
    .sort((a, b) => a.index - b.index);
  return docs.map((d) => d.data).join('');
}

export async function deleteMaterialChunks(materialId: string): Promise<void> {
  const db = getDb();
  const snap = await db
    .collection('materialChunks')
    .where('materialId', '==', materialId)
    .get();
  if (snap.empty) return;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
