export function runClientDocChecks(text = "") {
  const issues = [];
  if (/워크샵|레크레이션|리더쉽|플랜카드|플랑카드|역활/.test(text)) {
    issues.push("어문 규범 표기 점검 필요(워크숍/레크리에이션/리더십/역할 등)");
  }
  if (/붙임\s*1\./.test(text) && !/붙임\s*2\./.test(text)) {
    issues.push("붙임이 1개일 때는 연번(1.) 생략 검토");
  }
  return issues;
}

export function calcVoucherTotals(items = []) {
  const total = items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
  return { total, count: items.length };
}