import { strToU8, zipSync } from "fflate";
import type { Row } from "./data.ts";
import { asMatrix, summary, type Result, type Options, type Entry } from "./diff.ts";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const entities: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" };
function escape(value: string) {
  if (value.length > 32767) throw Error("A value exceeds Excel’s cell limit. Export JSON instead.");
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"]/g, (x) => entities[x]);
}
function colName(num: number) {
  let out = "";
  num++;
  while (num) {
    num--;
    out = String.fromCharCode(65 + (num % 26)) + out;
    num = Math.floor(num / 26);
  }
  return out;
}
const text = (address: string, v: string, style: number, numeric = false) => {
  if (numeric && /^[+-]?\d+(\.\d+)?$/.test(v) && v.length < 16)
    return `<c r="${address}" s="${style}"><v>${Number(v)}</v></c>`;
  return `<c r="${address}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
};
function sheet(matrix: Row[], diff = false) {
  const widths = matrix[0].map((h, i) =>
    Math.min(56, Math.max(14, ...matrix.slice(0, 300).map((r) => (r[i]?.length || 0) + 4))),
  );
  const rows = matrix
    .map((row, i) => {
      const color =
        row[0] === "Changed" ? 2 : row[0] === "Added" ? 3 : row[0] === "Removed" ? 4 : 0;
      const cells = row
        .map((v, j) => {
          const style =
            i === 0
              ? 1
              : diff && j === 0
                ? color
                : diff && row[0] === "Changed" && j === 4
                  ? 4
                  : diff && row[0] === "Changed" && j === 5
                    ? 3
                    : 0;
          return text(colName(j) + (i + 1), v, style, i > 0 && diff && j === 6);
        })
        .join("");
      return `<row r="${i + 1}" ht="${i === 0 ? 26 : 20}" customHeight="1">${cells}</row>`;
    })
    .join("");
  return (
    xml +
    `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData>${diff ? `<autoFilter ref="A1:${colName(matrix[0].length - 1)}${matrix.length}"/>` : ""}</worksheet>`
  );
}
const fills = ["253CA5", "FFF1B1", "D5F4DA", "FFE0DA"];
const styles =
  xml +
  `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><color rgb="FF192540"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join("")}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${[0, 2, 3, 4, 5].map((n) => `<xf xfId="0" numFmtId="0" fontId="${n === 2 ? 1 : 0}" fillId="${n}" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export function workbook(sheets: { title: string; rows: Row[]; diff?: boolean }[]) {
  const types =
    xml +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}worksheet+xml"/>`).join("")}</Types>`;
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(types),
    "_rels/.rels": strToU8(
      xml +
        `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      xml +
        `<workbook xmlns="${main}" xmlns:r="${rel}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${escape(s.title)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      xml +
        `<Relationships xmlns="${pkg}">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rIdStyles" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(styles),
  };
  for (const [i, s] of sheets.entries())
    files["xl/worksheets/sheet" + (i + 1) + ".xml"] = strToU8(sheet(s.rows, s.diff));
  return zipSync(files, { level: 4 });
}
export function exportReport(
  result: Result,
  opts: Options,
  shown: Entry[],
  titles: [string, string],
  filters = "All rows",
) {
  const lines = shown.reduce((total, row) => total + Math.max(1, row.cells.length), 0);
  if (lines > 115000)
    throw Error("Filter to 115,000 cell changes or fewer for Excel, or export JSON.");
  const info: Row[] = [
    ["Comparison", "Details"],
    ["Original", titles[0]],
    ["Updated", titles[1]],
    ["Matching columns", result.keyTitle],
    ["Total by", opts.sum || "Off"],
    ["Ignored fields", opts.ignore.join(", ") || "None"],
    ["Ignore case", opts.fold ? "Yes" : "No"],
    ["Ignore outer spaces", opts.trim ? "Yes" : "No"],
    ["Match number formats", opts.numeric ? "Yes" : "No"],
    ["Filter", filters],
    ["All rows", summary(result, opts).split("\n")[1]],
    ["Rows in this export", String(shown.length)],
    ["Details in this export", String(lines) + " lines"],
    ["New columns", result.added.join(", ") || "None"],
    ["Dropped columns", result.removed.join(", ") || "None"],
  ];
  return workbook([
    { title: "Comparison", rows: asMatrix(shown, result.keyTitle), diff: true },
    { title: "Summary", rows: info },
  ]);
}
