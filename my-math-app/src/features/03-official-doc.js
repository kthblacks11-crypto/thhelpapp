import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import {
  runClientDocChecks,
  getStrokeStats,
  extractMarkdownTables,
} from "../rules/doc-rule-engine.js";

const TWO_SPACES = "  ";

const INITIAL_DRAFT_TEMPLATE = [
  `수신${TWO_SPACES}기관명 또는 담당부서장 또는 수신자 참조`,
  `(경유) 해당 시 기재, 없으면 삭제`,
  `제목${TWO_SPACES}간결하고 명확한 기안 제목`,
  `1. 관련: 문서번호(2026. 12. 24.)`,
  `2. 추진 근거 및 목적에 따라 학교폭력 예방교육을 실시하고자 합니다.`,
  `${TWO_SPACES}가. 일시: 2026. 12. 24. 14:00~16:00`,
  `${TWO_SPACES}나. 장소: 본교 시청각실 및 각 학년 교실`,
  `${TWO_SPACES}다. 대상: 본교 학생(학년별 세부 일정 별도 표 참조)`,
  `${TWO_SPACES}${TWO_SPACES}1) 학년별 운영 시간 및 지도교사 배치는 추후 확정`,
  `${TWO_SPACES}${TWO_SPACES}${TWO_SPACES}가) 예산 및 집행 기준: 금123,450원(금일십이만삼천사백오십원)`,
  `3. 협조 또는 행정사항`,
  `붙임${TWO_SPACES}학교폭력 예방교육 안내문 1부.${TWO_SPACES}끝.`,
].join("\n");

const MODE_META = {
  fill_missing: {
    label: "보완 모드",
    guide: "기존 기안문 초안의 누락 항목(수신 부서, 일시·장소·대상, 붙임·끝.)과 표기, 날짜, 금액 오류를 채워 완성본으로 다듬습니다. 항목(1., 2.) 사이 빈 줄은 제거합니다.",
    row1Hint: "예시: 수신처 누락, 2026. 08. 날짜, 워크샵/플랜카드 표기, 1.과 2. 사이 불필요한 엔터가 있는 초안",
    placeholder: "수정·보완할 기존 기안문 원문을 그대로 붙여넣으세요.",
    outputIdle: "변환 버튼을 누르면 누락 항목과 규정이 반영된 기안문이 표시됩니다.",
  },
  generate_doc: {
    label: "초안 작성 모드",
    guide: "아직 기안문이 없는 상태에서 행사와 업무 조건만 입력하면 1. 관련, 2. (문서 성격에 맞는 맺음말), 가./나./다. 구조의 기안문 초안을 작성합니다.",
    row1Hint: "예시: 학교폭력 예방교육, 학생 대상, 학년별 실시일시 다름 / 보고: 방과후 만족도 조사 / 협조: 차량 배차",
    placeholder: "새로 작성할 기안 조건이나 키워드를 입력하세요. (표는 | 열1 | 열2 | 또는 탭 구분으로 입력 가능)",
    outputIdle: "변환 버튼을 누르면 입력 조건을 바탕으로 새 기안문 초안이 생성됩니다.",
  },
  validate_doc: {
    label: "검수 모드",
    guide: "상신 전 기안문의 어문, 숫자, 부호, 두문과 끝맺음, 표 원칙 위반 항목을 점검합니다. '흐름 우선' 선택 시 논리 흐름이 자연스러우면 경고로만 표시합니다.",
    row1Hint: "점검 포인트: 존칭, 괄호 띄어쓰기, 붙임 번호, 끝. 누락, 표 1칸~끝칸과 이하 빈칸 여부",
    placeholder: "규정 위반 여부를 검사할 기안문 전문을 붙여넣으세요.",
    outputIdle: "변환 버튼을 누르면 규정 위반 점검 결과와 수정 권고안이 표시됩니다.",
  },
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildTableHtml(table) {
  const ths = (table.headers || [])
    .map(
      (h) =>
        `<th style="border:1px solid #334155;padding:6px 8px;background:#f1f5f9;text-align:center;">${escapeHtml(h)}</th>`
    )
    .join("");
  const trs = (table.rows || [])
    .map(
      (r) =>
        `<tr>${(r || [])
          .map(
            (c) =>
              `<td style="border:1px solid #334155;padding:6px 8px;vertical-align:top;">${escapeHtml(c)}</td>`
          )
          .join("")}</tr>`
    )
    .join("");
  const captionHtml = table.caption
    ? `<caption style="caption-side:top;text-align:left;font-weight:600;margin-bottom:4px;">${escapeHtml(table.caption)}</caption>`
    : "";
  const endRow = table.endMark
    ? `<div style="margin-top:4px;padding-left:16px;font-size:0.9em;color:#334155;">${escapeHtml(table.endMark)}</div>`
    : "";
  return `<table style="border-collapse:collapse;width:100%;margin:8px 0;">${captionHtml}<thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>${endRow}`;
}

function buildTableTsv(table) {
  const lines = [];
  if (table.caption) lines.push(String(table.caption));
  if (table.headers && table.headers.length) {
    lines.push(table.headers.map((h) => String(h ?? "").replace(/\t/g, " ")).join("\t"));
  }
  for (const r of table.rows || []) {
    lines.push((r || []).map((c) => String(c ?? "").replace(/\t/g, " ")).join("\t"));
  }
  if (table.endMark) lines.push(`${TWO_SPACES}${table.endMark}`);
  return lines.join("\n");
}

function inferDraftClosing(sourceInput = "", draftText = "", docScope = "internal") {
  const combined = `${sourceInput} ${draftText}`;
  const explicitMatch = combined.match(
    /(보고합니다|제출합니다|회신합니다|송부합니다|통보합니다|협조\s*요청합니다|요청합니다|안내합니다|알립니다|검토하고자\s*합니다|운영하고자\s*합니다|추진하고자\s*합니다|실시하고자\s*합니다)/
  );
  if (explicitMatch) {
    return explicitMatch[1].replace(/\s+/g, " ");
  }
  if (/결과|점검|실적|현황|정산|보고|평가/.test(combined)) {
    return "결과를 보고합니다.";
  }
  if (/회신|답변|의견\s*제출/.test(combined)) {
    return "사항을 회신합니다.";
  }
  if (/협조|요청|섭외|추천|제출\s*요구/.test(combined)) {
    return "사항을 협조 요청합니다.";
  }
  if (docScope === "external" && /자료|안내문|공문|서류|계획서/.test(combined)) {
    return "자료를 송부합니다.";
  }
  if (/연수|교육|캠프|행사|설명회|대회|프로그램/.test(combined)) {
    return "운영하고자 합니다.";
  }
  return "추진하고자 합니다.";
}

function normalizeDraftLines(rawText, options = {}) {
  const {
    mode = "fill_missing",
    docScope = "internal",
    sourceInput = "",
    dateFormat = "spaced",
    preferProse = true,
  } = options;

  let text = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  if (preferProse) {
    text = text
      .replace(/학생·학부모/g, "학생 및 학부모")
      .replace(/교원·학생/g, "교원 및 학생")
      .replace(/일시·장소/g, "일시 및 장소")
      .replace(/대상·방법/g, "대상 및 방법")
      .replace(/기관·부서/g, "기관 또는 부서");
  }

  if (dateFormat === "spaced" || dateFormat === "spaced_weekday") {
    text = text.replace(/\b(20\d{2})\.\s*0?(\d{1,2})\.\s*0?(\d{1,2})\./g, "$1. $2. $3.");
  }

  const lines = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .filter((line, idx, arr) => {
      if (line.trim() !== "") return true;
      const prev = arr[idx - 1]?.trim() || "";
      const next = arr[idx + 1]?.trim() || "";
      const isItemBoundary =
        /^(\d+\.|[가-하]\.|\d+\)|[가-하]\))/.test(prev) &&
        /^(\d+\.|[가-하]\.|\d+\)|[가-하]\)|붙임)/.test(next);
      return !isItemBoundary;
    });

  const normalized = lines.map((line) => {
    const trimmed = line.trim();
    if (/^수신\s+/.test(trimmed)) return trimmed.replace(/^수신\s+/, `수신${TWO_SPACES}`);
    if (/^제목\s+/.test(trimmed)) return trimmed.replace(/^제목\s+/, `제목${TWO_SPACES}`);
    if (/^붙임\s*/.test(trimmed)) {
      const fixed = trimmed.replace(/^붙임\s*/, `붙임${TWO_SPACES}`);
      return /끝\.$/.test(fixed) ? fixed.replace(/\s*끝\.$/, `${TWO_SPACES}끝.`) : fixed;
    }
    if (/^[가-하]\.\s+/.test(trimmed) && !line.startsWith(TWO_SPACES)) {
      return `${TWO_SPACES}${trimmed}`;
    }
    if (/^\d+\)\s+/.test(trimmed) && !line.startsWith(TWO_SPACES + TWO_SPACES)) {
      return `${TWO_SPACES}${TWO_SPACES}${trimmed}`;
    }
    if (/^[가-하]\)\s+/.test(trimmed) && !line.startsWith(TWO_SPACES.repeat(3))) {
      return `${TWO_SPACES.repeat(3)}${trimmed}`;
    }
    return line;
  });

  let joined = normalized.join("\n");

  if (mode === "generate_doc") {
    const hasRelated = /(^|\n)\s*1\.\s*관련\s*:/.test(joined);
    const looksLikePlan =
      /(^|\n)\s*1\.\s*목적\s*:/.test(joined) && /(^|\n)\s*2\.\s*방침\s*:/.test(joined);
    if (!hasRelated || looksLikePlan) {
      const cleanedSource = sourceInput.replace(/^(보고|협조|회신|송부|안내)\s*:\s*/i, "").trim();
      const topicMatch = cleanedSource.split(/[,/]/)[0]?.trim() || "학교폭력 예방교육";
      const closing = inferDraftClosing(sourceInput, joined, docScope);
      const bodyLines = joined
        .replace(/^(수신|제목|붙임).*$/gm, "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const summary =
        bodyLines.slice(0, 4).join(" ") || `${topicMatch} 관련 세부 사항`;
      const titleSuffix = /보고|결과|점검/.test(closing)
        ? "결과 보고"
        : /회신/.test(closing)
          ? "회신"
          : /송부/.test(closing)
            ? "자료 송부"
            : /협조|요청/.test(closing)
              ? "협조 요청"
              : "추진 계획";

      joined = [
        `수신${TWO_SPACES}${docScope === "external" ? "해당 기관장(담당부서장)" : "교내 전 부서(수신자 참조)"}`,
        `제목${TWO_SPACES}${topicMatch} ${titleSuffix}`,
        `1. 관련: 학교 연간 교육계획 및 관련 법령 또는 지침`,
        `2. ${topicMatch}에 대하여 다음과 같이 ${closing}`,
        `${TWO_SPACES}가. 개요: ${summary.replace(/^\d+\.\s*(목적|방침|세부 운영 내용|행정사항)\s*:\s*/g, "")}`,
        `${TWO_SPACES}나. 대상: 본교 학생 및 관련 구성원(세부 사항은 별도 표 참조)`,
        `${TWO_SPACES}다. 추진 방법: 현장 여건과 일정에 맞춘 단계적 진행`,
        `3. 행정사항: 세부 일정 확정 및 관련 업무 협조 철저`,
        `붙임${TWO_SPACES}${topicMatch} 관련 자료 1부.${TWO_SPACES}끝.`,
      ].join("\n");
    }
  }

  if (!/끝\.\s*$/.test(joined.trim()) && joined.trim().length > 0) {
    joined = `${joined.trimEnd()}${TWO_SPACES}끝.`;
  }

  return joined;
}

function buildFallbackTables(sourceInput, draftText) {
  const combined = `${sourceInput} ${draftText}`;
  if (/학년별|실시일시|학교폭력|예방교육/.test(combined)) {
    return [
      {
        caption: "학년별 실시일시 및 운영 개요",
        headers: ["구분", "대상", "실시일시", "장소", "비고"],
        rows: [
          ["1학년", "1학년 전체 학생", "추후 확정(24시각제 기재)", "본교 시청각실 또는 교실", "담임교사 인솔"],
          ["2학년", "2학년 전체 학생", "추후 확정(24시각제 기재)", "본교 시청각실 또는 교실", "학년별 별도 배정"],
          ["3학년", "3학년 전체 학생", "추후 확정(24시각제 기재)", "본교 시청각실 또는 교실", "진로 일정 고려"],
        ],
        endMark: "끝.",
      },
    ];
  }

  return [
    {
      caption: "세부 추진 일정 및 담당",
      headers: ["항목", "대상", "일시", "장소", "비고"],
      rows: [
        ["추진 1차", "대상 확인 필요", "추후 확정", "기관 내 지정 장소", "이하 빈칸"],
      ],
      endMark: "끝.",
    },
  ];
}

function formatResultPayload(res) {
  let parsed = res && res.json && typeof res.json === "object" ? res.json : null;

  if (!parsed && res && Array.isArray(res.candidates)) {
    const rawText = res.candidates[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText.replace(/```json\n?/gi, "").replace(/```/g, "").trim();
    try {
      parsed = JSON.parse(cleaned);
    } catch (_) {
      return { draftText: cleaned, tables: [], missingItems: [], changes: [], violations: [] };
    }
  }

  if (parsed && typeof parsed === "object") {
    return {
      draftText: parsed.draftText || res.text || "",
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
      missingItems: Array.isArray(parsed.missingItems) ? parsed.missingItems : [],
      changes: Array.isArray(parsed.changes) ? parsed.changes : [],
      violations: Array.isArray(parsed.violations) ? parsed.violations : [],
    };
  }

  return { draftText: res?.text || "", tables: [], missingItems: [], changes: [], violations: [] };
}

export function initOfficialDoc() {
  const el = document.getElementById("section-official-doc");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <div class="official-header-bar">
        <h3>3. 공문 기안문 에디터 (표준 변환 / 표 연동)</h3>
        <span id="doc-mode-badge" class="doc-kind-badge">보완 모드</span>
      </div>

      <div class="official-toolbar" role="tablist" aria-label="기안문 처리 모드">
        <button type="button" class="doc-mode-btn is-active" data-mode="fill_missing" role="tab" aria-selected="true">보완 모드</button>
        <button type="button" class="doc-mode-btn" data-mode="generate_doc" role="tab" aria-selected="false">초안 작성 모드</button>
        <button type="button" class="doc-mode-btn" data-mode="validate_doc" role="tab" aria-selected="false">검수 모드</button>
      </div>

      <div class="official-subbar">
        <label>구분:
          <select id="doc-scope">
            <option value="internal">내부기안</option>
            <option value="external">외부송부기안</option>
            <option value="internal_table">내부기안(표 포함)</option>
            <option value="external_table">외부송부기안(표 포함)</option>
          </select>
        </label>
        <label>규칙 강도:
          <select id="doc-flex-mode">
            <option value="flow_first">흐름 우선(논리 유지)</option>
            <option value="strict">엄격 기준</option>
          </select>
        </label>
        <label>날짜 표기:
          <select id="doc-date-format">
            <option value="spaced">2026. 12. 24.</option>
            <option value="spaced_weekday">2026. 12. 24.(목)</option>
            <option value="spaced_range">2026. 12. 24.~12. 31.</option>
          </select>
        </label>
        <label style="display:inline-flex;align-items:center;gap:4px;">
          <input id="doc-prefer-prose" type="checkbox" checked />
          가운데점 대신 풀어쓰기(필요 시 · / /)
        </label>
        <button id="doc-template-btn" type="button">초기 양식 넣기</button>
        <button id="doc-copy-btn" type="button">기안 결과 복사(표 포함)</button>
      </div>

      <div id="doc-mode-guide" class="doc-mode-guide" data-mode="fill_missing"></div>

      <div class="official-split">
        <div class="official-pane">
          <div class="official-pane-head">
            <strong>원문·입력 영역</strong>
            <span id="doc-input-metrics" class="doc-metrics">최대 0타 · 0줄</span>
          </div>
          <div id="doc-row1-hint" class="doc-row-hint"></div>
          <textarea id="doc-input" aria-label="원문 및 기안 입력"></textarea>
          <div id="doc-flags"></div>
        </div>

        <div class="official-arrow-col">
          <button id="doc-convert-btn" class="official-convert-btn" type="button" title="규칙 적용 후 기안 결과로 변환">→</button>
          <span id="doc-status" style="font-size:0.82rem;color:#475569;font-weight:600;">대기</span>
        </div>

        <div class="official-pane official-pane--output">
          <div class="official-pane-head">
            <strong>기안 결과 영역</strong>
            <span id="doc-output-metrics" class="doc-metrics">최대 0타 · 0줄</span>
          </div>
          <div id="doc-output" class="official-output"></div>
          <div id="doc-table-preview" class="doc-table-preview" style="display:none;"></div>
          <div class="doc-hwpx-note">※ 기안 결과 복사 시 본문과 표가 HTML+TSV로 함께 복사됩니다. 한글(HWPX)에서는 표 개체(1칸~끝칸) 또는 붙여넣기 후 병합·여백·「이하 빈칸」을 확인하세요.</div>
        </div>
      </div>

      <div id="doc-changes" class="official-changes" style="display:none;"></div>
    </div>
  `;

  let currentMode = "fill_missing";
  let hasConverted = false;
  let latestTables = [];

  const modeButtons = Array.from(el.querySelectorAll(".doc-mode-btn"));
  const scopeEl = document.getElementById("doc-scope");
  const flexModeEl = document.getElementById("doc-flex-mode");
  const dateFormatEl = document.getElementById("doc-date-format");
  const preferProseEl = document.getElementById("doc-prefer-prose");
  const badgeEl = document.getElementById("doc-mode-badge");
  const guideEl = document.getElementById("doc-mode-guide");
  const row1HintEl = document.getElementById("doc-row1-hint");
  const inputEl = document.getElementById("doc-input");
  const outputEl = document.getElementById("doc-output");
  const tablePreviewEl = document.getElementById("doc-table-preview");
  const inputMetricsEl = document.getElementById("doc-input-metrics");
  const outputMetricsEl = document.getElementById("doc-output-metrics");
  const flagsEl = document.getElementById("doc-flags");
  const changesEl = document.getElementById("doc-changes");
  const statusEl = document.getElementById("doc-status");
  const convertBtn = document.getElementById("doc-convert-btn");
  const copyBtn = document.getElementById("doc-copy-btn");

  const updateMetrics = () => {
    const inStat = getStrokeStats(inputEl.value);
    inputMetricsEl.textContent = `최대 ${inStat.maxLine}타 · ${inStat.lineCount}줄${inStat.overLines ? ` (80타 초과 ${inStat.overLines}줄)` : ""}`;
    const outStat = getStrokeStats(outputEl.textContent);
    outputMetricsEl.textContent = `최대 ${outStat.maxLine}타 · ${outStat.lineCount}줄${outStat.overLines ? ` (80타 초과 ${outStat.overLines}줄)` : ""}`;
  };

  const syncModeUI = () => {
    const meta = MODE_META[currentMode] || MODE_META.fill_missing;
    badgeEl.textContent = meta.label;
    guideEl.dataset.mode = currentMode;
    guideEl.textContent = meta.guide;
    row1HintEl.textContent = meta.row1Hint;
    inputEl.placeholder = meta.placeholder;
    if (!hasConverted) {
      outputEl.textContent = meta.outputIdle;
    }
    modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === currentMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    updateMetrics();
  };

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentMode = btn.dataset.mode || "fill_missing";
      syncModeUI();
    });
  });
  syncModeUI();

  inputEl.addEventListener("input", updateMetrics);

  document.getElementById("doc-template-btn").addEventListener("click", () => {
    inputEl.value = INITIAL_DRAFT_TEMPLATE;
    inputEl.focus();
    updateMetrics();
  });

  convertBtn.addEventListener("click", async () => {
    const raw = inputEl.value.trim();
    if (!raw) {
      alert("원문·입력 영역에 기안문 또는 작성 조건을 먼저 입력하세요.");
      return;
    }

    const clientFlags = runClientDocChecks(raw);
    flagsEl.innerHTML = clientFlags.length
      ? clientFlags.map((f) => `<span class="flag-badge">${f}</span>`).join("")
      : `<span class="flag-badge">1차 형식 점검 통과</span>`;

    const extractedTables = extractMarkdownTables(raw);
    const { masked, restore } = maskSensitiveText(raw);
    const docScope = scopeEl.value.startsWith("external") ? "external" : "internal";
    const includeTable = scopeEl.value.endsWith("_table");
    convertBtn.disabled = true;
    statusEl.textContent = "처리 중...";

    try {
      const startedAt = Date.now();
      const timerId = setInterval(() => {
        statusEl.textContent = `처리 중... (${Math.floor((Date.now() - startedAt) / 1000)}초)`;
      }, 1000);

      let res;
      try {
        res = await postWorker({
          action: currentMode,
          draftText: masked,
          tables: extractedTables,
          rulesOverride:
            currentMode === "validate_doc"
              ? ["rule1", "rule2", "rule4", "rule5"]
              : currentMode === "fill_missing"
                ? ["rule1", "rule2", "rule5", "official_format"]
                : ["rule1", "rule2", "official_format"],
          context: {
            mode: currentMode,
            docKind: "official_draft_only",
            docScope,
            includeTable,
            docFlexMode: flexModeEl.value,
            dateFormat: dateFormatEl.value,
            minimizeMiddleDot: Boolean(preferProseEl?.checked),
            punctuationPolicy: "expand_first_then_slash_or_dot",
            referenceDate: "2026. 12. 24.",
            excludePlanBody: true,
            formatVersion: "2026-pdf-draft",
          },
        });
      } finally {
        clearInterval(timerId);
      }

      const formatted = formatResultPayload(res);
      hasConverted = true;
      const restoredText = restore(formatted.draftText);
      const normalizedText = normalizeDraftLines(restoredText, {
        mode: currentMode,
        docScope,
        sourceInput: raw,
        dateFormat: dateFormatEl.value,
        preferProse: Boolean(preferProseEl?.checked),
      });
      outputEl.textContent = normalizedText;

      const parsedTables =
        formatted.tables && formatted.tables.length
          ? formatted.tables
          : extractMarkdownTables(restoredText);

      latestTables =
        parsedTables.length > 0
          ? parsedTables
          : includeTable
            ? buildFallbackTables(raw, normalizedText)
            : [];

      if (latestTables.length) {
        tablePreviewEl.style.display = "block";
        tablePreviewEl.innerHTML = latestTables.map(buildTableHtml).join("");
      } else {
        tablePreviewEl.style.display = "none";
        tablePreviewEl.innerHTML = "";
      }

      const summaryLines = [];
      if (formatted.violations.length) {
        summaryLines.push(`위반·경고 항목: ${formatted.violations.join(" / ")}`);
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

      updateMetrics();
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

  copyBtn.addEventListener("click", async () => {
    const text = outputEl.textContent || "";
    if (!text.trim()) return;

    const htmlParts = [
      `<div style="font-family:inherit;white-space:pre-wrap;line-height:1.6;">${escapeHtml(text)}</div>`,
    ];
    const tsvParts = [text];

    if (latestTables.length) {
      for (const tbl of latestTables) {
        htmlParts.push(buildTableHtml(tbl));
        tsvParts.push(`\n[표] ${tbl.caption || ""}\n${buildTableTsv(tbl)}`);
      }
    }

    const prevLabel = copyBtn.textContent;
    const notifyCopied = (msg) => {
      copyBtn.textContent = "복사됨";
      setTimeout(() => {
        copyBtn.textContent = prevLabel;
      }, 1500);
      alert(msg);
    };

    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        const item = new ClipboardItem({
          "text/plain": new Blob([tsvParts.join("\n\n")], { type: "text/plain" }),
          "text/html": new Blob([htmlParts.join("\n")], { type: "text/html" }),
        });
        await navigator.clipboard.write([item]);
        notifyCopied("기안 결과와 표 서식(HTML+TSV)을 클립보드에 복사했습니다.");
        return;
      }
    } catch (_) {
      // ClipboardItem 미지원 환경 폴백
    }

    await navigator.clipboard?.writeText(tsvParts.join("\n\n"));
    notifyCopied("기안 결과를 텍스트/탭 표 형태로 클립보드에 복사했습니다.");
  });
}