import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import {
  runClientDocChecks,
  getStrokeStats,
  extractMarkdownTables,
} from "../rules/doc-rule-engine.js";

const INITIAL_DRAFT_TEMPLATE = [
  "수신  [기관명(담당부서장) 또는 수신자 참조]",
  "(경유) [해당 시 기재, 없으면 삭제]",
  "제목  [간결·명확한 기안 제목]",
  "1. 관련: [문서번호(2026.12.23.)]",
  "2. [추진 근거 및 목적 — 24시각제·0 생략 날짜(예: 2026.12.23.), 존칭 지양]",
  "  가. [세부 추진 내용 — 기간은 물결표 붙여쓰기(예: 13:30~17:00)]",
  "    1) [일시·장소(기관·건물·층·실)·대상(정식 직급)·유의사항]",
  "      가) [예산·금액 표기 시: 금123,450원(금일십이만삼천사백오십원)]",
  "3. [협조 또는 행정사항]",
  "붙임  [기안문 첨부자료명 1부. ※ 1개일 때 연번 생략, 2개 이상이면 1. / 2.]  끝.",
].join("\n");

const MODE_META = {
  fill_missing: {
    label: "보완 모드",
    guide: "기존 기안문 초안의 누락 항목(수신 부서, 일시·장소·대상, 붙임·끝.)과 표기·날짜·금액 오류를 채워 완성본으로 다듬습니다. 항목(1., 2.) 사이 빈 줄은 제거합니다.",
    row1Hint: "예시: 수신처 누락, 2026. 08. 날짜, 워크샵/플랜카드 표기, 1.과 2. 사이 불필요한 엔터가 있는 초안",
    placeholder: "수정·보완할 기존 기안문 원문을 그대로 붙여넣으세요.",
    outputIdle: "변환 버튼을 누르면 누락 항목과 규정이 반영된 기안문이 표시됩니다.",
  },
  generate_doc: {
    label: "초안 작성 모드",
    guide: "아직 기안문이 없는 상태에서 행사·업무 조건만 입력하면 공문서 작성 규칙에 맞춘 새 기안문 초안을 작성합니다.",
    row1Hint: "예시: 2026.12.28. 14:00 교직원 연수, 본관 3층 회의실, 교직원 40명, 붙임 안내문 1부",
    placeholder: "새로 작성할 기안 조건이나 키워드를 입력하세요. (표는 | 열1 | 열2 | 또는 탭 구분으로 입력 가능)",
    outputIdle: "변환 버튼을 누르면 입력 조건을 바탕으로 새 기안문 초안이 생성됩니다.",
  },
  validate_doc: {
    label: "검수 모드",
    guide: "상신 전 기안문의 어문·숫자·부호·두문/끝맺음·표 원칙 위반 항목을 점검합니다. '흐름 우선' 선택 시 논리 흐름이 자연스러우면 경고로만 표시합니다.",
    row1Hint: "점검 포인트: 존칭, 괄호 띄어쓰기, 붙임 번호, 끝. 누락, 표 1칸~끝칸·이하 빈칸 여부",
    placeholder: "규정 위반 여부를 검사할 기안문 전문을 붙여넣으세요.",
    outputIdle: "변환 버튼을 누르면 규정 위반 점검 결과와 수정 권고안이 표시됩니다.",
  },
};

function calcLineStrokeCount(line) {
  let count = 0;
  for (const ch of String(line || "")) {
    if (/\s/.test(ch)) {
      count += 1;
    } else if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch)) {
      count += 1;
    } else {
      count += 2;
    }
  }
  return count;
}

function getStrokeStats(text) {
  const lines = String(text || "").split("\n");
  const counts = lines.map(calcLineStrokeCount);
  const maxLine = counts.length ? Math.max(...counts) : 0;
  const overLines = counts.filter((c) => c > 80).length;
  return { lineCount: lines.length, maxLine, overLines };
}

function extractMarkdownTables(text) {
  const lines = String(text || "").split("\n");
  const tables = [];
  let i = 0;

  while (i < lines.length) {
    if (lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        block.push(lines[i].trim());
        i++;
      }
      if (block.length >= 2) {
        const parseRow = (rowStr) =>
          rowStr
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim());
        const headers = parseRow(block[0]);
        const isSep = /^[\s\-:|]+$/.test(block[1]);
        const rows = (isSep ? block.slice(2) : block.slice(1)).map(parseRow);
        tables.push({ caption: "", headers, rows, endMark: "끝." });
      }
    } else {
      i++;
    }
  }
  return tables;
}

function buildTableHtml(table) {
  const ths = (table.headers || []).map((h) => `<th style="border:1px solid #334155;padding:6px 8px;background:#f1f5f9;">${escapeHtml(h)}</th>`).join("");
  const trs = (table.rows || [])
    .map((r) => `<tr>${(r || []).map((c) => `<td style="border:1px solid #334155;padding:6px 8px;">${escapeHtml(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<table style="border-collapse:collapse;width:100%;margin:8px 0;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
}

function buildTableTsv(table) {
  const lines = [];
  if (table.headers && table.headers.length) lines.push(table.headers.join("\t"));
  for (const r of table.rows || []) {
    lines.push((r || []).join("\t"));
  }
  return lines.join("\n");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatResultPayload(res) {
  let parsed = (res && res.json && typeof res.json === "object") ? res.json : null;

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
        <h3>3. 공문 기안문 에디터 (표준 변환 · 표 연동)</h3>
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
            <option value="compact">2026.12.23.</option>
            <option value="spaced">2026. 12. 23.</option>
          </select>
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
          <div class="doc-hwpx-note">※ HWPX/한글 별도 권한은 불필요합니다. 표 복사 시 HTML+TSV가 함께 들어가며, 병합·여백·「이하 빈칸」은 한글에서 한 번 더 확인하세요.</div>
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
          rulesOverride: currentMode === "validate_doc"
            ? ["rule1", "rule2", "rule4", "rule5"]
            : currentMode === "fill_missing"
              ? ["rule1", "rule2", "rule5", "official_format"]
              : ["rule1", "rule2", "official_format"],
          context: {
            mode: currentMode,
            docKind: "official_draft_only",
            docScope: scopeEl.value,
            docFlexMode: flexModeEl.value,
            dateFormat: dateFormatEl.value,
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
      outputEl.textContent = restoredText;

      latestTables = (formatted.tables && formatted.tables.length)
        ? formatted.tables
        : extractMarkdownTables(restoredText);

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

  document.getElementById("doc-copy-btn").addEventListener("click", async () => {
    const text = outputEl.textContent || "";
    if (!text.trim()) return;

    const htmlParts = [`<pre style="font-family:inherit;white-space:pre-wrap;">${escapeHtml(text)}</pre>`];
    const tsvParts = [text];

    if (latestTables.length) {
      for (const tbl of latestTables) {
        htmlParts.push(buildTableHtml(tbl));
        tsvParts.push(buildTableTsv(tbl));
      }
    }

    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        const item = new ClipboardItem({
          "text/plain": new Blob([tsvParts.join("\n\n")], { type: "text/plain" }),
          "text/html": new Blob([htmlParts.join("\n")], { type: "text/html" }),
        });
        await navigator.clipboard.write([item]);
        alert("기안 결과와 표 서식을 클립보드에 복사했습니다.");
        return;
      }
    } catch (_) {
      // ClipboardItem 미지원 환경 폴백
    }

    await navigator.clipboard?.writeText(tsvParts.join("\n\n"));
    alert("기안 결과를 텍스트/표 형태로 클립보드에 복사했습니다.");
  });
}