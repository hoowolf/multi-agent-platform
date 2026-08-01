import { deepSeekConfigured, DEEPSEEK_MODEL } from "@/lib/deepseek";
import { getDataRoot } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({
    ok: true,
    model: DEEPSEEK_MODEL,
    deepseekConfigured: deepSeekConfigured(),
    anysearchConfigured: Boolean(process.env.ANYSEARCH_API_KEY?.trim()),
    dataDir: getDataRoot(),
    demoFallback: process.env.LINGGOU_DEMO_FALLBACK !== "false",
  });
}
