import { calcVoucherTotals } from "../rules/doc-rule-engine.js";

export function initClassroomOps() {
  const el = document.getElementById("section-classroom");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>5. 학급 운영 도구 (No-API 코어)</h3>
      <h4>자리 배치기</h4>
      <textarea id="seat-names" rows="3" style="width:100%;" placeholder="쉼표 또는 줄바꿈으로 학생 이름 입력"></textarea>
      <button id="seat-shuffle-btn" type="button" style="margin-top:6px;">무작위 배치</button>
      <div id="seat-grid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px;"></div>
    </div>
    <div class="panel">
      <h4>준비물 예산 플래너</h4>
      <input id="budget-cap" type="number" value="300000" style="width:160px;" /> 원 한도
      <textarea id="budget-items" rows="3" style="width:100%;margin-top:6px;" placeholder="품목,수량,단가 (예: 보드마카,2,15000)"></textarea>
      <button id="budget-calc-btn" type="button" style="margin-top:6px;">합계 계산</button>
      <p id="budget-result"></p>
    </div>
  `;

  document.getElementById("seat-shuffle-btn").addEventListener("click", () => {
    const names = document
      .getElementById("seat-names")
      .value.split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    document.getElementById("seat-grid").innerHTML = names
      .map((n, idx) => `<div class="panel" style="margin:0;padding:8px;">${idx + 1}번: ${n}</div>`)
      .join("");
  });

  document.getElementById("budget-calc-btn").addEventListener("click", () => {
    const cap = Number(document.getElementById("budget-cap").value) || 0;
    const items = document
      .getElementById("budget-items")
      .value.split("\n")
      .map((line) => {
        const [name, qty, unitPrice] = line.split(",").map((v) => v?.trim());
        return { name, qty: Number(qty), unitPrice: Number(unitPrice) };
      })
      .filter((it) => it.name);
    const { total } = calcVoucherTotals(items);
    const diff = cap - total;
    document.getElementById("budget-result").textContent =
      `합계: ${total.toLocaleString()}원 / 잔액: ${diff.toLocaleString()}원`;
  });
}