import { test } from "node:test";
import assert from "node:assert/strict";
import { parseText, makeSheet, decodeFile } from "../lib/data.ts";
import { parseBook } from "../lib/book.ts";
import {
  compare,
  initial,
  applyPreset,
  validateProfiles,
  delta,
  quoteCSV,
  asMatrix,
  selectRows,
  suggest,
} from "../lib/diff.ts";
import { sample1, sample2 } from "../lib/examples.ts";
import { exportReport, workbook } from "../lib/xlsx.ts";
const sheet = (s) => parseText(s).sheets[0],
  opts = { ...initial, keys: ["ID"] };
test("Values retain leading zeros, quotes, embedded commas and line breaks", () => {
  const a = sheet('\ufeffID,note\n001,"one, two"\n002,"a\nb"');
  assert.deepEqual(a.rows, [
    ["001", "one, two"],
    ["002", "a\nb"],
  ]);
  assert.deepEqual(sheet("ID\tQty\n001\t4").rows, [["001", "4"]]);
  assert.deepEqual(sheet("sep=;\nID;Qty\n001;42").rows, [["001", "42"]]);
  assert.equal(decodeFile(new Uint8Array([255, 254, 65, 0]).buffer), "A");
});
test("Pasted JSON, JSON Lines and unusual keys", () => {
  const j = sheet(
    '[{"__proto__":"A","id":"0001","metadata":{"b":1,"a":2}},{"id":"0002","extra":true}]',
  );
  assert.deepEqual(j.headers, ["__proto__", "id", "metadata", "extra"]);
  assert.deepEqual(j.rows[0], ["A", "0001", '{"a":2,"b":1}', ""]);
  assert.equal(parseText('{"ID":"1"}\n{"ID":"2"}', "records.jsonl").sheets[0].rows.length, 2);
  assert.equal(sheet('[{"ID":12345678901234567899}]').rows[0][0], "12345678901234567899");
});
test("Detects ambiguous headers, malformed CSV and empty data", () => {
  for (const x of [
    "ID,ID\n1,2",
    "1,,2\nx,y,z",
    "ID,Name\n1,A,B",
    'ID,Title\n001,"broken',
    "[]",
    "",
  ])
    assert.throws(() => sheet(x));
});
test("Reordering columns and rows does not count as an edit", () => {
  const a = sheet("ID,Q\n002,4\n001,3"),
    b = sheet("Q,ID\n3,001\n4,002");
  assert.equal(compare(a, b, opts).counts.Same, 2);
  assert.equal(compare(a, b, { ...opts, position: true }).counts.Changed, 2);
});
test("Raw string comparison and optional controls stay distinct", () => {
  const a = sheet("ID,Q,Name\n ABC ,1.20,One"),
    b = sheet("ID,Q,Name\nabc,1.2,one");
  assert.equal(compare(a, b, opts).counts.Added, 1);
  assert.equal(compare(a, b, { ...opts, fold: true, trim: true }).entries[0].cells[0].delta, "0");
  assert.equal(compare(a, b, { ...opts, fold: true, trim: true, numeric: true }).counts.Same, 1);
  assert.equal(compare(a, b, { ...opts, fold: true, trim: true, ignore: ["Q"] }).counts.Same, 1);
});
test("Composite keys and exact arithmetic for duplicated SKUs", () => {
  const a = sheet("ID,Location,Q\nA,R,1.10\nA,S,0.6"),
    b = sheet("ID,Location,Q\nA,S,1.2\nA,R,0.4");
  assert.throws(() => compare(a, b, opts), /share/);
  assert.throws(() => compare(sheet("ID,Q\n,3"), b, opts), /blank/);
  assert.equal(compare(a, b, { ...opts, keys: ["ID", "Location"] }).counts.Changed, 2);
  const tot = compare(a, b, { ...opts, sum: "Q" });
  assert.equal(tot.entries[0].cells[0].delta, "-0.1");
  assert.equal(tot.sumCount, 2);
  assert.throws(() => compare(a, b, { ...opts, sum: "Location" }), /non-numeric/);
  assert.equal(delta("12.03", "13.13"), "+1.1");
  assert.equal(delta("1.0", "1.00"), "0");
});
test("Missing and added columns stay distinct, even for empty cells", () => {
  const a = sheet("ID,Cost\nA,"),
    b = sheet("ID,Price\nA,");
  const r = compare(a, b, opts);
  assert.deepEqual(r.added, ["Price"]);
  assert.deepEqual(r.removed, ["Cost"]);
  assert.equal(r.entries[0].cells.length, 2);
});
test("Inventory example identifies all differences and filters by field", () => {
  const a = sample1.sheets[0],
    b = sample2.sheets[0],
    o = applyPreset(initial, a, b);
  assert.deepEqual(o.keys, ["Part #"]);
  const r = compare(a, b, o);
  assert.deepEqual(r.counts, { Changed: 3, Added: 1, Removed: 1, Same: 4 });
  assert.equal(selectRows(r.entries, "Changed", "", "Quantity").length, 2);
  assert.equal(selectRows(r.entries, "Differences", "desk", "").length, 1);
  assert.equal(asMatrix(r.entries, r.keyTitle)[1][6], "-6");
  assert.equal(validateProfiles([{}]), false);
});
test("Excel reports round-trip as two sheets, with text IDs and filters", async () => {
  const a = sheet("ID,Q\n001,3\n002,4"),
    b = sheet("ID,Q\n002,4\n001,8");
  const r = compare(a, b, opts);
  const bytes = exportReport(r, opts, r.entries, ["Older", "Newer"], "Everything");
  const book = await parseBook("audit.xlsx", bytes.buffer);
  assert.equal(book.sheets.length, 2);
  assert.equal(book.sheets[0].rows[0][2], "001");
  assert.equal(book.sheets[0].rows[0][6], "5");
  assert.equal(book.sheets[1].rows.find((row) => row[0] === "Filter")[1], "Everything");
  const weird = workbook([
    {
      title: "A & B",
      rows: [
        ["ID", "Note"],
        ["=123", "A < B"],
      ],
    },
  ]);
  const out = await parseBook("test.xlsx", weird.buffer);
  assert.equal(out.sheets[0].rows[0][0], "=123");
  assert.equal(out.sheets[0].rows[0][1], "A < B");
});
test("Plain CSV distinguishes formula-like text from signed numeric changes", () => {
  assert.equal(quoteCSV("=3+4"), '"\'=3+4"');
  assert.equal(quoteCSV("-17"), '"-17"');
  assert.equal(quoteCSV(" a,b"), '" a,b"');
});
test("Large weekly inventory with thousands of moved rows", () => {
  const headers = ["Part #", "Description", "Barcode", "Manufacturer", "Location", "Quantity"];
  const data = Array.from({ length: 50000 }, (_, i) => [
    "P" + i,
    "Paper",
    "B" + i,
    "Mill",
    String(i % 3),
    String(i % 200),
  ]);
  const changed = data.toReversed().map((row) => row.slice());
  changed[3][5] = "500";
  changed.pop();
  changed.push(["New", "Desk tray", "X", "Mill", "3", "4"]);
  const a = makeSheet([headers, ...data]),
    b = makeSheet([headers, ...changed]);
  assert.deepEqual(compare(a, b, { ...initial, keys: [suggest(a, b)] }).counts, {
    Changed: 1,
    Added: 1,
    Removed: 1,
    Same: 49998,
  });
});
