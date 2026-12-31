import { NextResponse } from "next/server";
import { badRequest, route } from "@/lib/api";
import { requireApi, STAFF } from "@/lib/auth/guard";
import { extractText, importDocumentText } from "@/lib/document-import";
import { rateLimit } from "@/lib/audit";
import { ApiError } from "@/lib/api";

export const maxDuration = 60;

/**
 * multipart: file (.docx/.pdf/.txt) OR text (from on-device OCR) + fileName,
 * subjectId?, difficulty, source, pyqYear?, pyqSession?, useLlm=true|false, dryRun=true|false
 * → parsed questions with suggested tags; on import they become DRAFTS.
 */
export const POST = route(async (req: Request) => {
  const ctx = await requireApi(...STAFF);
  if (!(await rateLimit(`parse:${ctx.userId}`, 30, 600))) throw new ApiError(429, "RATE_LIMITED", "Too many uploads. Please wait a few minutes.");
  const form = await req.formData();
  const file = form.get("file");
  const ocrText = form.get("text");
  let text: string;
  let kind: "docx" | "pdf" | "txt" | "image";
  let fileName: string;
  let scanned = false;
  let pages: number | undefined;
  if (typeof ocrText === "string" && ocrText.trim()) {
    if (ocrText.length > 500_000) throw badRequest("Text is too long. Split the document.");
    text = ocrText;
    fileName = String(form.get("fileName") || "ocr.txt").slice(0, 200);
    kind = /\.(png|jpe?g|webp|pdf)$/i.test(fileName) ? "image" : "txt";
  } else if (file instanceof File) {
    const r = await extractText(file);
    ({ text, kind, scanned, pages } = r);
    fileName = file.name;
  } else {
    throw badRequest("Choose a file to upload.");
  }

  if (scanned) {
    return NextResponse.json({ scanned: true, pages, total: 0, ready: 0, preview: [], warnings: ["This PDF is a scan (no text inside). Use “Read scanned pages on this device” to run OCR first."] });
  }
  const d = String(form.get("difficulty") || "medium");
  const s = String(form.get("source") || "own");
  const year = Number(form.get("pyqYear"));
  const result = await importDocumentText(
    text,
    fileName,
    kind,
    {
      dryRun: form.get("dryRun") !== "false",
      subjectId: (form.get("subjectId") as string) || null,
      difficulty: (["easy", "medium", "hard"].includes(d) ? d : "medium") as "easy" | "medium" | "hard",
      source: (["own", "pyq", "book"].includes(s) ? s : "own") as "own" | "pyq" | "book",
      pyqYear: Number.isInteger(year) && year > 1977 && year < 2101 ? year : null,
      pyqSession: ((form.get("pyqSession") as string) || "").slice(0, 200) || null,
      useLlm: form.get("useLlm") === "true",
    },
    ctx.userId,
  );
  return NextResponse.json({ scanned: false, ...result });
});
