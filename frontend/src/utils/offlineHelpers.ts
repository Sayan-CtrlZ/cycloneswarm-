import type { BriefingResponse, IssueRecord, ScenarioSnapshot } from "@/types/cyclone";

const TYPE_HI: Record<string, string> = {
  bridge_damaged: "पुल क्षतिग्रस्त",
  power_line_down: "बिजली की लाइन टूटी",
  road_flooded: "सड़क जलमग्न",
  embankment_breach: "तटबंध टूटा",
  road_blocked: "सड़क अवरुद्ध",
  houses_damaged: "मकान क्षतिग्रस्त",
};

const TYPE_OR: Record<string, string> = {
  bridge_damaged: "ପୋଲ କ୍ଷତିଗ୍ରସ୍ତ",
  power_line_down: "ବିଦ୍ୟୁତ ତାର ଛିଣ୍ଡିଛି",
  road_flooded: "ରାସ୍ତା ଜଳମଗ୍ନ",
  embankment_breach: "ନଦୀବନ୍ଧ ଭାଙ୍ଗିଛି",
  road_blocked: "ରାସ୍ତା ଅବରୋଧ",
  houses_damaged: "ଘର କ୍ଷତିଗ୍ରସ୍ତ",
};

const CAUSE_HI: Record<string, string> = {
  "flood water scouring the bridge base": "बाढ़ के पानी से पुल की नींव का कटाव",
  "cyclone storm surge collapsed concrete span": "चक्रवाती तूफ़ानी लहर से कंक्रीट हिस्सा टूटा",
  "debris impact weakened bridge piers": "मलबे की टक्कर से पुल के खंभे कमजोर हुए",
  "pole snapped by strong winds": "तेज़ हवा से बिजली का खंभा टूटा",
  "uprooted tree pulled down overhead lines": "उखड़े पेड़ से ऊपरी तार नीचे गिरे",
  "pole foundation undercut by flood current": "बाढ़ के बहाव से खंभे की नींव खिसकी",
  "tidal surge overtopped coastal highway": "ज्वारीय लहर से तटीय राजमार्ग डूबा",
  "river overflow submerging low-lying bend": "नदी के उफान से निचला मोड़ जलमग्न",
  "blocked culverts trapping storm water": "बंद पुलिया के कारण तूफ़ानी पानी भरा",
  "river overflow after heavy rain": "भारी बारिश के बाद नदी का पानी ऊपर से बहा",
  "storm surge eroded outer sea wall": "तूफ़ानी लहर से बाहरी समुद्री तटबंध कटा",
  "high-velocity runoff undercut coastal bund": "तेज़ बहाव से तटीय बांध नीचे से कटा",
  "fallen palm blocking highway lane": "गिरे ताड़ के पेड़ से राजमार्ग बंद",
  "uprooted banyan across village approach road": "गाँव की सड़क पर उखड़ा बरगद गिरा",
  "wind-blown debris obstructing single-lane road": "तेज़ हवा के मलबे से सड़क अवरुद्ध",
  "cyclone gusts tore off roof sheets": "चक्रवाती हवा से छत की चादरें उड़ीं",
  "standing flood water around village plinths": "गाँव के घरों के चारों ओर बाढ़ का पानी जमा",
  "falling tree struck coastal shelter roofs": "पेड़ गिरने से तटीय आश्रय की छत टूटी",
};

const CAUSE_OR: Record<string, string> = {
  "flood water scouring the bridge base": "ବନ୍ୟା ଜଳରେ ପୋଲ ମୂଳ ଧୋଇଯାଇଛି",
  "cyclone storm surge collapsed concrete span": "ବାତ୍ୟା ଜୁଆରରେ କଂକ୍ରିଟ ଅଂଶ ଭୁଶୁଡ଼ିଛି",
  "debris impact weakened bridge piers": "ଆବର୍ଜନା ଧକ୍କାରେ ପୋଲ ଖୁଣ୍ଟ ଦୁର୍ବଳ ହୋଇଛି",
  "pole snapped by strong winds": "ପ୍ରବଳ ପବନରେ ବିଦ୍ୟୁତ ଖୁଣ୍ଟ ଭାଙ୍ଗିଛି",
  "uprooted tree pulled down overhead lines": "ଉପୁଡ଼ିଥିବା ଗଛ ତାର ଟାଣି ନେଇଛି",
  "pole foundation undercut by flood current": "ବନ୍ୟା ସୁଅରେ ଖୁଣ୍ଟ ମୂଳ କ୍ଷୟ ହୋଇଛି",
  "tidal surge overtopped coastal highway": "ସମୁଦ୍ର ଜୁଆରରେ ଉପକୂଳ ରାଜପଥ ବୁଡ଼ିଛି",
  "river overflow submerging low-lying bend": "ନଦୀ ଉଛୁଳି ତଳୁଆ ମୋଡ଼ ବୁଡ଼ାଇଛି",
  "blocked culverts trapping storm water": "କଲଭର୍ଟ ବନ୍ଦ ହେବାରୁ ବର୍ଷା ପାଣି ଜମିଛି",
  "river overflow after heavy rain": "ପ୍ରବଳ ବର୍ଷା ପରେ ନଦୀ ଜଳ ଉଛୁଳିଛି",
  "storm surge eroded outer sea wall": "ସମୁଦ୍ର ଜୁଆରରେ ବାହ୍ୟ ବନ୍ଧ କ୍ଷୟ ହୋଇଛି",
  "high-velocity runoff undercut coastal bund": "ପ୍ରଖର ସ୍ରୋତରେ ଉପକୂଳ ବନ୍ଧ ଭାଙ୍ଗିଛି",
  "fallen palm blocking highway lane": "ପଡ଼ିଥିବା ତାଳଗଛ ରାଜପଥ ଅବରୋଧ କରିଛି",
  "uprooted banyan across village approach road": "ଉପୁଡ଼ିଥିବା ବରଗଛ ଗାଁ ରାସ୍ତା ବନ୍ଦ କରିଛି",
  "wind-blown debris obstructing single-lane road": "ପବନରେ ଉଡ଼ିଥିବା ଆବର୍ଜନା ରାସ୍ତା ବନ୍ଦ କରିଛି",
  "cyclone gusts tore off roof sheets": "ବାତ୍ୟା ପବନରେ ଘର ଛପର ଉଡ଼ିଯାଇଛି",
  "standing flood water around village plinths": "ଗାଁ ଘର ଚାରିପାଖେ ବନ୍ୟା ପାଣି ଜମିଛି",
  "falling tree struck coastal shelter roofs": "ଗଛ ପଡ଼ି ଆଶ୍ରୟସ୍ଥଳ ଛାତ ଭାଙ୍ଗିଛି",
};

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function buildLocalBriefing(
  snapshot: ScenarioSnapshot,
  issues: IssueRecord[],
  lang: "en" | "hi" | "or"
): BriefingResponse {
  const active = issues.filter((i) => i.status !== "dismissed").sort((a, b) => a.priority - b.priority || a.elapsed_s - b.elapsed_s);
  const highs = active.filter((i) => i.priority === 1);
  const meds = active.filter((i) => i.priority === 2);
  const dur = formatDuration(snapshot.elapsed_s);
  const cov = Math.round(snapshot.coverage_pct);
  let text = "";

  if (lang === "hi") {
    const verb = snapshot.status === "completed" ? "पूरा हुआ" : "जारी है";
    const hLine = highs.length
      ? "उच्च प्राथमिकता: " +
        highs.map((i) => `${i.grid_ref} पर ${TYPE_HI[i.type] || i.title} (${CAUSE_HI[i.cause] || i.cause})`).join("; ") +
        "।"
      : "उच्च प्राथमिकता: अभी तक कोई गंभीर क्षति नहीं मिली।";
    const mLine = meds.length
      ? "मध्यम प्राथमिकता: " +
        meds
          .slice(0, 4)
          .map((i) => `${i.grid_ref} पर ${TYPE_HI[i.type] || i.title} (${CAUSE_HI[i.cause] || i.cause})`)
          .join("; ") +
        "।"
      : "";
    text = [
      `सर्वेक्षण ${dur} में ${verb}। कुल ${active.length} समस्याएँ मिलीं, जिनमें ${highs.length} उच्च प्राथमिकता वाली हैं।`,
      hLine,
      mLine,
      `भूमि कवरेज: ${cov}%। उपयोग किए गए ड्रोन: ${snapshot.drone_count}।`,
    ]
      .filter(Boolean)
      .join("\n\n");
  } else if (lang === "or") {
    const verb = snapshot.status === "completed" ? "ଶେଷ ହୋଇଛି" : "ଚାଲିଛି";
    const hLine = highs.length
      ? "ଉଚ୍ଚ ପ୍ରାଥମିକତା: " +
        highs.map((i) => `${i.grid_ref} ରେ ${TYPE_OR[i.type] || i.title} (${CAUSE_OR[i.cause] || i.cause})`).join("; ") +
        "।"
      : "ଉଚ୍ଚ ପ୍ରାଥମିକତା: ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ଗୁରୁତର କ୍ଷତି ମିଳିନାହିଁ।";
    const mLine = meds.length
      ? "ମଧ୍ୟମ ପ୍ରାଥମିକତା: " +
        meds
          .slice(0, 4)
          .map((i) => `${i.grid_ref} ରେ ${TYPE_OR[i.type] || i.title} (${CAUSE_OR[i.cause] || i.cause})`)
          .join("; ") +
        "।"
      : "";
    text = [
      `ସର୍ଭେ ${dur} ରେ ${verb}। ମୋଟ ${active.length} ଟି ସମସ୍ୟା ମିଳିଛି, ସେଥିମଧ୍ୟରୁ ${highs.length} ଟି ଉଚ୍ଚ ପ୍ରାଥମିକତା ଅଟେ।`,
      hLine,
      mLine,
      `ଭୂମି କଭରେଜ୍: ${cov}%। ବ୍ୟବହୃତ ଡ୍ରୋନ୍: ${snapshot.drone_count}।`,
    ]
      .filter(Boolean)
      .join("\n\n");
  } else {
    const verb = snapshot.status === "completed" ? "complete" : "in progress";
    const hLine = highs.length
      ? "High priority: " + highs.map((i) => `${(i.title || i.type || "hazard").toLowerCase()} at ${i.grid_ref || "B2"} (${i.cause || "cyclone impact"})`).join("; ") + "."
      : "High priority: none reported so far.";
    const mLine = meds.length
      ? "Medium priority: " +
        meds
          .slice(0, 4)
          .map((i) => `${(i.title || i.type || "hazard").toLowerCase()} at ${i.grid_ref || "B2"} (${i.cause || "cyclone impact"})`)
          .join("; ") +
        "."
      : "";
    text = [
      `Survey ${verb} in ${dur}. ${active.length} issues found, ${highs.length} high priority.`,
      hLine,
      mLine,
      `Coverage: ${cov}% of land area. Drones used: ${snapshot.drone_count}.`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  return {
    lang,
    text,
    source: "offline-template",
    provider: "deterministic",
    model: "offline-template",
    guardrail_verified: true,
    cached: true,
    simulated: true,
    banner: "SIMULATED DATA — Offline verified briefing template.",
  };
}

export function downloadIssuesCsv(runId: string, issues: IssueRecord[]): void {
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [
    "# SIMULATED DATA — Synthetic CycloneSwarm post-cyclone damage report",
    ["id", "type", "title", "priority_label", "grid_ref", "cause", "recommended_action", "drone_id", "elapsed_s", "confidence", "status"].join(","),
    ...issues
      .slice()
      .sort((a, b) => a.priority - b.priority || a.elapsed_s - b.elapsed_s)
      .map((i) =>
        [
          i.id,
          i.type,
          i.title,
          i.priority_label,
          i.grid_ref,
          i.cause,
          i.recommended_action || "",
          i.drone_id,
          i.elapsed_s,
          i.confidence,
          i.status,
        ]
          .map(esc)
          .join(",")
      ),
  ];
  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cycloneswarm-${runId}-simulated.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
