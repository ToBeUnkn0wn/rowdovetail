#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { parseBook } from "./lib/book.ts";
import { initial, compare, suggest, asMatrix, selectRows, toCSV, summary } from "./lib/diff.ts";
import { exportReport } from "./lib/xlsx.ts";

const usage = `RowDovetail — compare local data files

node rowdovetail/cli.mjs BEFORE AFTER --key SKU [options]

--key FIELD          Repeat to match by several columns
--sum FIELD          Compare totals by key, including duplicates
--ignore FIELD       Repeat to skip columns
--sheet-a NAME       Workbook sheet to use for the original
--sheet-b NAME       Workbook sheet to use for the update
--where FIELD        Return only rows affected in this field
--trim               Ignore outer spaces
--fold               Ignore letter case
--numeric            Treat different decimal representations as equal
--out PATH           Write a new .csv, .xlsx or .json file
--check              Return 2 when matching differences are found

All calculation stays local. Without --key the best matching ID is suggested.
Set --key explicitly for repeated comparisons. Existing files are never overwritten.`;
async function run() {
  const { values: v, positionals: files } = parseArgs({
    allowPositionals: true,
    options: {
      key: { type: "string", multiple: true },
      ignore: { type: "string", multiple: true },
      sum: { type: "string" },
      where: { type: "string" },
      out: { type: "string" },
      "sheet-a": { type: "string" },
      "sheet-b": { type: "string" },
      check: { type: "boolean" },
      fold: { type: "boolean" },
      trim: { type: "boolean" },
      numeric: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (v.help || files.length !== 2) {
    console.log(usage);
    if (!v.help) process.exitCode = 1;
    return;
  }
  const [a, b] = await Promise.all(
    files.map(async (path, i) => {
      const content = await readFile(path);
      const book = await parseBook(basename(path), new Uint8Array(content).buffer);
      const selected = v[i === 0 ? "sheet-a" : "sheet-b"];
      const sheet = selected ? book.sheets.find((s) => s.title === selected) : book.sheets[0];
      if (!sheet)
        throw Error("Sheet unavailable. Choices: " + book.sheets.map((s) => s.title).join(", "));
      return sheet;
    }),
  );
  const opts = {
    ...initial,
    keys: v.key || [suggest(a, b)],
    sum: v.sum || "",
    ignore: v.ignore || [],
    trim: !!v.trim,
    fold: !!v.fold,
    numeric: !!v.numeric,
  };
  const result = compare(a, b, opts);
  if (
    [...opts.ignore, ...(v.where ? [v.where] : [])].some(
      (h) => !a.headers.includes(h) && !b.headers.includes(h),
    )
  )
    throw Error("Unknown column name. Check the headers.");
  if (v.where && !result.fields.includes(v.where))
    throw Error("This field isn't included in the comparison.");
  const rows = selectRows(result.entries, "Differences", "", v.where || "");
  console.log(summary(result, opts));
  if (v.where) console.log(rows.length + " rows affecting " + v.where);
  if (v.out) {
    const names = files.map((x) => basename(x));
    const filter = v.where ? "Field " + v.where : "Differences";
    let data;
    if (/\.xlsx$/i.test(v.out)) data = exportReport(result, opts, rows, names, filter);
    else if (/\.csv$/i.test(v.out)) data = toCSV(asMatrix(rows, result.keyTitle));
    else if (/\.json$/i.test(v.out))
      data = JSON.stringify({ files: names, filter, opts, counts: result.counts, rows }, null, 2);
    else throw Error("Use a .csv, .xlsx or .json output path.");
    await writeFile(v.out, data, { flag: "wx" });
  }
  if (v.check && rows.length) process.exitCode = 2;
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
