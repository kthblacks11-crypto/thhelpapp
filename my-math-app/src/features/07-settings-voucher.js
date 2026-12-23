import { postWorker, getApiKey } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import { calcVoucherTotals } from "../rules/doc-rule-engine.js";

export function initSettingsAndVoucher() {
  const el = document.getElementById("section-settings");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>7. 설정 (API & 보안)</h3>
      <label>Gemini API 키 (BYOK, 기기 로컬 저장)</label>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <input id="byok-key-input" type="password" style="flex:1;" placeholder="AIza..." />
        <button id="byok-save-btn" type="button">저장</button>
      </div>
    </div>
    <div class="panel">
      <h3>탭 B: 품의서 회계지침 검토기</h3>
      <textarea id="voucher-items" rows="4" style="width:100%;" placeholder="품목,수량,단가 (예: 현수막,1,80000)"></textarea>
      <textarea id="voucher-note" rows="3" style="width:100%;margin-top:6px;" placeholder="비목·지침 메모 및 계좌/내부 IP 포함 원문"></textarea>
      <button id="voucher-audit-btn" type="button" style="margin-top:8px;">회계지침 검토 요청 (POST)</button>
      <p id="voucher-calc"></p>
      <pre id="voucher-result" style="white-space:pre-wrap;"></pre>
    </div>
  `;

  const keyInput = document.getElementById("byok-key-input");
  keyInput.value = getApiKey();

  document.getElementById("byok-save-btn").addEventListener("click", () => {
    localStorage.setItem("gemini_api_key", keyInput.value.trim());
    alert("API 키가 저장되었습니다.");
  });

  document.getElementById("voucher-audit-btn").addEventListener("click", async () => {
    const items = document
      .getElementById("voucher-items")
      .value.split("\n")
      .map((line) => {
        const [name, qty, unitPrice] = line.split(",").map((v) => v?.trim());
        return { name, qty: Number(qty), unitPrice: Number(unitPrice) };
      })
      .filter((it) => it.name);

    const totals = calcVoucherTotals(items);
    document.getElementById("voucher-calc").textContent =
      `1차 계산 합계: ${totals.total.toLocaleString()}원 (${totals.count}건)`;

    const rawNote = document.getElementById("voucher-note").value;
    const { masked, restore } = maskSensitiveText(rawNote);

    try {
      const res = await postWorker({
        action: "review_voucher",
        rulesOverride: ["rule1", "rule3", "rule5", "rule6"],
        payload: {
          voucher: { items, totals, note: masked },
        },
      });
      const finalText = restore(res.json ? JSON.stringify(res.json, null, 2) : res.text);
      document.getElementById("voucher-result").textContent = finalText;
    } catch (err) {
      document.getElementById("voucher-result").textContent = `오류: ${err.message}`;
    }
  });
}