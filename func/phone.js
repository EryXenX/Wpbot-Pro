export function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^01\d{9}$/.test(digits)) digits = `88${digits}`;
  else if (/^1\d{9}$/.test(digits)) digits = `880${digits}`;
  if (!/^\d{8,15}$/.test(digits)) return "";
  if (digits.startsWith("880") && !/^8801\d{9}$/.test(digits)) return "";
  if (digits.startsWith("01")) return "";
  return digits;
}

export function maskPhone(value) {
  const digits = normalizePhone(value) || String(value || "").split("@")[0].split(":")[0].replace(/\D/g, "");
  return digits.length > 6 ? `${digits.slice(0, 4)}*****${digits.slice(-2)}` : digits ? "*****" : "";
}
