import "./core/auth-guard.js";
import { initDashboard } from "./features/01-dashboard.js";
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
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".workspace-section").forEach((sec) => {
        sec.classList.toggle("active", sec.id === `section-${target}`);
      });
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  initDashboard();
  initRecordsStudio();
  initOfficialDoc();
  initSlidesBuilder();
  initClassroomOps();
  initPromptVault();
  initSettingsAndVoucher();
});