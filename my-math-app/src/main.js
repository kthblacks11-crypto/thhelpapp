import { initAuthGuard, handleLogin, handleLogout, handleDeleteAccount } from "./core/auth-guard.js";
import { openSettings, closeSettings, saveApiKey } from "./core/worker-client.js";
import { initRecordsStudio } from "./features/02-records-studio.js";
import { initOfficialDoc } from "./features/03-official-doc.js";
import { initSlidesBuilder } from "./features/04-slides-builder.js";
import { initClassroomOps } from "./features/05-classroom-ops.js";
import { initPromptVault } from "./features/06-prompt-vault.js";
import { initSettingsAndVoucher } from "./features/07-settings-voucher.js";

function setupNavigation() {
  document.querySelectorAll("#workspace-nav .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.section;
      document.querySelectorAll("#workspace-nav .tab-btn").forEach((b) =>
        b.classList.toggle("active", b === btn)
      );
      document.querySelectorAll(".workspace-section").forEach((sec) => {
        sec.classList.toggle("active", sec.id === `section-${target}`);
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();

  document.getElementById("open-api-settings-btn")?.addEventListener("click", openSettings);
  document.getElementById("close-settings-btn")?.addEventListener("click", closeSettings);
  document.getElementById("save-api-key-btn")?.addEventListener("click", saveApiKey);
  document.getElementById("login-btn")?.addEventListener("click", handleLogin);
  document.getElementById("logout-btn")?.addEventListener("click", handleLogout);
  document.getElementById("delete-account-btn")?.addEventListener("click", handleDeleteAccount);

  initOfficialDoc();
  initRecordsStudio();
  initSlidesBuilder();
  initClassroomOps();
  initPromptVault();
  initSettingsAndVoucher();
  initAuthGuard();
});

import "./style.css";
import "./styles/01-dashboard.css";
import "./styles/02-records-studio.css";
import "./styles/03-official-doc.css";
import "./styles/04-slides-builder.css";
import "./styles/05-classroom-ops.css";
import "./styles/06-prompt-vault.css";
import "./styles/07-settings-voucher.css";