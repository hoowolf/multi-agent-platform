import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { getDataRoot } from "./storage";

export function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  details?: Record<string, unknown>,
) {
  try {
    const logDir = path.join(getDataRoot(), "logs");
    mkdirSync(logDir, { recursive: true });
    appendFileSync(
      path.join(logDir, "app.log"),
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        event,
        ...details,
      })}\n`,
      "utf8",
    );
  } catch {
    // Logging must never make a user operation fail.
  }
}
