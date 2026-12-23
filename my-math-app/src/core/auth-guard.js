// ==========================================
// 👑 시스템 관리자 및 권한 설정
// ==========================================
export const ADMIN_EMAILS = [
  "kthblacks11@gmail.com",
  "blacks9155@gmail.com",
  "shs26_11011@g.cnees.kr",
];

let currentUserRole = "guest"; // 'admin' | 'user'
let currentUserGroup = "math";

const firebaseConfig = {
  apiKey: "AIzaSyD-vPmRE3e4bOC2bn0XR5bMUjpe1S4IfHA",
  authDomain: "thhelpapp.firebaseapp.com",
  projectId: "thhelpapp",
  storageBucket: "thhelpapp.firebasestorage.app",
  messagingSenderId: "957692489480",
  appId: "1:957692489480:web:4332d78e1f3f33fa0d06bd",
  measurementId: "G-7GQMB3M4CB",
};

const firebaseGlobal = window.firebase;
if (!firebaseGlobal) {
  throw new Error("Firebase compat SDK가 index.html에 먼저 로드되어야 합니다.");
}
if (!firebaseGlobal.apps.length) {
  firebaseGlobal.initializeApp(firebaseConfig);
}

export const db = firebaseGlobal.firestore();
export const auth = firebaseGlobal.auth();
export const storage = firebaseGlobal.storage();
export const provider = new firebaseGlobal.auth.GoogleAuthProvider();

db.enablePersistence().catch((err) => {
  console.warn("오프라인 캐시 활성화 실패:", err.code);
});

const CURRENT_VERSION = "1.3.1";
let feedbackUnsubscribe = null;
let onAuthenticatedCallback = null;

// 비로그인 사용자 전역 클릭 차단 (캡처링 방어막)
document.addEventListener(
  "click",
  async (e) => {
    if (auth.currentUser) return;
    if (e.target.closest("#login-btn")) return;

    const isInteractive = e.target.closest(
      "button, a, input, select, textarea, .card, .tab-btn, .group-btn, .check-item, .dict-accordion-header, .quiz-container"
    );

    if (isInteractive) {
      e.preventDefault();
      e.stopPropagation();
      alert("구글로 로그인 후 이용할 수 있습니다.");
      setTimeout(async () => {
        try {
          await auth.signInWithPopup(provider);
        } catch (error) {
          console.error("로그인 실패 또는 취소:", error);
        }
      }, 10);
    }
  },
  true
);

export function startAppVersionCheck() {
  db.collection("system_config")
    .doc("version_control")
    .get()
    .then((doc) => {
      if (!doc.exists) return;
      const serverVersion = doc.data().latest_version;
      if (sessionStorage.getItem("update_tried_for_" + serverVersion)) return;

      if (serverVersion && CURRENT_VERSION !== serverVersion) {
        const hour = new Date().getHours();
        const isDayTime = hour >= 8 && hour <= 17;
        const shouldReload = isDayTime
          ? confirm("🚀 시스템이 업데이트되었습니다!\n지금 바로 새로고침 하시겠습니까?")
          : true;

        if (shouldReload) {
          sessionStorage.setItem("update_tried_for_" + serverVersion, "true");
          window.location.reload(true);
        }
      }
    })
    .catch((err) => console.log("버전 체크 중 에러:", err));
}

export async function handleLogin() {
  try {
    await auth.signInWithPopup(provider);
  } catch (error) {
    alert("로그인에 실패했습니다.");
  }
}

export function handleLogout() {
  if (confirm("로그아웃 하시겠습니까?")) auth.signOut();
}

export async function handleDeleteAccount() {
  const user = auth.currentUser;
  if (!user) return alert("로그인 상태가 아닙니다.");

  if (
    !confirm(
      "정말로 탈퇴하시겠습니까?\n프로필, 체크리스트, 수업일지, 폴더 데이터가 삭제됩니다."
    )
  ) {
    return;
  }

  try {
    const uid = user.uid;
    const email = user.email;

    await db.collection("user_profiles").doc(uid).delete();
    await db.collection("user_checklists").doc(uid).delete();
    await db.collection("user_journals").doc(uid).delete();

    const snap = await db
      .collection("user_projects")
      .where("ownerEmail", "==", email)
      .get();
    const batch = db.batch();
    snap.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();

    await user.delete();
    alert("회원 탈퇴 및 개인 데이터 삭제가 완료되었습니다.");
    window.location.reload();
  } catch (error) {
    if (error.code === "auth/requires-recent-login") {
      alert("보안을 위해 재로그인이 필요합니다.");
    } else {
      alert("탈퇴 처리 중 오류: " + error.message);
    }
  }
}

export function initAuthGuard(onAuthenticated) {
  onAuthenticatedCallback = onAuthenticated;

  auth.onAuthStateChanged(async (user) => {
    const loginBtn = document.getElementById("login-btn");
    const logoutBtn = document.getElementById("logout-btn");
    const deleteAccountBtn = document.getElementById("delete-account-btn");
    const userInfo = document.getElementById("user-info");
    const adminFeedbackBtn = document.getElementById("admin-feedback-btn");
    const adminModeBtn = document.getElementById("admin-mode-btn");
    const curriculumSelector = document.querySelector(".curriculum-selector");

    if (user) {
      // 기존 main.js에서 참조하던 미선언 dbLoadPromise/isDbLoaded 대신 안전 가드
      if (typeof window.loadStandardsFromDB === "function" && !window.__standardsLoaded) {
        window.__standardsLoaded = true;
        await window.loadStandardsFromDB();
      }

      try {
        await db
          .collection("user_login_logs")
          .doc(user.uid)
          .set(
            {
              email: user.email,
              nickname: user.displayName || "선생님",
              lastLogin: firebaseGlobal.firestore.FieldValue.serverTimestamp(),
              loginCount: firebaseGlobal.firestore.FieldValue.increment(1),
            },
            { merge: true }
          );
      } catch (err) {
        console.warn("로그인 이력 기록 실패:", err);
      }

      if (loginBtn) loginBtn.style.display = "none";
      if (logoutBtn) logoutBtn.style.display = "inline-block";
      if (deleteAccountBtn) deleteAccountBtn.style.display = "inline-block";
      if (userInfo) userInfo.innerText = `${user.displayName} 선생님 환영합니다.`;
      startAppVersionCheck();

      const isAdmin = ADMIN_EMAILS.includes(user.email);
      currentUserRole = isAdmin ? "admin" : "user";

      if (isAdmin) {
        if (curriculumSelector) curriculumSelector.style.display = "flex";
        if (adminModeBtn) adminModeBtn.style.display = "inline-block";
        if (adminFeedbackBtn) {
          adminFeedbackBtn.style.display = "inline-block";
          if (feedbackUnsubscribe) feedbackUnsubscribe();
          feedbackUnsubscribe = db
            .collection("developer_feedback")
            .onSnapshot((snapshot) => {
              const badge = document.getElementById("admin-fb-badge");
              if (!badge) return;
              const lastChecked = parseInt(
                localStorage.getItem("admin_last_checked_feedback") || "0",
                10
              );
              let newCount = 0;
              snapshot.forEach((doc) => {
                const t = doc.data().timestamp?.toMillis?.() ?? Date.now();
                if (t > lastChecked) newCount++;
              });
              badge.innerText = String(newCount);
              badge.style.display = newCount > 0 ? "flex" : "none";
            });
        }
      } else {
        document.querySelectorAll(".group-btn").forEach((btn) => {
          btn.style.display = "none";
        });
        if (adminFeedbackBtn) adminFeedbackBtn.style.display = "none";
        if (adminModeBtn) adminModeBtn.style.display = "none";

        const profileDoc = await db.collection("user_profiles").doc(user.uid).get();
        if (profileDoc.exists && profileDoc.data().mainGroup) {
          currentUserGroup = profileDoc.data().mainGroup;
          if (typeof window.changeGroup === "function") {
            window.changeGroup(currentUserGroup);
          }
        } else {
          const modal = document.getElementById("subject-selection-modal");
          if (modal) modal.style.display = "flex";
        }
      }

      if (typeof onAuthenticatedCallback === "function") {
        onAuthenticatedCallback(user, currentUserRole);
      }
    } else {
      if (loginBtn) loginBtn.style.display = "inline-block";
      if (logoutBtn) logoutBtn.style.display = "none";
      if (deleteAccountBtn) deleteAccountBtn.style.display = "none";
      if (userInfo) userInfo.innerText = "로그인이 필요합니다.";
      if (adminFeedbackBtn) adminFeedbackBtn.style.display = "none";
      if (adminModeBtn) adminModeBtn.style.display = "none";
      const modal = document.getElementById("subject-selection-modal");
      if (modal) modal.style.display = "none";
      if (feedbackUnsubscribe) {
        feedbackUnsubscribe();
        feedbackUnsubscribe = null;
      }
    }
  });
}

// 레거시 HTML onclick 호환용 최소 브릿지 (나중에 HTML 이벤트 정리 후 제거 가능)
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.handleDeleteAccount = handleDeleteAccount;