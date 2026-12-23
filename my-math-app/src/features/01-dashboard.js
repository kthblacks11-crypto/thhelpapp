import { getApiKey, WORKER_URL } from "../core/worker-client.js";

const HISTORY_KEY = "thhelpapp_draft_history_v1";

export function saveDraftHistory(entry) {
  const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  list.unshift({ id: Date.now(), time: new Date().toLocaleString("ko-KR"), ...entry });
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
}

export function initDashboard() {
  const el = document.getElementById("section-dashboard");
  if (!el) return;

  const hasKey = Boolean(getApiKey());
  const storageKb = Math.round(
    JSON.stringify(localStorage).length / 1024
  );
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");

  el.innerHTML = `
    <div class="panel">
      <h3>1. 대시보드 (홈)</h3>
      <p>API 키 상태: <strong>${hasKey ? "등록됨 (BYOK)" : "미등록 — 7. 설정에서 등록"}</strong> · 로컬 저장소 약 ${storageKb} KB</p>
      <p style="font-size:0.85rem;color:#475569;word-break:break-all;">백엔드 엔드포인트: ${WORKER_URL}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <button type="button" class="tab-btn" data-jump="records">세특 스튜디오</button>
        <button type="button" class="tab-btn" data-jump="official-doc">공문·기안문 에디터</button>
        <button type="button" class="tab-btn" data-jump="classroom">자리 배치·예산(No-API)</button>
        <button type="button" class="tab-btn" data-jump="settings">API·품의서 검토</button>
      </div>
    </div>
    <div class="panel">
      <h4>최근 초안 히스토리</h4>
      ${
        history.length
          ? `<ul>${history
              .slice(0, 8)
              .map((h) => `<li>[${h.time}] <strong>${h.module || "초안"}</strong>: ${h.title || ""}</li>`)
              .join("")}</ul>`
          : "<p>저장된 초안이 아직 없습니다.</p>"
      }
    </div>
  `;

  el.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.jump;
      document.querySelector(`#workspace-nav .tab-btn[data-section="${target}"]`)?.click();
    });
  });
}