const ORTHO_CHECKS = [
  { pattern: /워크샵/g, msg: "표기 점검: '워크샵' → '워크숍'" },
  { pattern: /레크레이션/g, msg: "표기 점검: '레크레이션' → '레크리에이션'" },
  { pattern: /리더쉽/g, msg: "표기 점검: '리더십' 표기 확인" },
  { pattern: /플랜카드|플랑카드|프랭카드/g, msg: "표기 점검: '플래카드' 표기 확인" },
  { pattern: /역활/g, msg: "표기 점검: '역할' 표기 확인" },
  { pattern: /차질없이/g, msg: "띄어쓰기 점검: '차질 없이'" },
  { pattern: /기한내/g, msg: "띄어쓰기 점검: '기한 내'" },
];

export function runClientDocChecks(text = "") {
  const src = String(text || "");
  const issues = [];

  ORTHO_CHECKS.forEach(({ pattern, msg }) => {
    if (pattern.test(src)) issues.push(msg);
  });

  if (/붙임\s*1\./.test(src) && !/붙임\s*2\./.test(src)) {
    issues.push("붙임 1개일 때 연번(1.) 생략 여부 확인");
  }
  if (/(교육장님|교장선생님)/.test(src)) {
    issues.push("공문 존칭 사용 여부 확인(민원 회신 외 지양)");
  }
  if (/\d{4}\.\s*0\d\./.test(src)) {
    issues.push("날짜 0 생략 형식 점검(예: 2026.12.23.)");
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