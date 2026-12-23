import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import { runClientDocChecks } from "../rules/doc-rule-engine.js";

const INITIAL_TEMPLATE = [
  "제목: [기안 제목 입력]",
  "수신: [담당 부서 또는 수신자 참조]",
  "",
  "1. 추진 근거 및 목적",
  "   가. ",
  "2. 추진 내용",
  "   가. 일시: ",
  "   나. 장소: ",
  "   다. 대상: ",
  "3. 예산(해당 시)",
  "   가. ",
  "",
  "붙임  [붙임 자료명]",
  "",
  "  끝.",
].join("\n");

function formatResultPayload(res) {
  if (res.json && typeof res.json === "object" && res.json.draftText) {
    return {
      draftText: res.json.draftText,
      missingItems: Array.isArray(res.json.missingItems) ? res.json.missingItems : [],
      changes: Array.isArray(res.json.changes) ? res.json.changes : [],
    };
  }
  return {
    draftText: res.text || "",
    missingItems: [],
    changes: [],
  };
}

export function initOfficialDoc() {
  const el = document.getElementById("section-official-doc");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>3. 공문·계획서 에디터 (좌우 변환)</h3>
      <div class="official-toolbar">
        <select id="doc-mode">
          <option value="fill_missing">기존 기안문 보완 (MISSING_FILL)</option>
          <option value="generate_doc">초기 기안문 작성 (FROM_SCRATCH)</option>
          <option value="validate_doc">규칙 위반 검수 (VALIDATE)</option>
        </select>
        <button id="doc-template-btn" type="button">초기 양식 넣기</button>
        <button id="doc-copy-btn" type="button">우측 기안문 복사</button>
      </div>

      <div class="official-split">
        <div class="official-pane">
          <strong>좌측: 기존 기안문 / 작성 조건</strong>
          <textarea id="doc-input" placeholder="기존 기안문을 붙여넣거나, 작성할 행사·목적·일시·장소를 입력하세요."></textarea>
          <div id="doc-flags"></div>
        </div>

        <div class="official-arrow-col">
          <button id="doc-convert-btn" class="official-convert-btn" type="button" title="규칙 적용 후 우측으로 변환">→</button>
          <span id="doc-status" style="font-size:0.8rem;color:#475569;">대기</span>
        </div>

        <div class="official-pane">
          <strong>우측: 규칙 반영 기안문</strong>
          <div id="doc-output" class="official-output">화살표(→)를 누르면 규칙이 반영된 기안문이 표시됩니다.</div>
        </div>
      </div>

      <div id="doc-changes" class="official-changes" style="display:none;"></div>
    </div>
  `;

  const modeEl = document.getElementById("doc-mode");
  const inputEl = document.getElementById("doc-input");
  const outputEl = document.getElementById("doc-output");
  const flagsEl = document.getElementById("doc-flags");
  const changesEl = document.getElementById("doc-changes");
  const statusEl = document.getElementById("doc-status");
  const convertBtn = document.getElementById("doc-convert-btn");

  document.getElementById("doc-template-btn").addEventListener("click", () => {
    inputEl.value = INITIAL_TEMPLATE;
  });

  convertBtn.addEventListener("click", async () => {
    const raw = inputEl.value.trim();
    if (!raw) {
      alert("좌측에 기안문 또는 작성 조건을 먼저 입력하세요.");
      return;
    }

    const mode = modeEl.value;
    const clientFlags = runClientDocChecks(raw);
    flagsEl.innerHTML = clientFlags.length
      ? clientFlags.map((f) => `<span class="flag-badge">${f}</span>`).join("")
      : `<span class="flag-badge">1차 형식 점검 통과</span>`;

    const { masked, restore } = maskSensitiveText(raw);
    convertBtn.disabled = true;
    statusEl.textContent = "변환 중...";

    try {
      const res = await postWorker({
        action: mode,
        rulesOverride: ["rule1", "rule2", "rule4", "rule5", "official_format"],
        payload: {
          draftText: masked,
          context: { mode, docKind: "official_draft", formatVersion: "2026-split" },
        },
      });

      const formatted = formatResultPayload(res);
      outputEl.textContent = restore(formatted.draftText);

      const summaryLines = [];
      if (formatted.missingItems.length) {
        summaryLines.push(`누락·확인 항목: ${formatted.missingItems.join(" / ")}`);
      }
      if (formatted.changes.length) {
        summaryLines.push(`수정 내역: ${formatted.changes.join(" / ")}`);
      }
      if (summaryLines.length) {
        changesEl.style.display = "block";
        changesEl.textContent = restore(summaryLines.join("\n"));
      } else {
        changesEl.style.display = "none";
      }
      statusEl.textContent = "완료";
    } catch (err) {
      if (err.message !== "API_KEY_CANCELLED") {
        outputEl.textContent = `오류: ${err.message}`;
        statusEl.textContent = "오류";
      } else {
        statusEl.textContent = "키 대기";
      }
    } finally {
      convertBtn.disabled = false;
    }
  });

  document.getElementById("doc-copy-btn").addEventListener("click", async () => {
    const text = outputEl.textContent || "";
    if (!text.trim()) return;
    await navigator.clipboard?.writeText(text);
    alert("우측 기안문을 클립보드에 복사했습니다.");
  });
}