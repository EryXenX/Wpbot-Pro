// WhatsApp version of GoatBot-Pro's logger/ folder — structured logging with pino.
import pino from "pino";

export function createLogger(level = "info") {
  return pino({ level });
}
export default createLogger;
