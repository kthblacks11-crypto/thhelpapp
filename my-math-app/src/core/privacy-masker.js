export function maskSensitiveText(text = "") {
  const map = new Map();
  let idx = 0;
  const put = (label, match) => {
    const token = `__${label}_${++idx}__`;
    map.set(token, match);
    return token;
  };

  let masked = String(text)
    .replace(/\b\d{6}-?[1-4]\d{6}\b/g, (m) => put("ID_MASK", m))
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (m) => put("IP", m))
    .replace(/\b\d{2,6}-\d{2,6}-\d{2,8}\b/g, (m) => put("ACCT", m));

  return { masked, restore: (out = "") => {
    let result = String(out);
    map.forEach((orig, token) => { result = result.split(token).join(orig); });
    return result;
  }};
}