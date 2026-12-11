export const pairingState = {
  code: "",
  status: "waiting",
  needsNumber: false,
  maskedNumber: "",
  error: "",
  updatedAt: Date.now(),
};

export function setPairingCode(code) {
  pairingState.code = String(code || "");
  pairingState.error = "";
  pairingState.status = "waiting";
  pairingState.needsNumber = false;
  pairingState.updatedAt = Date.now();
}

export function setPairingStatus(status) {
  pairingState.status = status;
  if (status === "connected") {
    pairingState.code = "";
    pairingState.error = "";
    pairingState.needsNumber = false;
    pairingState.maskedNumber = "";
  }
  pairingState.updatedAt = Date.now();
}

export function setNeedsNumber(needs) {
  pairingState.needsNumber = !!needs;
  pairingState.updatedAt = Date.now();
}

export function setMaskedNumber(number) {
  const digits = String(number || "").replace(/\D/g, "");
  pairingState.maskedNumber = digits.length > 6
    ? `${digits.slice(0, 4)}*****${digits.slice(-2)}`
    : digits ? "*****" : "";
  pairingState.updatedAt = Date.now();
}

export function setPairingError(message) {
  pairingState.error = String(message || "");
  pairingState.code = "";
  pairingState.needsNumber = true;
  pairingState.updatedAt = Date.now();
}

export function clearPairingError() {
  pairingState.error = "";
  pairingState.updatedAt = Date.now();
}
