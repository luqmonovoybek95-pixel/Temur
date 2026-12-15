// Direct browser-to-Firestore SDK access is intentionally disabled by firestore.rules.
// All Firestore reads, writes, and file storage run securely through the Express backend (/api/*).

export function getFirebaseInstances() {
  return { app: null, auth: null, db: null, isConfigured: true };
}
