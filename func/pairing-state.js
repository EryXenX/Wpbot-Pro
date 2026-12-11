export const pairingState = { code: "", status: "waiting", updatedAt: Date.now() };

export function setPairingCode(code) {
  pairingState.code = String(code || "");
  pairingState.status = "waiting";
  pairingState.updatedAt = Date.now();
}

export function setPairingStatus(status) {
  pairingState.status = status;
  if (status === "connected") pairingState.code = "";
  pairingState.updatedAt = Date.now();
}
