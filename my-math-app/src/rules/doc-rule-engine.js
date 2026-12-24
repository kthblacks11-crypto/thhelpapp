const ORTHO_CHECKS = [
  { pattern: /워크샵/, msg: "표기 점검: '워크샵' → '워크숍'" },
  { pattern: /레크레이션/, msg: "표기 점검: '레크레이션' → '레크리에이션'" },
  { pattern: /리더쉽/, msg: "표기 점검: '리더십' 표기 확인" },
  { pattern: /플랜카드|플랑카드|프랭카드/, msg: "표기 점검: '플래카드' 표기 확인" },
  { pattern: /역활/, msg: "표기 점검: '역할' 표기 확인" },
  { pattern: /차질없이/, msg: "띄어쓰기 점검: '차질 없이'" },
  { pattern: /기한내/, msg: "띄어쓰기 점검: '기한 내'" },
];

export function calcLineStrokeCount(line = "") {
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

export function getStrokeStats(text = "") {
  const lines = String(text || "").split("\n");
  const counts = lines.map(calcLineStrokeCount);
  const maxLine = counts.length ? Math.max(...counts) : 0;
  const overLines = counts.filter((c) => c > 80).length;
  return { lineCount: lines.length, maxLine, overLines };
}

export function extractMarkdownTables(text = "") {
  const lines = String(text || "").split("\n");
  const tables = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const block = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (!(cur.startsWith("|") && cur.endsWith("|"))) break;
        block.push(cur);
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

export function runClientDocChecks(text = "", options = {}) {
  const src = String(text || "");
  if (!src.trim()) return [];
  const issues = [];

  ORTHO_CHECKS.forEach(({ pattern, msg }) => {
    if (pattern.test(src)) issues.push(msg);
  });

  if (/붙임\s*1\./.test(src) && !/붙임\s*2\./.test(src)) {
    issues.push("붙임 1개일 때 연번(1.) 생략 여부 확인");
  }
  if (/(교육장님|교장선생님)/.test(src) && !options.isCivilComplaint) {
    issues.push("공문 존칭 사용 여부 확인(민원 회신 외 지양)");
  }
  if (/\d{4}\.\s*0\d\./.test(src)) {
    issues.push("날짜 0 생략 형식 점검(예: 2026.12.23.)");
  }
  if (/(오전|오후)\s*\d{1,2}\s*시/.test(src)) {
    issues.push("24시각제 표기 점검(예: 15:20)");
  }
  if (/\n\s*\d+\.\s*\n\s*\d+\./.test(src)) {
    issues.push("항목(1., 2.) 사이 불필요한 빈 줄 감지");
  }

  const { overLines } = getStrokeStats(src);
  if (overLines > 0) {
    issues.push(`한 줄 80타 초과(${overLines}줄)`);
  }

  if (extractMarkdownTables(src).length > 0) {
    issues.push("표 포함됨(1칸~끝칸·이하 빈칸 확인)");
  }

  return issues;
}

export function calcVoucherTotals(items = [], budgetCap = null) {
  const normalized = (items || []).map((it) => {
    const qty = Number(it.qty) || 0;
    const unitPrice = Number(it.unitPrice) || 0;
    return {
      name: String(it.name || "").trim(),
      qty,
      unitPrice,
      subtotal: qty * unitPrice,
    };
  });

  const total = normalized.reduce((acc, row) => acc + row.subtotal, 0);
  const cap = budgetCap === null || budgetCap === undefined ? null : Number(budgetCap) || 0;
  const remaining = cap === null ? null : cap - total;

  return {
    items: normalized,
    count: normalized.length,
    total,
    remaining,
    isOverBudget: remaining !== null && remaining < 0,
  };
}
