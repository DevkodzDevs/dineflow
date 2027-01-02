import { PARTS, STEP } from "@/lib/qa/steps";
import { SEVERITY, fixedProblems, openProblems, summarise, type Mark, type Result, type Round, type Tester } from "@/lib/qa/score";
import { download, xlsx, XLSX_TYPE } from "@/lib/xlsx";

/** The round as a PDF (jsPDF, loaded on the press) and as Excel — the same sums as the page (lib/qa/score). */
export type Report = { round: Round; testers: Tester[]; results: Result[]; urls: Record<string, string> };
const WORD: Record<Mark, string> = { pass: "PASS", problem: "PROBLEM", retest: "RETEST", left: "Not finished" };
const at = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const file = (r: Round, ext: string) => `dineflow-test-report-${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "round"}.${ext}`;
const strip = (s: string) => s.replace(/\*/g, "");
const partOf = (t: Tester) => (t.part ? `Part ${t.part}: ${PARTS[t.part]}` : "Every part");

export function exportExcel({ round, testers, results }: Report) {
  const sum = summarise(testers, results), who = new Map(testers.map((t) => [t.id, t.name]));
  const row = (r: Result) => { const s = STEP.get(r.step); return [s ? `${s.section.part}.${s.no}` : r.step, s?.section.title.en ?? "", s?.title.en ?? r.step, SEVERITY[r.severity ?? "wrong"].en, r.note, who.get(r.tester_id) ?? "", r.shots.length, r.device, at(r.updated_at)]; };
  const head = ["Step", "Section", "Test", "How bad", "What happened", "Found by", "Screenshots", "Device", "When"];
  download(file(round, "xlsx"), xlsx([
    { name: "Result", rows: [["Round", round.name], ["Tested in", round.place], ["Result", WORD[sum.mark]], ["Steps", sum.total], ["Pass", sum.count.pass], ["Problem", sum.count.problem], ["Retest", sum.count.retest], ["Not done", sum.count.left]], widths: [16, 40] },
    { name: "Sections", rows: [["Part", "Section", "Result", "Steps", "Pass", "Problem", "Retest", "Not done"], ...sum.sections.map((s) => [s.section.part, s.section.title.en, WORD[s.mark], s.steps.length, ...(["pass", "problem", "retest", "left"] as const).map((m) => s.steps.filter((x) => x.mark === m).length)])] },
    { name: "Problems", rows: [["Status", ...head], ...openProblems(results).map((r) => [WORD[r.status], ...row(r)])] },
    { name: "Fixed", rows: [head, ...fixedProblems(results).map(row)] },
    { name: "Every step", rows: [["Step", "Section", "Test", "Should happen", "Result"], ...sum.sections.flatMap((s) => s.steps.map((x) => [`${s.section.part}.${Number(x.step.id.slice(2))}`, s.section.title.en, x.step.title.en, strip(x.step.want.en), WORD[x.mark]]))] },
    { name: "People", rows: [["Name", "Part", "Pass", "Problem", "Retest"], ...testers.map((t) => { const mine = results.filter((r) => r.tester_id === t.id); return [t.name, partOf(t), ...(["pass", "problem", "retest"] as const).map((m) => mine.filter((r) => r.status === m).length)]; })] },
  ]), XLSX_TYPE);
}

const COLOUR: Record<Mark, [number, number, number]> = { pass: [23, 125, 63], problem: [190, 36, 36], retest: [176, 98, 8], left: [110, 110, 120] };
/** jsPDF's own fonts are Latin-1. Everyday signs are swapped for plain ones; words in Tamil or Hindi are drawn as a picture. */
const plain = (s: string) => s.replace(/₹/g, "Rs ").replace(/[—–]/g, "-").replace(/→/g, ">").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/−/g, "-").replace(/\*/g, "");

export async function exportPdf({ round, testers, results, urls }: Report) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 44, FOOT = 40; let y = M;
  const need = (h: number) => { if (y + h > H - FOOT) { doc.addPage(); y = M; } };
  const sum = summarise(testers, results), who = new Map(testers.map((t) => [t.id, t.name]));
  const font = (size: number, bold = false, c: [number, number, number] = [28, 28, 34]) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...c); };

  /** Words at x, wrapped to w; moves y past them. */
  const words = (text: string, x: number, w: number, size: number, bold = false, c: [number, number, number] = [28, 28, 34]) => {
    const s = plain(text), lh = size * 1.35;
    if (!/[^\x09\x0A\x0D\x20-\xFF]/.test(s)) {
      font(size, bold, c);
      for (const line of doc.splitTextToSize(s, w) as string[]) { need(lh); doc.text(line, x, y + size); y += lh; }
      return;
    }
    const k = 3, cv = document.createElement("canvas"), g = cv.getContext("2d")!, face = `${bold ? "700 " : ""}${size * k}px "Noto Sans Tamil","Nirmala UI","Tamil Sangam MN","Noto Sans Devanagari",sans-serif`;
    g.font = face; const lines: string[] = [];
    for (const para of s.split("\n")) { let l = ""; for (const word of para.split(" ")) { if (l && g.measureText(`${l} ${word}`).width > w * k) { lines.push(l); l = word; } else l = l ? `${l} ${word}` : word; } lines.push(l); }
    for (const line of lines) {
      const h = size * 1.5; need(h); cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k); g.font = face; g.fillStyle = `rgb(${c.join(",")})`; g.textBaseline = "middle"; g.fillText(line, 0, cv.height / 2);
      doc.addImage(cv.toDataURL("image/png"), "PNG", x, y, w, h, undefined, "FAST"); y += h;
    }
  };
  const chip = (m: Mark, x: number, top: number) => { const t = WORD[m]; font(8, true); const w = doc.getTextWidth(t) + 12; doc.setFillColor(...COLOUR[m]); doc.roundedRect(x, top, w, 15, 4, 4, "F"); doc.setTextColor(255, 255, 255); doc.text(t, x + 6, top + 10.5); return w; };
  const title = (t: string) => { need(70); y += 20; words(t, M, W - M * 2, 15, true); y += 6; };
  const rule = () => { doc.setDrawColor(222, 222, 218); doc.setLineWidth(0.6); doc.line(M, y, W - M, y); };

  doc.setFillColor(...COLOUR[sum.mark]); doc.rect(0, 0, W, 8, "F"); y = 40;
  words("DineFlow test report", M, W - M * 2, 24, true);
  words([round.name, round.place ? `Tested in ${round.place}` : "", at(new Date().toISOString())].filter(Boolean).join("  |  "), M, W - M * 2, 10.5, false, [96, 96, 106]);
  y += 14; chip(sum.mark, M, y); y += 30;
  const tiles: [string, Mark][] = [["Pass", "pass"], ["Problem", "problem"], ["Retest", "retest"], ["Not done", "left"]], tw = (W - M * 2 - 30) / 4;
  tiles.forEach(([l, m], i) => { const x = M + i * (tw + 10); doc.setFillColor(245, 245, 242); doc.roundedRect(x, y, tw, 56, 6, 6, "F"); font(22, true, COLOUR[m]); doc.text(String(sum.count[m]), x + 12, y + 28); font(9.5, false, [96, 96, 106]); doc.text(`${l} of ${sum.total}`, x + 12, y + 45); });
  y += 62;

  title("Sections");
  for (const s of sum.sections) { need(24); rule(); font(11, true); doc.text(plain(s.section.title.en), M, y + 16); font(9.5, false, [96, 96, 106]); doc.text(`${s.steps.filter((x) => x.mark === "pass").length} of ${s.steps.length} pass`, M + 270, y + 16); chip(s.mark, M + 390, y + 5); y += 25; }

  const problem = async (r: Result, mark: Mark) => {
    const s = STEP.get(r.step); need(74); rule(); y += 9; const cw = chip(mark, M, y); font(9, true, [60, 60, 68]); doc.text(SEVERITY[r.severity ?? "wrong"].en, M + cw + 8, y + 10.5); y += 20;
    words(s ? `${s.section.part}.${s.no}  ${s.title.en}` : r.step, M, W - M * 2, 12, true);
    words(r.note ?? "(no note)", M, W - M * 2, 11);
    if (s) words(`Should happen: ${s.want.en}`, M, W - M * 2, 9.5, false, [96, 96, 106]);
    words([who.get(r.tester_id), r.device?.replace(/[·]/g, "|").replace(/×/g, "x"), at(r.updated_at)].filter(Boolean).join("  |  "), M, W - M * 2, 9, false, [96, 96, 106]);
    // the screenshots, two to a row; a little smaller where that keeps them on the page with their words
    const col = (W - M * 2 - 12) / 2; let x = M, row = 0, tall = 300;
    for (const p of r.shots) {
      const img = await picture(urls[p]); if (!img) { words("(a screenshot could not be read)", M, W - M * 2, 9, false, COLOUR.problem); continue; }
      if (x === M) { const left = H - FOOT - y - 14; tall = left >= 170 ? Math.min(300, left) : 300; }
      const k = Math.min(col / img.w, tall / img.h), w = img.w * k, h = img.h * k;
      if (x === M) { need(h + 8); } else if (y + h > H - FOOT) { y += row + 8; x = M; row = 0; need(h + 8); }
      doc.addImage(img.data, "JPEG", x, y + 4, w, h, undefined, "FAST"); doc.setDrawColor(210, 210, 206); doc.rect(x, y + 4, w, h); row = Math.max(row, h);
      if (x === M) x = M + col + 12; else { y += row + 10; x = M; row = 0; }
    }
    if (row) y += row + 10;
    y += 8;
  };
  const open = openProblems(results), fixed = fixedProblems(results);
  title(open.length ? `Open problems (${open.length})` : "No open problems");
  for (const r of open) await problem(r, r.status);
  if (fixed.length) { title(`Found and fixed (${fixed.length})`); for (const r of fixed) await problem(r, "pass"); }

  title("Every step");
  for (const s of sum.sections) { need(40); y += 6; words(s.section.title.en, M, W - M * 2, 11, true); for (const x of s.steps) { need(20); rule(); font(10); doc.text(plain(`${s.section.part}.${Number(x.step.id.slice(2))}  ${x.step.title.en}`), M, y + 13); chip(x.mark, M + 390, y + 2.5); y += 20; } }
  title("People");
  for (const t of testers) { const mine = results.filter((r) => r.tester_id === t.id), c = (m: string) => mine.filter((r) => r.status === m).length; need(34); rule(); y += 4; words(t.name, M, 200, 10.5, true); words(`${partOf(t)}  |  ${c("pass")} pass, ${c("problem")} problem, ${c("retest")} retest`, M, W - M * 2, 9.5, false, [96, 96, 106]); y += 4; }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) { doc.setPage(p); font(8, false, [140, 140, 148]); doc.text("DineFlow test report", M, H - 20); doc.text(`Page ${p} of ${pages}`, W - M, H - 20, { align: "right" }); }
  download(file(round, "pdf"), new Uint8Array(doc.output("arraybuffer")) as never, "application/pdf");
}

/** A screenshot as a JPEG the PDF takes, 1100px at most on its long side. */
async function picture(url?: string) {
  if (!url) return null;
  try {
    const b = await createImageBitmap(await (await fetch(url)).blob()), k = Math.min(1, 1100 / Math.max(b.width, b.height)), c = document.createElement("canvas");
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.8), w: c.width, h: c.height };
  } catch { return null; }
}
