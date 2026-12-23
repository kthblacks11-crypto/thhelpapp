const VAULT_KEY = "thhelpapp_prompt_vault_v1";

export function initPromptVault() {
  const el = document.getElementById("section-vault");
  if (!el) return;

  el.innerHTML = `
    <div class="panel">
      <h3>6. 프롬프트·양식 보관함</h3>
      <input id="vault-title" type="text" placeholder="템플릿 이름 (예: 학년부장 공문 양식)" style="width:100%;margin-bottom:6px;" />
      <textarea id="vault-body" rows="5" style="width:100%;" placeholder="시스템 프롬프트 또는 양식 본문"></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
        <button id="vault-save-btn" type="button">로컬 저장</button>
        <button id="vault-export-btn" type="button">JSON 복사</button>
      </div>
      <ul id="vault-list" style="margin-top:12px;"></ul>
    </div>
  `;

  const renderList = () => {
    const list = JSON.parse(localStorage.getItem(VAULT_KEY) || "[]");
    document.getElementById("vault-list").innerHTML = list
      .map((item) => `<li><strong>${item.title}</strong>: ${item.body.slice(0, 80)}</li>`)
      .join("");
  };

  document.getElementById("vault-save-btn").addEventListener("click", () => {
    const title = document.getElementById("vault-title").value.trim() || "무제";
    const body = document.getElementById("vault-body").value;
    const list = JSON.parse(localStorage.getItem(VAULT_KEY) || "[]");
    list.unshift({ title, body, updatedAt: new Date().toISOString() });
    localStorage.setItem(VAULT_KEY, JSON.stringify(list));
    renderList();
  });

  document.getElementById("vault-export-btn").addEventListener("click", async () => {
    await navigator.clipboard?.writeText(localStorage.getItem(VAULT_KEY) || "[]");
    alert("JSON을 클립보드에 복사했습니다.");
  });

  renderList();
}