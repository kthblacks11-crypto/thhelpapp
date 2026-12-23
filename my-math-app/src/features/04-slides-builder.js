import { postWorker } from "../core/worker-client.js";
import { saveDraftHistory } from "./01-dashboard.js";

export function initSlidesBuilder() {
  const el = document.getElementById("section-slides");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>4. 수업 자료·슬라이드 빌더</h3>
      <input id="slide-topic" type="text" placeholder="단원/주제 (예: 지수함수와 로그함수 활용)" style="width:100%;margin-bottom:8px;" />
      <textarea id="slide-notes" rows="5" style="width:100%;" placeholder="핵심 개념, LaTeX 수식, 토론 활동 조건"></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;">
        <button id="slide-gen-btn" type="button">슬라이드 아웃라인 생성</button>
        <button id="slide-md-btn" type="button">Marp 마크다운 복사</button>
      </div>
      <pre id="slide-preview" style="white-space:pre-wrap;margin-top:10px;"></pre>
    </div>
  `;

  const previewEl = document.getElementById("slide-preview");

  document.getElementById("slide-gen-btn").addEventListener("click", async () => {
    const topic = document.getElementById("slide-topic").value.trim();
    const notes = document.getElementById("slide-notes").value;
    try {
      const res = await postWorker({
        action: "rule3_only",
        rulesOverride: ["rule3"],
        payload: { context: { kind: "slides_outline", topic, notes, format: "marp" } },
      });
      previewEl.textContent = res.json ? JSON.stringify(res.json, null, 2) : res.text;
      saveDraftHistory({ module: "슬라이드 빌더", title: topic || "수업 슬라이드" });
    } catch (err) {
      previewEl.textContent = `오류: ${err.message}`;
    }
  });

  document.getElementById("slide-md-btn").addEventListener("click", async () => {
    const md = `---\nmarp: true\n---\n\n${previewEl.textContent || ""}`;
    await navigator.clipboard?.writeText(md);
    alert("Marp 형식으로 복사했습니다.");
  });
}