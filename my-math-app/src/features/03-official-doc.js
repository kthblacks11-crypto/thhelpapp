import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import { runClientDocChecks } from "../rules/doc-rule-engine.js";

const INITIAL_DRAFT_TEMPLATE = [
  "수신  [기관명(담당부서장) 또는 수신자 참조]",
  "(경유) [해당 시 기재, 없으면 삭제]",
  "제목  [간결·명확한 기안 제목]",
  "관련  [문서번호(2026.12.23.)]",
  "",
  "1. [추진 근거 및 목적 — 24시각제·0 생략 날짜(예: 2026.12.23.), 존칭 지양]",
  "  가. [세부 추진 내용 — 기간은 물결표 붙여쓰기(예: 13:30~17:00)]",
  "    1) [일시·장소(기관·건물·층·실)·대상(정식 직급)·유의사항]",
  "      가) [예산·금액 표기 시: 금123,450원(금일십이만삼천사백오십원)]",
  "2. [협조 또는 행정사항]",
  "",
  "붙임  [기안문 첨부자료명 1부. ※ 1개일 때 연번 생략, 2개 이상이면 1. / 2.]  끝.",
].join("\n");

const MODE_META = {
  fill_missing: {
    label: "보완 모드",
    guide: "기존 기안문 초안의 누락 항목(수신 부서, 일시·장소·대상, 붙임·끝.)과 표기·날짜·금액 오류를 채워 완성본으로 다듬습니다.",
    placeholder: "수정·보완할 기존 기안문 원문을 그대로 붙여넣으세요. (예: 수신처 누락, 08. 날짜, 워크샵/플랜카드 표기 등)",
    outputIdle: "화살표(→)를 누르면 누락 항목과 규정이 반영된 기안문이 표시됩니다.",
  },
  generate_doc: {
    label: "초안 작성 모드",
    guide: "아직 기안문이 없는 상태에서 행사·업무 조건만 입력하면 공문서 작성 규칙에 맞춘 새 기안문 초안을 작성합니다.",
    placeholder: "새로 작성할 기안 조건을 입력하세요. (예: 2026.12.28. 14:00 교직원 연수, 본관 3층 회의실, 교직원 40명, 붙임 안내문 1부)",
    outputIdle: "화살표(→)를 누르면 입력 조건을 바탕으로 새 기안문 초안이 생성됩니다.",
  },
  validate_doc: {
    label: "검수 모드",
    guide: "상신 전 기안문의 어문·숫자·부호·두문/끝맺음 위반 항목을 감사(Audit)합니다. 원문 수정보다 위반 사유 확인에 초점을 둡니다.",
    placeholder: "규정 위반 여부를 검사할 기안문 전문을 붙여넣으세요. (존칭, 괄호 띄어쓰기, 붙임 번호, 끝. 누락 등을 점검합니다.)",
    outputIdle: "화살표(→)를 누르면 규정 위반 점검 결과와 수정 권고안이 표시됩니다.",
  },
};

// [수정 후] formatResultPayload (백엔드 candidates JSON 문자열까지 안전 파싱)
function formatResultPayload(res) {
  let parsed = (res && res.json && typeof res.json === "object") ? res.json : null;

  if (!parsed && res && Array.isArray(res.candidates)) {
    const rawText = res.candidates[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText.replace(/```json\n?/gi, "").replace(/```/g, "").trim();
    try {
      parsed = JSON.parse(cleaned);
    } catch (_) {
      return { draftText: cleaned, missingItems: [], changes: [], violations: [] };
    }
  }

  if (parsed && typeof parsed === "object") {
    return {
      draftText: parsed.draftText || res.text || "",
      missingItems: Array.isArray(parsed.missingItems) ? parsed.missingItems : [],
      changes: Array.isArray(parsed.changes) ? parsed.changes : [],
      violations: Array.isArray(parsed.violations) ? parsed.violations : [],
    };
  }

  return { draftText: res?.text || "", missingItems: [], changes: [], violations: [] };
}

export function initOfficialDoc() {
  const el = document.getElementById("section-official-doc");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <div class="official-header-bar">
        <h3>3. 공문 기안문 에디터 (좌우 변환 · 계획서 분리)</h3>
        <span id="doc-mode-badge" class="doc-kind-badge">보완 모드</span>
      </div>

      <div class="official-toolbar">
        <select id="doc-mode">
          <option value="fill_missing">기존 기안문 보완 (MISSING_FILL)</option>
          <option value="generate_doc">초기 기안문 작성 (FROM_SCRATCH)</option>
          <option value="validate_doc">규칙위반검수 (VALIDATE)</option>
        </select>
        <button id="doc-template-btn" type="button">기안문 초기 양식 넣기</button>
        <button id="doc-copy-btn" type="button">우측 기안문 복사</button>
      </div>

      <div id="doc-mode-guide" class="doc-mode-guide" data-mode="fill_missing"></div>

      <div class="official-split">
        <div class="official-pane">
          <strong>좌측: 기안 입력 / 원문</strong>
          <textarea id="doc-input"></textarea>
          <div id="doc-flags"></div>
        </div>

        <div class="official-arrow-col">
          <button id="doc-convert-btn" class="official-convert-btn" type="button" title="규칙 적용 후 우측으로 변환">→</button>
          <span id="doc-status" style="font-size:0.82rem;color:#475569;font-weight:600;">대기</span>
        </div>

        <div class="official-pane official-pane--output">
          <strong>우측: 처리 결과</strong>
          <div id="doc-output" class="official-output"></div>
        </div>
      </div>

      <div id="doc-changes" class="official-changes" style="display:none;"></div>
    </div>
  `;

  const modeEl = document.getElementById("doc-mode");
  const badgeEl = document.getElementById("doc-mode-badge");
  const guideEl = document.getElementById("doc-mode-guide");
  const inputEl = document.getElementById("doc-input");
  const outputEl = document.getElementById("doc-output");
  const flagsEl = document.getElementById("doc-flags");
  const changesEl = document.getElementById("doc-changes");
  const statusEl = document.getElementById("doc-status");
  const convertBtn = document.getElementById("doc-convert-btn");

  let hasConverted = false;

  const syncModeUI = () => {
    const meta = MODE_META[modeEl.value] || MODE_META.fill_missing;
    badgeEl.textContent = meta.label;
    guideEl.dataset.mode = modeEl.value;
    guideEl.textContent = meta.guide;
    inputEl.placeholder = meta.placeholder;
    if (!hasConverted) {
      outputEl.textContent = meta.outputIdle;
    }
  };

  modeEl.addEventListener("change", syncModeUI);
  syncModeUI();

  document.getElementById("doc-template-btn").addEventListener("click", () => {
    inputEl.value = INITIAL_DRAFT_TEMPLATE;
    inputEl.focus();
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
    statusEl.textContent = "처리 중...";

    try {
      // [수정 후] postWorker 호출 (백엔드 최상위 호환 + 경과 시간 표시)
      const startedAt = Date.now();
      const timerId = setInterval(() => {
        statusEl.textContent = `처리 중... (${Math.floor((Date.now() - startedAt) / 1000)}초)`;
      }, 1000);

      let res;
      try {
        res = await postWorker({
          action: mode,
          draftText: masked,
// [수정 후] 모드별 규칙을 명확히 분리 (보완도 과잉 규칙 제외)
          rulesOverride: mode === "validate_doc"
            ? ["rule1", "rule2", "rule4", "rule5"]
            : mode === "fill_missing"
              ? ["rule1", "rule2", "rule5", "official_format"]
              : ["rule1", "rule2", "official_format"],
          context: {
            mode,
            docKind: "official_draft_only",
            excludePlanBody: true,
            formatVersion: "2026-pdf-draft",
          },
        });
      } finally {
        clearInterval(timerId);
      }

      const formatted = formatResultPayload(res);
      hasConverted = true;
      outputEl.textContent = restore(formatted.draftText);

      const summaryLines = [];
      if (formatted.violations.length) {
        summaryLines.push(`위반 항목: ${formatted.violations.join(" / ")}`);
      }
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
        hasConverted = true;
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
    alert("우측 결과를 클립보드에 복사했습니다.");
  });
}