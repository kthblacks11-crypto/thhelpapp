import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import { saveDraftHistory } from "./01-dashboard.js";

const BANNED_WORDS = ["최고", "천재", "1등", "완벽한"];

function validateRecordText(text, maxChars = 500) {
  const flags = [];
  if (text.length > maxChars) flags.push(`글자수 초과 (${text.length}/${maxChars}자)`);
  const hits = BANNED_WORDS.filter((w) => text.includes(w));
  if (hits.length) flags.push(`금칙어 점검: ${hits.join(", ")}`);
  return flags;
}

export function initRecordsStudio() {
  const el = document.getElementById("section-records");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>2. 생기부·세특 스튜디오</h3>
      <label>성취기준·평가준거 프리셋</label>
      <input id="rec-preset" type="text" value="[12수학1-01-01] 등차수열과 등비수열" style="width:100%;margin:6px 0 10px;" />
      <label>관찰 메모 / CSV 행 입력 (한 줄에 1명)</label>
      <textarea id="rec-input" rows="5" style="width:100%;" placeholder="홍길동, 모둠 토론 주도, 수식 증명 발표"></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
        <button id="rec-check-btn" type="button">로컬 글자수·금칙어 검증</button>
        <button id="rec-ai-btn" type="button">AI 세특 초안 생성 (POST)</button>
        <button id="rec-copy-btn" type="button">나이스용 복사</button>
      </div>
      <div id="rec-flags" style="margin-top:8px;"></div>
      <pre id="rec-output" style="white-space:pre-wrap;margin-top:10px;"></pre>
    </div>
  `;

  const outEl = document.getElementById("rec-output");
  const flagsEl = document.getElementById("rec-flags");

  document.getElementById("rec-check-btn").addEventListener("click", () => {
    const text = document.getElementById("rec-input").value;
    const flags = validateRecordText(text);
    flagsEl.innerHTML = flags.length
      ? flags.map((f) => `<span class="flag-badge">${f}</span>`).join("")
      : `<span class="flag-badge">검증 통과</span>`;
  });

  document.getElementById("rec-ai-btn").addEventListener("click", async () => {
    const preset = document.getElementById("rec-preset").value;
    const raw = document.getElementById("rec-input").value;
    const { masked, restore } = maskSensitiveText(raw);
    try {
      const res = await postWorker({
        action: "generate_doc",
        rulesOverride: ["rule1"],
        payload: {
          context: {
            kind: "sebuk_record",
            preset,
            notes: masked,
            tone: "객관적 관찰·성장 중심, 500자 이내",
          },
        },
      });
      const finalText = restore(res.json ? JSON.stringify(res.json, null, 2) : res.text);
      outEl.textContent = finalText;
      saveDraftHistory({ module: "세특 스튜디오", title: preset });
    } catch (err) {
      outEl.textContent = `오류: ${err.message}`;
    }
  });

  document.getElementById("rec-copy-btn").addEventListener("click", async () => {
    await navigator.clipboard?.writeText(outEl.textContent || "");
    alert("클립보드에 복사했습니다.");
  });
}