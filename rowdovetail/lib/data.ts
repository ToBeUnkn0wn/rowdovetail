import Papa from "papaparse";
export type Row = string[];
export type Sheet = { title: string; headers: string[]; rows: Row[] };
export type Book = { name: string; sheets: Sheet[]; skipped?: string[] };
export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_CELLS = 750000,
  MAX_ROWS = 75000;
function tidy(x: unknown): string {
  if (x === null || x === undefined) return "";
  if (x instanceof Date) return x.toISOString().replace(/T00:00:00.000Z$/, "");
  if (typeof x === "object") return stable(x);
  return String(x);
}
function stable(x: unknown): string {
  if (Array.isArray(x)) return "[" + x.map(stable).join(",") + "]";
  if (x && typeof x === "object")
    return (
      "{" +
      Object.entries(x)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + stable(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(x);
}
function assertSize(count: number, width: number) {
  if (width > 300 || count > MAX_ROWS || count * width > MAX_CELLS)
    throw Error("Use up to 75,000 rows, 300 columns and 750,000 cells per sheet.");
}
export function makeSheet(matrix: unknown[][], title = "Sheet 1"): Sheet {
  if (!matrix.length) throw Error("The file is empty. Include column names in the first row.");
  const head = matrix[0].map((x) => tidy(x).trim());
  while (head.length && head.at(-1) === "" && matrix.every((row) => !tidy(row[head.length - 1])))
    head.pop();
  if (!head.length) throw Error("Include column names in the first row.");
  if (head.some((n) => n === ""))
    throw Error("A column has no heading. Name each column and try again.");
  if (new Set(head).size !== head.length)
    throw Error(
      "Column names must be unique. Check “" + head.find((h, i) => head.indexOf(h) !== i) + "”.",
    );
  if (head.some((n) => n.length > 300)) throw Error("Column names must be under 301 characters.");
  assertSize(matrix.length - 1, head.length);
  const rows: Row[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const raw = matrix[i].map(tidy);
    if (raw.every((s) => s.trim() === "")) continue;
    if (raw.length > head.length && raw.slice(head.length).some((x) => x !== ""))
      throw Error(
        "Row " + (i + 1) + " has more values than the header. Check your delimiter and quoting.",
      );
    rows.push(head.map((_, i) => raw[i] ?? ""));
  }
  return { title, headers: head, rows };
}
function parseJSON(raw: string, lines: boolean): Sheet {
  let list: unknown;
  function parse(s: string) {
    return JSON.parse(s, ((k: string, v: unknown, ctx?: { source?: string }) => {
      if (typeof v === "number" && Number.isInteger(v) && !Number.isSafeInteger(v)) {
        if (ctx?.source) return ctx.source;
        throw Error("A long numeric ID must be a quoted string in this browser.");
      }
      return v;
    }) as any);
  }
  try {
    list = lines
      ? raw
          .split(/\r?\n/)
          .filter((x) => x.trim())
          .map((x) => parse(x))
      : parse(raw);
  } catch (e) {
    if (e instanceof SyntaxError)
      throw Error("Invalid JSON. Use an array of objects or one object per line in a .jsonl file.");
    throw e;
  }
  if (
    !Array.isArray(list) ||
    !list.length ||
    list.some((x) => typeof x !== "object" || !x || Array.isArray(x))
  )
    throw Error("Use a JSON array of objects with named fields.");
  const keys = [...new Set(list.flatMap((x) => Object.keys(x)))];
  assertSize(list.length, keys.length);
  return makeSheet(
    [keys, ...list.map((row) => keys.map((k) => (Object.hasOwn(row, k) ? row[k] : "")))],
    "Records",
  );
}
export function parseText(raw: string, name = "Pasted data", delimiter = ""): Book {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.trim()) throw Error("No rows found. Include the column headings.");
  if (text.length > MAX_BYTES) throw Error("Choose a file of 15 MB or less.");
  const lines = /\.(jsonl|ndjson)$/i.test(name);
  if (!delimiter && (lines || /\.json$/i.test(name) || text.trimStart().startsWith("[")))
    return { name, sheets: [parseJSON(text, lines)] };
  const sep = text.match(/^sep=(.)\r?\n/i);
  const csv = sep ? text.slice(sep[0].length) : text;
  const options = {
    delimiter: delimiter || sep?.[1] || (/\.(tsv|tab)$/i.test(name) ? "\t" : ""),
    delimitersToGuess: [",", "\t", ";", "|"],
    skipEmptyLines: true,
    header: false,
    dynamicTyping: false,
  };
  const parsed = Papa.parse<string[]>(csv, options);
  const issue = parsed.errors.find((e) => e.code !== "UndetectableDelimiter");
  if (issue)
    throw Error("Check the quoting near row " + ((issue.row ?? 0) + 1) + ". " + issue.message);
  return { name, sheets: [makeSheet(parsed.data, "Table")] };
}
export function decodeFile(buffer: ArrayBuffer) {
  if (buffer.byteLength > MAX_BYTES) throw Error("Choose a file of 15 MB or less.");
  const raw = new Uint8Array(buffer);
  const encoding =
    raw[0] === 0xff && raw[1] === 0xfe
      ? "utf-16le"
      : raw[0] === 0xfe && raw[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}
