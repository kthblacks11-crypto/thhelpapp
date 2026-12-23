import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import {
  buildDraftKey,
  computePayloadHash,
  saveSecretNotebook,
  loadSecretNotebook,
  saveCloudBehaviorDrawer,
  listCloudBehaviorDrawers,
} from "../core/behavior-drawer-store.js";

const AFFECTIVE_TRAITS = [
  "자기주도적 학습 태도",
  "성실한 과제 수행",
  "협업과 소통 능력",
  "질문과 탐구 의지",
  "오류 분석 및 자기점검",
  "긍정적 수업 참여",
];

const SUBJECT_COMPETENCIES = {
  "공통수학 2": ["추론·증명 역량", "문제해결 역량", "수학적 모델링", "의사소통·표현"],
  수학: ["추론 역량", "문제해결 역량", "정보처리 활용", "연결·일반화"],
  과학: ["과학적 탐구 설계", "자료 분석·해석", "증거 기반 논증", "실생활 연계"],
  국어: ["비판적 읽기", "근거 기반 쓰기", "맥락 파악", "토의·토론 역량"],
  영어: ["의사소통 전략", "텍스트 분석", "문화 이해", "표현의 정확성"],
  정보: ["컴퓨팅 사고력", "알고리즘 설계", "데이터 활용", "디지털 윤리"],
};

// 인성 16, 교우 15, 학업 15 전체 유지
const BEHAVIOR_CATEGORIES = {
  인성: [
    "감사하는 마음",
    "규칙을 준수함",
    "긍정적이고 밝은 성격",
    "능동적인 태도",
    "도전 정신이 뛰어남",
    "밝고 쾌활한 성격",
    "배려하는 태도",
    "봉사 정신 투철",
    "봉사활동에 적극적",
    "섬세한 성격",
    "성격이 온화함",
    "성실하고 꾸준함",
    "신중한 태도",
    "예의 바르고 공손함",
    "유머 감각이 뛰어남",
    "의지가 강하고 끈기 있음",
  ],
  교우: [
    "공감 능력 있음",
    "공동체 활동에 적극적",
    "공동체 활동에 조화",
    "공익을 위해 노력",
    "나눔을 실천",
    "다른 친구들에게 좋은 영향",
    "다툼 뒤에 화해 시도",
    "리더십 발휘",
    "배려하고 존중함",
    "새로운 친구와 잘 사귐",
    "솔선수범하는 모습",
    "약자를 배려",
    "어려운 친구를 도움",
    "의견 조율 능력 탁월",
    "친구 사이 중재 역할",
  ],
  학업: [
    "과제 수행 철저",
    "과학적 탐구력",
    "글쓰기 능력 우수",
    "꾸준한 발전 모습",
    "논리적인 사고력",
    "다양한 관점의 문제 접근",
    "독창적인 아이디어",
    "목표 달성을 위해 노력",
    "문제 해결 능력",
    "발표력이 뛰어남",
    "상상력 풍부",
    "새로운 분야 탐구",
    "성장을 위한 노력",
    "수업 이해 빠름",
    "수업 참여도 높음",
  ],
};

const BEHAVIOR_GUIDELINES = [
  "생활기록부 작성 지침 준수: 학생 관찰·누가기록 기반 객관적 서술",
  "기안문/공문서 형식(관련, 수신, 가/나, 붙임, 제출합니다 등) 절대 금지",
  "1~2문단(3~5문장) 줄글로 작성",
  "특정 대학명·사교육·공인어학성적·부모 직업/지위·타인 비교/비하 금지",
];

// 엑셀 기준 =LENB(셀)*2 - LEN(셀) 근사
export function calcExcelLenbFormulaBytes(text = "") {
  const s = String(text || "");
  const len = s.length;
  let lenbApprox = 0;
  for (let i = 0; i < len; i++) {
    lenbApprox += s.charCodeAt(i) > 0x7f ? 2 : 1;
  }
  return Math.max(0, lenbApprox * 2 - len);
}

function escapeCsvCell(val) {
  const str = String(val ?? "");
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function escapeAttr(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function parseCsvRows(text, mode) {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length <= 1) return [];

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = [];
    let cur = "";
    let inQuotes = false;
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"' && line[j + 1] === '"') {
        cur += '"';
        j++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cols.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    if (!cols[0] && !cols[1]) continue;

    rows.push(
      mode === "subject"
        ? {
            no: cols[0] || String(i),
            name: cols[1] || "",
            perf: cols[2] || "",
            logs: cols[3] || "",
            level: cols[4] || "A",
            aiDraft: cols[5] || "",
            finalText: cols[6] || "",
          }
        : {
            no: cols[0] || String(i),
            name: cols[1] || "",
            logs: cols[2] || "",
            aiDraft: cols[3] || "",
            finalText: cols[4] || "",
          }
    );
  }
  return rows;
}

function splitExistingChipsAndBase(logs = "", candidatePool = []) {
  const raw = String(logs || "");
  const lines = raw.split(/\r?\n/);
  const selected = new Set();
  const keptLines = [];

  for (const line of lines) {
    const parts = line
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length && parts.every((p) => candidatePool.includes(p))) {
      parts.forEach((p) => selected.add(p));
    } else {
      keptLines.push(line);
    }
  }

  return {
    baseText: keptLines.join("\n").trim(),
    selectedChips: selected,
  };
}

export function initRecordsStudio() {
  const el = document.getElementById("section-records");
  if (!el) return;

  let activeSubTab = "behavior"; // "behavior" | "subject"
  const state = {
    schoolLevel: "고등학교",
    grade: "1",
    classNo: "1",
    subject: "공통수학 2",
    behaviorStudents: [],
    subjectStudents: [],
    lastBehaviorHash: "",
    lastSubjectHash: "",
    modalTarget: null,
    modalBaseText: "",
    selectedChips: new Set(),
  };

  el.innerHTML = `
    <div class="panel panel-wide">
      <div class="records-top-tabs">
        <button type="button" class="tab-btn active" data-subtab="behavior">행동특성 및 종합의견</button>
        <button type="button" class="tab-btn" data-subtab="subject">교과세부특기사항</button>
      </div>

      <div class="records-action-bar">
        <div class="records-left-actions">
          <strong id="rec-mode-title">고등 행발</strong>
          <button type="button" id="rec-template-btn">⬇ 양식 다운(CSV)</button>
          <button type="button" id="rec-upload-btn">⬆ 일괄 등록(CSV)</button>
          <input type="file" id="rec-file-input" accept=".csv,.txt" style="display:none;" />
          <button type="button" id="rec-add-btn">+ 학생 추가</button>
        </div>
        <div class="records-right-actions">
          <button type="button" id="rec-drawer-open-btn">🗄 개인 서랍 열기</button>
          <button type="button" id="rec-drawer-save-btn">☁ 서랍에 저장</button>
          <button type="button" id="rec-export-btn">내려받기(CSV)</button>
        </div>
      </div>

      <div class="records-filter-row">
        <label>학교급 <select disabled><option selected>고등학교</option></select></label>
        <label>학년
          <select id="rec-grade">
            <option value="1" selected>1학년</option>
            <option value="2">2학년</option>
            <option value="3">3학년</option>
          </select>
        </label>
        <label>반 <input type="text" id="rec-class" value="1" style="width:68px;" /></label>
        <label id="rec-subject-wrap" style="display:none;">교과
          <select id="rec-subject">
            ${Object.keys(SUBJECT_COMPETENCIES)
              .map((s) => `<option value="${s}">${s}</option>`)
              .join("")}
          </select>
        </label>
        <span id="rec-sync-badge" class="records-sync-badge">비밀수첩 준비됨</span>
        <span class="records-formula-hint">바이트 기준: 엑셀 <code>=LENB(셀)*2-LEN(셀)</code></span>
      </div>

      <div class="records-table-wrap">
        <table class="records-table">
          <thead id="rec-thead"></thead>
          <tbody id="rec-tbody"></tbody>
        </table>
      </div>
    </div>

    <div id="records-select-modal" class="modal" style="display:none;">
      <div class="modal-content" style="max-width:820px;">
        <span class="close-btn" id="rec-modal-close">&times;</span>
        <h3 id="rec-modal-title" style="margin-top:0;">항목 선택 (중복 가능)</h3>
        <div id="rec-chip-groups"></div>
        <label style="display:block; margin-top:12px; font-weight:700;">누가기록 입력 (직접 타이핑·수정 가능)</label>
        <textarea id="rec-modal-text" rows="4" style="width:100%; margin-top:6px;"></textarea>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px;">
          <button type="button" id="rec-modal-clear">선택 초기화</button>
          <button type="button" id="rec-modal-apply">선택 반영</button>
        </div>
      </div>
    </div>

    <div id="records-drawer-modal" class="modal" style="display:none;">
      <div class="modal-content" style="max-width:580px;">
        <span class="close-btn" id="rec-drawer-close">&times;</span>
        <h3 id="rec-drawer-title" style="margin-top:0;">개인 서랍</h3>
        <div id="rec-drawer-list"></div>
      </div>
    </div>
  `;

  const thead = document.getElementById("rec-thead");
  const tbody = document.getElementById("rec-tbody");
  const badge = document.getElementById("rec-sync-badge");
  const subjectWrap = document.getElementById("rec-subject-wrap");
  const subjectSelect = document.getElementById("rec-subject");

  const currentStudents = () =>
    activeSubTab === "subject" ? state.subjectStudents : state.behaviorStudents;

  const setStudents = (list) => {
    if (activeSubTab === "subject") state.subjectStudents = list;
    else state.behaviorStudents = list;
  };

  const currentKey = () => {
    const uid = window.firebase?.auth?.()?.currentUser?.uid || "guest_local";
    const suffix = activeSubTab === "subject" ? `subj_${state.subject}` : "beh";
    return `${buildDraftKey(uid, state.schoolLevel, state.grade, state.classNo)}__${suffix}`;
  };

  const persistLocal = async (msg = "비밀수첩 저장됨") => {
    await saveSecretNotebook(currentKey(), {
      tab: activeSubTab,
      schoolLevel: state.schoolLevel,
      grade: state.grade,
      classNo: state.classNo,
      subject: state.subject,
      students: currentStudents(),
    });
    badge.textContent = `${msg} (${new Date().toLocaleTimeString("ko-KR", { hour12: false })})`;
  };

  const loadLocal = async () => {
    const saved = await loadSecretNotebook(currentKey());
    setStudents(Array.isArray(saved?.students) ? saved.students : []);
    render();
    badge.textContent = currentStudents().length
      ? `비밀수첩 ${currentStudents().length}명 로드`
      : "저장 내역 없음(빈 양식)";
  };

  const composeModalText = () => {
    const chips = Array.from(state.selectedChips).join(", ");
    const base = state.modalBaseText.trim();
    if (base && chips) return `${base}\n${chips}`;
    return base || chips;
  };

  const generateOne = async (idx) => {
    const st = currentStudents()[idx];
    if (!st) return;

    const isSubject = activeSubTab === "subject";
    const sourceText = isSubject
      ? `${st.perf || ""}\n${st.logs || ""}`.trim()
      : (st.logs || "").trim();

    if (!sourceText) {
      alert(`${st.name} 학생의 기록을 먼저 입력하세요.`);
      return;
    }

    const { masked, restore } = maskSensitiveText(sourceText);
    badge.textContent = `${st.name} AI 생성 중...`;

    try {
      const res = await postWorker({
        action: "generate_doc",
        drawer: isSubject ? "drawer_subject" : "drawer_behavior",
        rulesOverride: [],
        payload: {
          draftText: masked,
          context: {
            docKind: isSubject ? "subject_seat" : "student_behavior_opinion",
            outputFormat: "prose_only",
            schoolLevel: "고등학교",
            subject: isSubject ? state.subject : undefined,
            evalLevel: isSubject ? st.level : undefined,
            studentName: st.name,
            guidelines: BEHAVIOR_GUIDELINES,
          },
        },
      });

      const out = restore(res.json?.draftText || res.text || "").trim();
      st.aiDraft = out;
      // 최종 칸에는 자동 반영하지 않음
      await persistLocal("AI 문장 생성됨");
      render();
    } catch (err) {
      if (err.message !== "API_KEY_CANCELLED") alert(`생성 오류: ${err.message}`);
      badge.textContent = "생성 중단";
    }
  };

  const render = () => {
    const isSubject = activeSubTab === "subject";
    document.getElementById("rec-mode-title").textContent = isSubject
      ? `고등 세특 (${state.subject})`
      : "고등 행발";
    subjectWrap.style.display = isSubject ? "inline-flex" : "none";

    thead.innerHTML = isSubject
      ? `<tr>
          <th style="width:62px;">번호</th>
          <th style="width:116px;">이름</th>
          <th style="width:18%;">수행평가 기록</th>
          <th style="width:22%;">누가기록(역량·정의적 선택)</th>
          <th style="width:74px;">수준</th>
          <th style="width:19%;">
            <div class="th-flex"><span>AI 생성</span><button type="button" class="mini-btn" id="rec-gen-all">↻ 전체 생성</button></div>
          </th>
          <th style="width:19%;">
            <div class="th-flex">
              <span>최종 작성</span>
              <span style="display:flex;gap:4px;">
                <button type="button" class="mini-btn" id="rec-paste-all">⬇ 전체 붙여넣기</button>
                <button type="button" class="mini-btn" id="rec-copy-all">✓ 복사</button>
              </span>
            </div>
          </th>
          <th style="width:52px;">삭제</th>
        </tr>`
      : `<tr>
          <th style="width:66px;">번호</th>
          <th style="width:120px;">이름</th>
          <th style="width:24%;">행동특성 · 누가기록</th>
          <th style="width:30%;">
            <div class="th-flex"><span>AI 생성 문장</span><button type="button" class="mini-btn" id="rec-gen-all">↻ 전체 생성</button></div>
          </th>
          <th style="width:30%;">
            <div class="th-flex">
              <span>선생님 최종 작성 문장</span>
              <span style="display:flex;gap:4px;">
                <button type="button" class="mini-btn" id="rec-paste-all">⬇ 전체 붙여넣기</button>
                <button type="button" class="mini-btn" id="rec-copy-all">✓ 전체 복사</button>
              </span>
            </div>
          </th>
          <th style="width:56px;">삭제</th>
        </tr>`;

    const list = currentStudents();
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="${isSubject ? 8 : 6}" style="text-align:center;padding:28px;color:#64748b;">등록된 학생이 없습니다. CSV 일괄 등록 또는 + 학생 추가를 눌러주세요.</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map((st, idx) => {
        const aiBytes = calcExcelLenbFormulaBytes(st.aiDraft);
        const finalBytes = calcExcelLenbFormulaBytes(st.finalText);
        const nameCell = `<td><input type="text" class="name-input" data-field="name" data-idx="${idx}" value="${escapeAttr(st.name)}" placeholder="이름 입력" /></td>`;

        if (isSubject) {
          return `<tr>
            <td class="center">${st.no}</td>
            ${nameCell}
            <td><textarea class="cell-textarea compact-textarea" data-field="perf" data-idx="${idx}" placeholder="수행평가 기록">${st.perf || ""}</textarea></td>
            <td>
              <div class="cell-toolbar"><button type="button" class="play-select-btn" data-action="open-modal" data-idx="${idx}">▶ 역량·정의 선택</button></div>
              <textarea class="cell-textarea compact-textarea" data-field="logs" data-idx="${idx}" placeholder="누가기록 직접 입력 또는 선택">${st.logs || ""}</textarea>
            </td>
            <td class="center">
              <select class="eval-level-select" data-field="level" data-idx="${idx}">
                ${["A", "B", "C", "D", "E"].map((lv) => `<option value="${lv}" ${st.level === lv ? "selected" : ""}>${lv}</option>`).join("")}
              </select>
            </td>
            <td>
              <div class="cell-toolbar"><button type="button" class="mini-btn" data-action="gen-one" data-idx="${idx}">✦ 생성</button><button type="button" class="mini-btn" data-action="to-final" data-idx="${idx}">→ 최종에 넣기</button></div>
              <div class="ai-box">${st.aiDraft || '<span class="muted">미생성</span>'}</div>
              <div class="byte-meter">${aiBytes} Bytes</div>
            </td>
            <td>
              <textarea class="cell-textarea compact-textarea" data-field="finalText" data-idx="${idx}">${st.finalText || ""}</textarea>
              <div class="byte-meter">${finalBytes} Bytes</div>
            </td>
            <td class="center"><button type="button" class="del-btn" data-action="delete" data-idx="${idx}">🗑</button></td>
          </tr>`;
        }

        return `<tr>
          <td class="center">${st.no}</td>
          ${nameCell}
          <td>
            <div class="cell-toolbar"><button type="button" class="play-select-btn" data-action="open-modal" data-idx="${idx}">▶ 영역 선택</button></div>
            <textarea class="cell-textarea" data-field="logs" data-idx="${idx}" placeholder="행동특성·누가기록 입력">${st.logs || ""}</textarea>
          </td>
          <td>
            <div class="cell-toolbar"><button type="button" class="mini-btn" data-action="gen-one" data-idx="${idx}">✦ AI 문장 생성</button><button type="button" class="mini-btn" data-action="to-final" data-idx="${idx}">→ 최종에 넣기</button></div>
            <div class="ai-box">${st.aiDraft || '<span class="muted">누가기록 입력 후 생성하세요.</span>'}</div>
            <div class="byte-meter">${aiBytes} Bytes</div>
          </td>
          <td>
            <textarea class="cell-textarea" data-field="finalText" data-idx="${idx}" placeholder="최종에 넣기 또는 직접 작성">${st.finalText || ""}</textarea>
            <div class="byte-meter">${finalBytes} Bytes</div>
          </td>
          <td class="center"><button type="button" class="del-btn" data-action="delete" data-idx="${idx}">🗑</button></td>
        </tr>`;
      })
      .join("");

    document.getElementById("rec-gen-all")?.addEventListener("click", async () => {
      for (let i = 0; i < currentStudents().length; i++) await generateOne(i);
    });

    document.getElementById("rec-paste-all")?.addEventListener("click", async () => {
      const list = currentStudents();
      let count = 0;
      list.forEach((s) => {
        if ((s.aiDraft || "").trim()) {
          s.finalText = s.aiDraft;
          count++;
        }
      });
      await persistLocal(`${count}명 최종 반영됨`);
      render();
    });

    document.getElementById("rec-copy-all")?.addEventListener("click", async () => {
      const txt = currentStudents()
        .map((s) => `${s.no} ${s.name}\t${(s.finalText || "").replace(/\s+/g, " ").trim()}`)
        .join("\n");
      if (!txt.trim()) return alert("복사할 최종 문장이 없습니다.");
      await navigator.clipboard?.writeText(txt);
      alert("선생님 최종 작성 문장을 일괄 복사했습니다.");
    });
  };

  el.querySelectorAll(".records-top-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeSubTab = btn.dataset.subtab;
      el.querySelectorAll(".records-top-tabs .tab-btn").forEach((b) =>
        b.classList.toggle("active", b === btn)
      );
      loadLocal();
    });
  });

  document.getElementById("rec-grade").addEventListener("change", (e) => {
    state.grade = e.target.value;
    loadLocal();
  });
  document.getElementById("rec-class").addEventListener("change", (e) => {
    state.classNo = e.target.value.trim() || "1";
    loadLocal();
  });
  subjectSelect.addEventListener("change", (e) => {
    state.subject = e.target.value;
    loadLocal();
  });

  document.getElementById("rec-add-btn").addEventListener("click", async () => {
    const list = currentStudents();
    const n = String(list.length + 1);
    list.push(
      activeSubTab === "subject"
        ? { no: n, name: `학생${n}`, perf: "", logs: "", level: "A", aiDraft: "", finalText: "" }
        : { no: n, name: `학생${n}`, logs: "", aiDraft: "", finalText: "" }
    );
    await persistLocal("학생 추가됨");
    render();
  });

  const downloadCsv = () => {
    const list = currentStudents();
    const header =
      activeSubTab === "subject"
        ? ["번호", "이름", "수행평가기록", "누가기록", "평가수준", "AI생성문장", "선생님최종문장"]
        : ["번호", "이름", "행동특성_누가기록", "AI생성문장", "선생님최종문장"];
    const rows = list.length
      ? list.map((s) =>
          activeSubTab === "subject"
            ? [s.no, s.name, s.perf, s.logs, s.level, s.aiDraft, s.finalText]
            : [s.no, s.name, s.logs, s.aiDraft, s.finalText]
        )
      : [];
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      activeSubTab === "subject"
        ? `고등_세특_${state.subject}_${state.grade}학년${state.classNo}반_${list.length ? "저장본" : "양식"}.csv`
        : `고등_행동특성_${state.grade}학년${state.classNo}반_${list.length ? "저장본" : "양식"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  document.getElementById("rec-template-btn").addEventListener("click", downloadCsv);
  document.getElementById("rec-export-btn").addEventListener("click", downloadCsv);

  const fileInput = document.getElementById("rec-file-input");
  document.getElementById("rec-upload-btn").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rows = parseCsvRows(await file.text(), activeSubTab);
    if (!rows.length) return alert("등록할 행을 찾지 못했습니다.");
    setStudents(rows);
    await persistLocal(`${rows.length}명 CSV 등록됨`);
    render();
    fileInput.value = "";
  });

  tbody.addEventListener("input", async (e) => {
    const idx = Number(e.target.dataset.idx);
    const field = e.target.dataset.field;
    const st = currentStudents()[idx];
    if (!st || !field) return;
    st[field] = e.target.value;
    await persistLocal("자동 임시저장");
    if (field === "finalText") {
      const meter = e.target.parentElement?.querySelector(".byte-meter");
      if (meter) meter.textContent = `${calcExcelLenbFormulaBytes(e.target.value)} Bytes`;
    }
  });

  tbody.addEventListener("change", async (e) => {
    if (e.target.dataset.field !== "level") return;
    const st = currentStudents()[Number(e.target.dataset.idx)];
    if (!st) return;
    st.level = e.target.value;
    await persistLocal("평가수준 저장됨");
  });

  const selectModal = document.getElementById("records-select-modal");
  tbody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    const list = currentStudents();
    const st = list[idx];
    if (!st) return;

    if (btn.dataset.action === "delete") {
      if (confirm(`${st.no}번 ${st.name} 행을 삭제하시겠습니까?`)) {
        list.splice(idx, 1);
        await persistLocal("행 삭제됨");
        render();
      }
    } else if (btn.dataset.action === "gen-one") {
      await generateOne(idx);
    } else if (btn.dataset.action === "to-final") {
      st.finalText = st.aiDraft || st.finalText;
      await persistLocal("최종 반영됨");
      render();
    } else if (btn.dataset.action === "open-modal") {
      const isSubject = activeSubTab === "subject";
      const groups = isSubject
        ? {
            [`${state.subject} 교과역량`]: SUBJECT_COMPETENCIES[state.subject] || [],
            "정의적 측면": AFFECTIVE_TRAITS,
          }
        : BEHAVIOR_CATEGORIES;

      const pool = Object.values(groups).flat();
      const parsed = splitExistingChipsAndBase(st.logs || "", pool);

      state.modalTarget = { mode: activeSubTab, idx };
      state.modalBaseText = parsed.baseText;
      state.selectedChips = parsed.selectedChips;

      document.getElementById("rec-modal-title").textContent = isSubject
        ? `${state.subject} 역량·정의적 특성 선택 — ${st.no}번 ${st.name}`
        : `행동특성 선택 — ${st.no}번 ${st.name}`;

      document.getElementById("rec-chip-groups").innerHTML = Object.entries(groups)
        .map(
          ([cat, chips]) => `
          <div class="chip-group">
            <div class="chip-group-title">${cat}</div>
            <div class="chip-list">
              ${chips
                .map((c) => {
                  const active = state.selectedChips.has(c) ? " selected" : "";
                  return `<button type="button" class="beh-chip${active}" data-chip="${escapeAttr(c)}">${c}</button>`;
                })
                .join("")}
            </div>
          </div>`
        )
        .join("");

      document.getElementById("rec-modal-text").value = composeModalText();
      selectModal.style.display = "flex";
    }
  });

  selectModal.addEventListener("click", (e) => {
    const chip = e.target.closest(".beh-chip");
    if (!chip) return;
    const val = chip.dataset.chip;
    if (state.selectedChips.has(val)) {
      state.selectedChips.delete(val);
      chip.classList.remove("selected");
    } else {
      state.selectedChips.add(val);
      chip.classList.add("selected");
    }
    document.getElementById("rec-modal-text").value = composeModalText();
  });

  document.getElementById("rec-modal-clear").addEventListener("click", () => {
    state.selectedChips.clear();
    selectModal.querySelectorAll(".beh-chip.selected").forEach((c) => c.classList.remove("selected"));
    document.getElementById("rec-modal-text").value = state.modalBaseText;
  });

  document.getElementById("rec-modal-close").addEventListener("click", () => {
    selectModal.style.display = "none";
  });

  document.getElementById("rec-modal-apply").addEventListener("click", async () => {
    const t = state.modalTarget;
    if (!t) return;
    const st = (t.mode === "subject" ? state.subjectStudents : state.behaviorStudents)[t.idx];
    if (st) st.logs = document.getElementById("rec-modal-text").value;
    selectModal.style.display = "none";
    await persistLocal("누가기록 반영됨");
    render();
  });

  const drawerModal = document.getElementById("records-drawer-modal");
  const drawerCol = () => (activeSubTab === "subject" ? "subject_drawers" : "behavior_drawers");

  document.getElementById("rec-drawer-save-btn").addEventListener("click", async () => {
    const list = currentStudents();
    if (!list.length) {
      alert("학생 명단이 비어 있어 기존 서랍 데이터를 보호하기 위해 저장을 중단했습니다.");
      return;
    }
    const drawerId =
      activeSubTab === "subject"
        ? `high_subj_${state.subject}_${state.grade}_${state.classNo}`
        : `high_beh_${state.grade}_${state.classNo}`;
    const lastHash = activeSubTab === "subject" ? state.lastSubjectHash : state.lastBehaviorHash;
    try {
      const res = await saveCloudBehaviorDrawer(
        drawerId,
        {
          title:
            activeSubTab === "subject"
              ? `고등 세특 · ${state.subject} ${state.grade}-${state.classNo}`
              : `고등 행발 · ${state.grade}-${state.classNo}`,
          schoolLevel: state.schoolLevel,
          grade: state.grade,
          classNo: state.classNo,
          subject: state.subject,
          students: list,
        },
        lastHash,
        drawerCol()
      );

      if (res?.skipped && res.reason === "EMPTY_STUDENTS_GUARD") {
        alert("학생 명단이 비어 있어 기존 서랍 데이터를 보호하기 위해 저장을 중단했습니다.");
      } else if (res?.skipped && res.reason === "NO_AUTH_OR_DB") {
        alert("구글 로그인 후 개인 서랍에 저장됩니다. (비밀수첩에는 저장 완료)");
      } else if (res?.skipped && res.reason === "UNCHANGED") {
        alert("변경 사항이 없어 DB 쓰기를 생략했습니다.");
      } else {
        const h = res?.hash || computePayloadHash(list);
        if (activeSubTab === "subject") state.lastSubjectHash = h;
        else state.lastBehaviorHash = h;
        alert("개인 DB 서랍에 저장되었습니다.");
      }
    } catch (err) {
      alert(`서랍 저장 실패: ${err.message}`);
    }
  });

  document.getElementById("rec-drawer-open-btn").addEventListener("click", async () => {
    const listEl = document.getElementById("rec-drawer-list");
    listEl.innerHTML = "불러오는 중...";
    drawerModal.style.display = "flex";
    const drawers = await listCloudBehaviorDrawers(drawerCol());
    listEl.innerHTML = drawers.length
      ? drawers
          .map(
            (d) =>
              `<div class="drawer-item"><div><strong>${d.title || d.id}</strong><div style="font-size:0.82rem;color:#64748b;">${d.studentCount || 0}명</div></div><button type="button" class="mini-btn" data-load-id="${d.id}">꺼내 쓰기</button></div>`
          )
          .join("")
      : "<p style='color:#64748b;'>저장된 개인 서랍이 없거나 로그인이 필요합니다.</p>";
  });

  drawerModal.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-load-id]");
    if (!btn) return;
    const drawers = await listCloudBehaviorDrawers(drawerCol());
    const target = drawers.find((d) => d.id === btn.dataset.loadId);
    if (!target) return;
    state.grade = String(target.grade || state.grade);
    state.classNo = String(target.classNo || state.classNo);
    if (target.subject) state.subject = target.subject;
    setStudents(Array.isArray(target.students) ? target.students : []);
    document.getElementById("rec-grade").value = state.grade;
    document.getElementById("rec-class").value = state.classNo;
    subjectSelect.value = state.subject;
    await persistLocal("서랍에서 불러옴");
    render();
    drawerModal.style.display = "none";
  });

  document.getElementById("rec-drawer-close").addEventListener("click", () => {
    drawerModal.style.display = "none";
  });

  loadLocal();
}