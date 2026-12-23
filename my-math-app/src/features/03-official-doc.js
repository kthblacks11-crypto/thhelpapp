import { postWorker } from "../core/worker-client.js";
import { maskSensitiveText } from "../core/privacy-masker.js";
import { runClientDocChecks } from "../rules/doc-rule-engine.js";

export function initOfficialDoc() {
  const el = document.getElementById("section-official-doc");
  if (!el) return;
  el.innerHTML = `
    <div class="panel">
      <h3>공문·계획서 에디터 (탭 A: 기안문 도우미)</h3>
      <select id="doc-mode">
        <option value="fill_missing">누락 항목 보완 (MISSING_FILL)</option>
        <option value="generate_doc">무상태 초안 생성 (FROM_SCRATCH)</option>
      </select>
      <textarea id="doc-input" rows="8" placeholder="기안문 초안 또는 조건을 입력하세요."></textarea>
      <button id="doc-run-btn" type="button">규칙 기반 AI 처리</button>
      <div id="doc-flags"></div>
      <pre id="doc-output"></pre>
    </div>
  `;

  document.getElementById("doc-run-btn").addEventListener("click", async () => {
    const raw = document.getElementById("doc-input").value;
    const mode = document.getElementById("doc-mode").value;
    const flags = runClientDocChecks(raw);
    document.getElementById("doc-flags").innerHTML = flags
      .map((f) => `<span class="flag-badge">${f}</span>`)
      .join("");

    const { masked, restore } = maskSensitiveText(raw);
    const res = await postWorker({
      action: mode,
      rulesOverride: ["rule1", "rule2", "rule4", "rule5"],
      payload: { draftText: masked, context: { mode } },
    });
    const finalText = restore(res.json ? JSON.stringify(res.json, null, 2) : res.text);
    document.getElementById("doc-output").textContent = finalText;
  });
}