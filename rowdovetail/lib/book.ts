import readWorkbook from "read-excel-file/universal-single-thread";
import {
  MAX_BYTES,
  MAX_CELLS,
  parseText,
  decodeFile,
  makeSheet,
  type Book,
  type Sheet,
} from "./data.ts";
export async function parseBook(name: string, data: ArrayBuffer | string): Promise<Book> {
  if (typeof data === "string") return parseText(data, name);
  if (data.byteLength > MAX_BYTES) throw Error("Choose a file of 15 MB or less.");
  if (/\.xls$/i.test(name)) throw Error("Save this older Excel workbook as .xlsx or CSV first.");
  const signature = new Uint8Array(data, 0, Math.min(data.byteLength, 2));
  if (/\.xlsx$/i.test(name) || (signature[0] === 80 && signature[1] === 75)) {
    let results;
    try {
      const { unzipSync } = await import("fflate");
      let expanded = 0;
      unzipSync(new Uint8Array(data), {
        filter(f) {
          expanded += f.originalSize;
          return false;
        },
      });
      if (expanded > 65000000) throw new RangeError();
      results = await readWorkbook(data, { trim: false, parseNumber: (x) => x });
    } catch (e) {
      throw Error(
        e instanceof RangeError
          ? "Workbook is too large. Try exporting one sheet as CSV."
          : "Couldn’t read this Excel workbook. Try an unencrypted .xlsx file or export to CSV.",
      );
    }
    const sheets: Sheet[] = [];
    const skipped: string[] = [];
    let cells = 0;
    for (const r of results) {
      if (!r.data.length) continue;
      cells += r.data.length * (r.data[0]?.length || 0);
      if (cells > MAX_CELLS * 2)
        throw Error("This workbook is too large. Save the sheets you need to a smaller file.");
      try {
        sheets.push(makeSheet(r.data, r.sheet));
      } catch (e) {
        skipped.push(r.sheet + " · " + (e as Error).message);
      }
    }
    if (!sheets.length) throw Error(skipped[0] || "No tabular sheets were found in this workbook.");
    return { name, sheets, ...(skipped.length ? { skipped } : {}) };
  }
  return parseText(decodeFile(data), name);
}
