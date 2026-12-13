import { NextResponse } from "next/server";
import { runServerBriefing } from "@/lib/aiServer";
import type { ScenarioSnapshot } from "@/types/cyclone";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { snapshot?: ScenarioSnapshot; lang?: "en" | "hi" | "or" };
    if (!body?.snapshot) {
      return NextResponse.json({ detail: "Missing snapshot" }, { status: 400 });
    }
    const lang = body.lang === "hi" || body.lang === "or" ? body.lang : "en";
    const result = await runServerBriefing(body.snapshot, lang);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Unable to generate briefing" }, { status: 500 });
  }
}
