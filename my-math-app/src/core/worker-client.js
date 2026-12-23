export const WORKER_URL =
  "https://script.google.com/macros/s/AKfycbxehwLApL_bfd7niBNRJIszeypiEZ-zeMA9VUEJRMeSC8JtANkG2AgE39yJDJQtsTWn/exec";

export function getApiKey() {
  return (localStorage.getItem("gemini_api_key") || "").trim();
}

export function openSettings() {
  const input = document.getElementById("api-key-input");
  const modal = document.getElementById("settings-modal");
  if (input) input.value = getApiKey();
  if (modal) modal.style.display = "flex";
}

export function closeSettings() {
  const modal = document.getElementById("settings-modal");
  if (modal) modal.style.display = "none";
}

export function saveApiKey() {
  const input = document.getElementById("api-key-input");
  const key = (input?.value || "").trim();
  if (!key) {
    alert("API 키를 입력해주세요.");
    return;
  }
  localStorage.setItem("gemini_api_key", key);
  alert("API 키가 기기에 안전하게 저장되었습니다.");
  closeSettings();
}

export function requireApiKey() {
  const apiKey = getApiKey();
  if (!apiKey) {
    if (
      confirm(
        "🤖 AI 기능을 사용하려면 구글 Gemini API 키 등록이 필요합니다.\n지금 'API 키 설정' 창을 열어 키를 등록하시겠습니까?"
      )
    ) {
      openSettings();
    }
    return false;
  }
  return true;
}

export async function checkApiError(response) {
  if (!response.ok) {
    let errMsg = "";
    try {
      const errData = await response.json();
      errMsg = errData.error?.message || errData.error || "";
    } catch (_) {
      errMsg = response.statusText || "";
    }

    let koreanError = "서버와 통신 중 알 수 없는 문제가 발생했습니다.";
    if (response.status === 400) {
      koreanError = errMsg.includes("API key not valid")
        ? "입력하신 API 키가 유효하지 않습니다. 키를 다시 확인해주세요."
        : "요청 형식이 잘못되었습니다. 입력 내용을 확인해주세요.";
    } else if (response.status === 401 || response.status === 403) {
      koreanError = "입력하신 API 키가 잘못되었거나 권한이 없습니다. API 키를 다시 확인해주세요!";
    } else if (response.status === 404) {
      koreanError = "AI 모델 버전을 찾을 수 없습니다. (시스템 관리자에게 문의하세요)";
    } else if (
      response.status === 429 ||
      errMsg.includes("quota") ||
      errMsg.includes("RESOURCE_EXHAUSTED")
    ) {
      koreanError =
        "무료 사용량(할당량) 한도를 초과했습니다! ⚙️설정에서 새로운 API 키를 발급받아 입력해주세요.";
    } else if (response.status === 500) {
      koreanError = "구글 AI 서버 내부에서 오류가 발생했습니다. 잠시 후 다시 시도해주세요.";
    } else if (
      response.status === 503 ||
      errMsg.includes("high demand") ||
      errMsg.includes("overloaded")
    ) {
      koreanError = "현재 구글 서버 접속자가 많아 일시적으로 바쁩니다! 10초 후 다시 눌러주세요.";
    }

    throw new Error(koreanError);
  }
}

export async function postWorker({
  action,
  payload = {},
  rulesOverride = [],
  requireKey = true,
}) {
  if (requireKey && !requireApiKey()) {
    throw new Error("API_KEY_CANCELLED");
  }

  const res = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({
      action,
      apiKey: getApiKey(),
      strictRules: true,
      rulesOverride,
      ...payload,
    }),
  });

  await checkApiError(res);

  const data = await res.json();
  if (data.error) {
    throw new Error(data.error);
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  let parsed = null;
  try {
    parsed = JSON.parse(rawText.replace(/```json\n?/gi, "").replace(/```/g, "").trim());
  } catch (_) {
    parsed = null;
  }

  return { raw: data, text: rawText, json: parsed };
}