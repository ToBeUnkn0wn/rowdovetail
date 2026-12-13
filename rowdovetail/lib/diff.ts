import type { Sheet, Row } from "./data.ts";
export type Options = {
  keys: string[];
  ignore: string[];
  trim: boolean;
  fold: boolean;
  numeric: boolean;
  position: boolean;
  sum: string;
};
export const initial: Options = {
  keys: [],
  ignore: [],
  trim: false,
  fold: false,
  numeric: false,
  position: false,
  sum: "",
};
export type Kind = "Changed" | "Added" | "Removed" | "Same";
export type Cell = { column: string; before: string | null; after: string | null; delta: string };
export type Entry = { kind: Kind; label: string; left: number; right: number; cells: Cell[] };
export type Result = {
  entries: Entry[];
  counts: Record<Kind, number>;
  keyTitle: string;
  fields: string[];
  added: string[];
  removed: string[];
  sumCount: number;
};
export type Preset = { name: string; options: Options; schema: string };
export const common = (a: Sheet, b: Sheet) => a.headers.filter((h) => b.headers.includes(h));
export function schema(a: Sheet, b: Sheet) {
  return JSON.stringify([[...a.headers].sort(), [...b.headers].sort()]);
}
export function validateProfiles(x: unknown): x is Preset[] {
  return (
    Array.isArray(x) &&
    x.length <= 40 &&
    x.every(
      (p) =>
        typeof p?.name === "string" &&
        typeof p.schema === "string" &&
        [p.options?.keys, p.options?.ignore].every(
          (l) => Array.isArray(l) && l.every((s) => typeof s === "string"),
        ) &&
        typeof p.options.sum === "string" &&
        ["trim", "fold", "numeric", "position"].every((k) => typeof p.options[k] === "boolean"),
    )
  );
}
function normal(raw: string, options: Options) {
  let s = options.trim ? raw.trim() : raw;
  if (options.fold) s = s.toLowerCase();
  return s;
}
function priority(h: string) {
  const k = h.trim().toLowerCase().replace(/[ _-]/g, "");
  if (
    /^(id|sku|userid|part#|partnumber|partno|productid|orderid|itemid|customerid|reference|email|barcode|uid|uuid|item#|code|key)$/.test(
      k,
    )
  )
    return 10;
  if (/(id|number|code|#)$/.test(k)) return 6;
  if (/^(name|product|item|title|part|serial|ref)$/.test(k)) return 3;
  if (
    /(date|cost|amount|price|qty|quantity|total|updated|stock|balance|lastmodified|timestamp)/.test(
      k,
    )
  )
    return -2;
  return 0;
}
export function suggest(a: Sheet, b: Sheet) {
  const fields = common(a, b).sort((x, y) => priority(y) - priority(x));
  const matches = fields.filter((f) => priority(f) >= 3);
  const candidates = matches.length ? matches : fields.slice(0, 12);
  let best = "",
    score = -Infinity;
  for (const field of candidates) {
    const index = a.headers.indexOf(field),
      indexB = b.headers.indexOf(field);
    const old = new Set(a.rows.map((row) => row[index])),
      fresh = new Set(b.rows.map((row) => row[indexB]));
    let overlap = 0;
    for (const k of fresh) if (old.has(k) && k) overlap++;
    const shared = overlap / Math.max(1, Math.min(old.size, fresh.size));
    const unique =
      old.size === a.rows.length && fresh.size === b.rows.length && !old.has("") && !fresh.has("");
    const value = priority(field) + shared * 8 + (unique ? 2 : 0);
    if (value > score) {
      best = field;
      score = value;
    }
  }
  return best;
}
export function applyPreset(p: Options, a: Sheet, b: Sheet): Options {
  const both = common(a, b),
    keys = p.keys.filter((k) => both.includes(k)),
    fields = new Set([...a.headers, ...b.headers]);
  const match = keys.length ? keys : [suggest(a, b)].filter(Boolean);
  return {
    ...p,
    keys: match,
    ignore: p.ignore.filter((k) => fields.has(k) && !match.includes(k)),
    sum: both.includes(p.sum) && !match.includes(p.sum) ? p.sum : "",
  };
}
type Decimal = { n: bigint; precision: number };
function decimal(s: string): Decimal | null {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) || s.length > 64) return null;
  return { n: BigInt(s.replace(".", "")), precision: s.includes(".") ? s.split(".")[1].length : 0 };
}
function add(a: Decimal, b: Decimal): Decimal {
  const p = Math.max(a.precision, b.precision);
  return {
    precision: p,
    n: a.n * 10n ** BigInt(p - a.precision) + b.n * 10n ** BigInt(p - b.precision),
  };
}
function asString(a: Decimal, sign = false) {
  const text = (a.n < 0n ? -a.n : a.n).toString().padStart(a.precision + 1, "0");
  const result = a.precision
    ? (text.slice(0, -a.precision) + "." + text.slice(-a.precision))
        .replace(/0+$/, "")
        .replace(/\.$/, "")
    : text;
  return (a.n < 0n ? "-" : sign && a.n > 0n ? "+" : "") + result;
}
export function delta(left: string, right: string) {
  const a = decimal(left),
    b = decimal(right);
  if (!a || !b) return "";
  return asString(add({ ...a, n: -a.n }, b), true);
}
export function groupSheet(sheet: Sheet, opts: Options, side: string): Sheet {
  const fields = opts.keys.map((h) => sheet.headers.indexOf(h)),
    measure = sheet.headers.indexOf(opts.sum);
  if (!fields.length || measure < 0 || fields.includes(measure))
    throw Error("Choose a quantity column separate from the matching columns.");
  const records = new Map<string, { keys: string[]; amount: Decimal }>();
  sheet.rows.forEach((row, i) => {
    const values = fields.map((n) => row[n]),
      k = JSON.stringify(values.map((s) => normal(s, opts)));
    const amount = decimal(row[measure]?.trim() ?? "");
    if (!amount)
      throw Error(
        side +
          " data row " +
          (i + 1) +
          " has a non-numeric or missing value in “" +
          opts.sum +
          "”. Use plain numbers to total a column.",
      );
    const item = records.get(k);
    if (item) item.amount = add(item.amount, amount);
    else records.set(k, { keys: values, amount });
  });
  return {
    title: sheet.title,
    headers: [...opts.keys, opts.sum],
    rows: [...records.values()].map((x) => [...x.keys, asString(x.amount)]),
  };
}
function indexFor(sheet: Sheet, opts: Options, side: string) {
  const keys = opts.keys.map((h) => sheet.headers.indexOf(h));
  const map = new Map<string, number>();
  sheet.rows.forEach((row, i) => {
    if (opts.position) {
      map.set(String(i + 1), i);
      return;
    }
    const values = keys.map((k) => normal(row[k], opts));
    if (values.some((v) => !v.trim()))
      throw Error(
        side +
          " data row " +
          (i + 1) +
          " has a blank ID. Choose another matching column or fill the missing value.",
      );
    const code = JSON.stringify(values);
    if (map.has(code))
      throw Error(
        side +
          " data rows " +
          (map.get(code)! + 1) +
          " and " +
          (i + 1) +
          " share “" +
          values.join(" / ").slice(0, 80) +
          "”. Add another matching column or total quantities by ID.",
      );
    map.set(code, i);
  });
  return map;
}
export function compare(before: Sheet, after: Sheet, input: Options): Result {
  const opts = input.position ? { ...input, keys: [], sum: "" } : input;
  if (
    !opts.position &&
    (!opts.keys.length ||
      !opts.keys.every((h) => before.headers.includes(h) && after.headers.includes(h)))
  )
    throw Error("Choose a shared matching column, or compare by row position.");
  const a = opts.sum ? groupSheet(before, opts, "Original") : before,
    b = opts.sum ? groupSheet(after, opts, "Updated") : after;
  const left = indexFor(a, opts, "Original"),
    right = indexFor(b, opts, "Updated");
  const fields = [...new Set([...a.headers, ...b.headers])].filter(
    (f) => !opts.keys.includes(f) && (!opts.ignore.includes(f) || f === opts.sum),
  );
  const specs = fields.map((column) => ({
    column,
    i: a.headers.indexOf(column),
    j: b.headers.indexOf(column),
  }));
  const entries: Entry[] = [],
    counts = { Changed: 0, Added: 0, Removed: 0, Same: 0 };
  const sumCount = opts.sum
    ? before.rows.length + after.rows.length - a.rows.length - b.rows.length
    : 0;
  for (const code of new Set([...left.keys(), ...right.keys()])) {
    const li = left.get(code) ?? -1,
      ri = right.get(code) ?? -1;
    const old = a.rows[li],
      next = b.rows[ri];
    const cells: Cell[] = [];
    for (const { column, i, j } of specs) {
      const l = old?.[i] ?? null,
        r = next?.[j] ?? null;
      if (l === null && r === null) continue;
      if (l !== null && r !== null) {
        const ln = normal(l, opts),
          rn = normal(r, opts);
        if (ln === rn) continue;
        if (opts.numeric && delta(ln, rn) === "0") continue;
      }
      cells.push({
        column,
        before: l,
        after: r,
        delta: l !== null && r !== null ? delta(l.trim(), r.trim()) : "",
      });
    }
    const kind: Kind = !old ? "Added" : !next ? "Removed" : cells.length ? "Changed" : "Same";
    const label = opts.position
      ? "Row " + code
      : opts.keys
          .map((h) => (old ? old[a.headers.indexOf(h)] : next[b.headers.indexOf(h)]))
          .join(" / ");
    entries.push({ kind, label, left: li, right: ri, cells });
    counts[kind]++;
  }
  return {
    entries,
    counts,
    fields,
    keyTitle: opts.position ? "Row" : opts.keys.join(" / "),
    added: specs.filter((x) => x.i === -1).map((x) => x.column),
    removed: specs.filter((x) => x.j === -1).map((x) => x.column),
    sumCount,
  };
}
export function selectRows(
  entries: Entry[],
  kind: Kind | "Differences" | "All",
  term: string,
  field: string,
) {
  const q = term.toLowerCase().trim();
  return entries
    .filter((x) => (kind === "Differences" ? x.kind !== "Same" : kind === "All" || x.kind === kind))
    .filter((x) => !field || x.cells.some((c) => c.column === field))
    .filter(
      (x) =>
        !q ||
        x.label.toLowerCase().includes(q) ||
        x.cells.some((c) =>
          [c.column, c.before, c.after].some((s) => s?.toLowerCase().includes(q)),
        ),
    );
}
export function asMatrix(rows: Entry[], keyTitle: string) {
  const matrix = [["Status", "Matched by", "ID", "Column", "Before", "After", "Difference"]];
  for (const row of rows) {
    const base = [row.kind, keyTitle, row.label];
    if (!row.cells.length) matrix.push([...base, "", "", "", ""]);
    for (const cell of row.cells)
      matrix.push([...base, cell.column, cell.before ?? "", cell.after ?? "", cell.delta]);
  }
  return matrix;
}
export function quoteCSV(value: string) {
  const guard = /^\s*[=+@-]/.test(value) && !decimal(value) ? "'" : "";
  return '"' + guard + value.replace(/"/g, '""') + '"';
}
export function toCSV(data: Row[]) {
  return "\ufeff" + data.map((row) => row.map(quoteCSV).join(",")).join("\r\n");
}
export function summary(result: Result, opts: Options) {
  const { Changed, Added, Removed, Same } = result.counts;
  const measure = opts.sum ? " · totals for " + opts.sum : "";
  return (
    "Compared by " +
    result.keyTitle +
    measure +
    "\n" +
    Changed +
    " changed · " +
    Added +
    " added · " +
    Removed +
    " removed · " +
    Same +
    " unchanged\n" +
    result.entries.filter((x) => x.kind === "Changed").reduce((n, x) => n + x.cells.length, 0) +
    " changed cells"
  );
}
