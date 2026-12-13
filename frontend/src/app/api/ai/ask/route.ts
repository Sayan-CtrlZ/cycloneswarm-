import { NextResponse } from "next/server";
import { runServerAsk } from "@/lib/aiServer";
import type { RoutingSummary, ScenarioSnapshot } from "@/types/cyclone";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      snapshot?: ScenarioSnapshot;
      routing?: RoutingSummary;
      question?: string;
      lang?: "en" | "hi" | "or";
    };
    if (!body?.snapshot || !body?.routing || !body?.question || body.question.length > 600) {
      return NextResponse.json({ detail: "Invalid question payload" }, { status: 400 });
    }
    const lang = body.lang === "hi" || body.lang === "or" ? body.lang : "en";
    const result = await runServerAsk(body.snapshot, body.routing, body.question, lang);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Unable to answer question" }, { status: 500 });
  }
}
