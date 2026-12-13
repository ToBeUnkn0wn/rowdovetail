# RowDovetail

[Compare files](https://rowdovetail.pages.dev/) · [Open an example](https://rowdovetail.pages.dev/#example) · [Command line](#command-line)

Compare two Excel, CSV, TSV or JSON exports by ID, even if someone sorted the rows. Review changed fields, find missing items and export an Excel workbook with highlighted differences, a filter and a summary sheet. The browser reads both files on your device.

![A comparison by part number with per-cell changes and a quantity difference of six](rowdovetail/public/results.jpg)

## Two practical workflows

**Weekly inventory.** Drop the old and new exports together. Confirm the suggested identifier. Choose *More keys or totals* and add Location to distinguish two stores carrying the same SKU. If you want the combined inventory instead, match by SKU alone and select *Total Quantity*. Choose the Quantity field in the results and sort by largest change.

**Updated membership lists.** Paste two tables with headers. Choose an ID column and look at Added and Removed. In Options, turn off fields such as the export timestamp. Save your rules for the next report.

Saved rules include column names and settings in browser storage. The newest matching rule set is applied automatically, even if someone changes the column order. Browser refresh clears the actual comparison. There is no file upload, server database, account or analytics script.

## Command line

Use Node 24 or newer. After `npm ci`, try the included files.

```sh
node rowdovetail/cli.mjs rowdovetail/samples/stock-monday.csv rowdovetail/samples/stock-friday.csv --key "Part #" --out comparison.xlsx
node rowdovetail/cli.mjs before.xlsx after.xlsx --key SKU --key Location --where Quantity --out changes.csv
node rowdovetail/cli.mjs before.csv after.csv --key SKU --sum Quantity --check
node rowdovetail/cli.mjs --help
```

Output files must be new. `--check` returns 2 if matching differences exist, 0 if none exist and 1 on error. Specify a key for repeatable checks. The CLI supports sheets by name, multiple keys, ignored columns, totals and text normalization.

## Interpreting the result

- Each file needs a header row with unique names. Use the same spelling in both files. The tool suggests a shared key. Verify it and select the correct sheet before relying on the comparison.
- Blank and duplicate keys stop the comparison. A total by ID collapses duplicate rows and compares only a numeric measure. Row position is an explicit fallback for data without a key.
- IDs are compared as text. Use text cells for leading zeros. Excel inputs use stored values, including cached formula results, and ISO-formatted dates. The reader cannot recalculate formulas or reproduce number formats.
- Plain decimals are subtracted using integer arithmetic. Input like `$1,200.00` remains text. JSON null, missing values and empty strings within a column are treated as blank. JSON supports arrays of objects and .jsonl files.
- Field filters select matching rows. Reports contain every difference in those rows, across all pages. CSV output prefixes formula-like text with an apostrophe. JSON is useful for preserving exact strings. Excel output stores source values as plain text and small numeric differences as numbers.
- Limits per input are 15 MB, 75,000 rows, 300 columns and 750,000 cells per sheet. Excel report output supports 115,000 lines. Filter or split larger comparisons.

## Development

```sh
npm ci
npm test
npm run typecheck
npm run dev
```

Run `npm run build` and serve `deploy/rowdovetail/public` from the site root. The parser runs in a separate browser worker. The CLI and UI use the same matching engine. Update `base` in `scripts/build.mjs` when using a different canonical URL.

Tests include 50,000 reordered rows, duplicate keys, exact decimal differences, tagged Excel text, multi-sheet reports and importing files in the UI. MIT. See [third-party notices](THIRD_PARTY_NOTICES.txt) and the font licenses under `rowdovetail/public/fonts`.