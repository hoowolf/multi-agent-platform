import { spawn } from "node:child_process";
import { getDataRoot } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST() {
  const child = spawn("explorer.exe", [getDataRoot()], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  return Response.json({ ok: true });
}
