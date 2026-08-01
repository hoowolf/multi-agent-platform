import { listSkillOptions } from "@/lib/skills";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({ skills: listSkillOptions() });
}
