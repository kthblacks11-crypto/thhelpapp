export const WORKER_URL =
  "https://script.google.com/macros/s/AKfycbxehwLApL_bfd7niBNRJIszeypiEZ-zeMA9VUEJRMeSC8JtANkG2AgE39yJDJQtsTWn/exec";

export function getApiKey() {
  return (localStorage.getItem("gemini_api_key") || "").trim();
}

/**
 * 모든 AI 요청을 백엔드 Apps Script에 POST로 전달합니다.
 * action(서랍 별칭), rulesOverride, strictMode를 함께 보내 규칙 기반 응답을 강제합니다.
 */
export async function postWorker({
  action,
  payload = {},
  rulesOverride = [],
  requireKey = true,
}) {
  const apiKey = getApiKey();
  if (requireKey && !apiKey) {
    throw new Error("API_KEY_MISSING");
  }

  const body = {
    action,
    apiKey,
    strictRules: true,
    rulesOverride,
    ...payload,
  };

  const res = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }

  const data = await res.json();
  if (data.error) {
    throw new Error(data.error);
  }

  const rawText =
    data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  let parsed = null;
  try {
    parsed = JSON.parse(rawText.replace(/```json\n?/gi, "").replace(/```/g, "").trim());
  } catch (_) {
    parsed = null;
  }

  return { raw: data, text: rawText, json: parsed };
}