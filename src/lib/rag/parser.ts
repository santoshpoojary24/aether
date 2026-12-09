import mammoth from "mammoth";
import * as XLSX from "xlsx";

export async function extractDocumentText(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string> {
  const lower = fileName.toLowerCase();

  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    const pdfParse = (await import("pdf-parse/lib/pdf-parse.js")).default;
    const data = await pdfParse(buffer);
    return data.text.trim();
  }

  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lower.endsWith(".docx")
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value.trim();
  }

  if (
    mimeType.includes("spreadsheet") ||
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls")
  ) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    return workbook.SheetNames.map((sheetName) => {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
      return `### Sheet: ${sheetName}\n${csv}`;
    }).join("\n\n");
  }

  // Plain text, CSV, Markdown, JSON, source code
  if (
    mimeType.startsWith("text/") ||
    /\.(md|txt|csv|json|ts|tsx|js|jsx|py|java|sql|yaml|yml|html|css|xml)$/i.test(lower)
  ) {
    return buffer.toString("utf-8").trim();
  }

  return "";
}

export function chunkText(
  text: string,
  chunkSize = 1100,
  overlap = 180
): string[] {
  const cleaned = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);
    if (end < cleaned.length) {
      const breakIdx = Math.max(
        cleaned.lastIndexOf("\n\n", end),
        cleaned.lastIndexOf(". ", end)
      );
      if (breakIdx > start + chunkSize * 0.5) {
        end = breakIdx + 1;
      }
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
