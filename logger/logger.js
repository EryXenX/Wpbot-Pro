// GoatBot-Pro-র logger/ ফোল্ডারের WhatsApp সংস্করণ — pino দিয়ে structured log।
import pino from "pino";

export function createLogger(level = "info") {
  return pino({ level });
}
export default createLogger;
