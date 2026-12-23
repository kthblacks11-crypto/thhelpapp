export function maskSensitiveText(text = "") {
  const tokenMap = new Map();
  let counter = 0;

  const tokenize = (prefix, match) => {
    const token = `__${prefix}_${++counter}__`;
    tokenMap.set(token, match);
    return token;
  };

  let masked = String(text)
    // 주민등록번호·외국인등록번호 유사 패턴
    .replace(/\b\d{6}-?[1-4]\d{6}\b/g, (m) => tokenize("RRN", m))
    // 계좌번호 유사 패턴
    .replace(/\b\d{2,6}-\d{2,6}-\d{2,8}\b/g, (m) => tokenize("ACCT", m))
    // 내부 IPv4 주소
    .replace(/\b(?:10|127|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}\b/g, (m) =>
      tokenize("IP", m)
    )
    // 휴대폰 번호
    .replace(/\b01[016789]-?\d{3,4}-?\d{4}\b/g, (m) => tokenize("TEL", m));

  const restore = (output = "") => {
    let result = String(output);
    tokenMap.forEach((original, token) => {
      result = result.split(token).join(original);
    });
    return result;
  };

  return {
    masked,
    restore,
    maskedCount: tokenMap.size,
  };
}