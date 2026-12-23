const DB_NAME = "thhelpapp_secret_notebook_v1";
const STORE_NAME = "behavior_drafts";
const LS_PREFIX = "thhelpapp_behavior_v1_";

function openNotebookDB() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function buildDraftKey(uid, schoolLevel, grade, classNo) {
  const owner = uid || "guest_local";
  return `${owner}__${schoolLevel || "고등"}__${grade || "1"}__${classNo || "1"}`;
}

export function computePayloadHash(obj) {
  const str = JSON.stringify(obj);
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

/**
 * 개인 컴퓨터 '비밀수첩'에 즉시 저장 (Firestore 쓰기 유발 안 함)
 */
export async function saveSecretNotebook(key, record) {
  const payload = {
    key,
    updatedAt: Date.now(),
    hash: computePayloadHash(record.students || []),
    ...record,
  };
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(payload));
  } catch (_) {}

  const db = await openNotebookDB();
  if (!db) return payload;

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(payload);
    tx.oncomplete = () => resolve(payload);
    tx.onerror = () => resolve(payload);
  });
}

export async function loadSecretNotebook(key) {
  const db = await openNotebookDB();
  if (db) {
    const fromIdb = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (fromIdb) return fromIdb;
  }
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

/**
 * Firestore 개인 서랍 저장 (변경된 경우에만 쓰기)
 */
const BACKUP_PREFIX = "thhelpapp_backup_snapshot_";

function writeBackupSnapshot(storageKey, record) {
  try {
    localStorage.setItem(
      BACKUP_PREFIX + storageKey,
      JSON.stringify({ savedAt: new Date().toISOString(), record })
    );
  } catch (_) {}
}

/**
 * Firestore 개인 서랍 저장 (교체 대상)
 * - collectionName 기본값은 "behavior_drawers" (기존 데이터 경로 유지)
 * - students가 비어 있으면 기존 클라우드 서랍을 덮어쓰지 않고 보호
 */
export async function saveCloudBehaviorDrawer(
  drawerId,
  record,
  lastSyncedHash = "",
  collectionName = "behavior_drawers"
) {
  const auth = window.firebase?.auth?.();
  const db = window.firebase?.firestore?.();
  const user = auth?.currentUser;
  if (!user || !db) {
    return { skipped: true, reason: "NO_AUTH_OR_DB" };
  }

  const students = Array.isArray(record?.students) ? record.students : [];
  if (students.length === 0) {
    return { skipped: true, reason: "EMPTY_STUDENTS_GUARD" };
  }

  const hash = computePayloadHash(students);
  if (lastSyncedHash && lastSyncedHash === hash) {
    return { skipped: true, reason: "UNCHANGED", hash };
  }

  // 클라우드 쓰기 직전 로컬 스냅샷 1차 확보
  writeBackupSnapshot(`${user.uid}_${collectionName}_${drawerId}`, record);

  const ref = db
    .collection("users")
    .doc(user.uid)
    .collection(collectionName)
    .doc(drawerId);

  await ref.set(
    {
      uid: user.uid,
      email: user.email || "",
      drawerId,
      collectionName,
      title: record.title || drawerId,
      schoolLevel: record.schoolLevel || "고등학교",
      grade: record.grade || "1",
      classNo: record.classNo || "1",
      subject: record.subject || "",
      hash,
      studentCount: students.length,
      students,
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { skipped: false, hash };
}

export async function listCloudBehaviorDrawers(collectionName = "behavior_drawers") {
  const auth = window.firebase?.auth?.();
  const db = window.firebase?.firestore?.();
  const user = auth?.currentUser;
  if (!user || !db) return [];

  const snap = await db
    .collection("users")
    .doc(user.uid)
    .collection(collectionName)
    .orderBy("updatedAt", "desc")
    .limit(20)
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}