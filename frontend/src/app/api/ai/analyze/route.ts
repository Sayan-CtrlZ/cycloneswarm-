import { NextResponse } from "next/server";
import { runServerTriage } from "@/lib/aiServer";
import type { RoutingSummary, ScenarioSnapshot } from "@/types/cyclone";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { snapshot?: ScenarioSnapshot; routing?: RoutingSummary };
    if (!body?.snapshot || !body?.routing) {
      return NextResponse.json({ detail: "Missing mission snapshot or routing" }, { status: 400 });
    }
    const result = await runServerTriage(body.snapshot, body.routing);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Unable to complete AI triage" }, { status: 500 });
  }
}
