import { useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Minus,
  Pencil,
  Plus,
  Search,
  ArrowRight,
  FileJson,
  Table,
  ArrowUpRight,
  Copy,
  SlidersHorizontal,
  ArrowDownUp,
} from "lucide-react";
import {
  Modal,
  ErrorText,
  CopyText,
  saveFile,
  saveJSON,
  dayString,
  errMessage,
} from "../../shared/kit";
import {
  asMatrix,
  selectRows,
  summary,
  toCSV,
  type Kind,
  type Result,
  type Options,
  type Entry,
} from "../lib/diff";
import { exportReport } from "../lib/xlsx";
const kinds: Kind[] = ["Changed", "Added", "Removed", "Same"];
const glyph = { Changed: Pencil, Added: Plus, Removed: Minus, Same: Check };
const format = (n: number) => n.toLocaleString("en-US");
const chunk = 40;
function value(v: string | null) {
  return v === null ? (
    <span className="missing">—</span>
  ) : v === "" ? (
    <span className="missing">Empty</span>
  ) : v.trim() === "" ? (
    <span className="missing">{v.length} spaces</span>
  ) : (
    v
  );
}
export function ChangedRow({ entry, inspect }: { entry: Entry; inspect: (e: Entry) => void }) {
  const Icon = glyph[entry.kind],
    full = entry.cells.length > 2;
  const picked = entry.cells.slice(0, 2);
  return (
    <button
      className={"diff-row " + entry.kind + (picked.length < 2 ? " single" : "")}
      aria-label={
        entry.label +
        " · " +
        entry.kind +
        " · " +
        picked
          .map((c) => c.column + " " + (c.before ?? "missing") + " to " + (c.after ?? "missing"))
          .join(", ")
          .slice(0, 240)
      }
      onClick={() => inspect(entry)}
    >
      <span className="key-label">{entry.label}</span>
      <span className="tag">
        <Icon size={14} />
        {entry.kind === "Same" ? "Unchanged" : entry.kind}
      </span>
      <span className="cells">
        {!entry.cells.length && (
          <span className="muted">{entry.kind === "Same" ? "No differences" : "ID only"}</span>
        )}
        {picked.map((c) => (
          <span className="change-line" key={c.column}>
            <span className="col">{c.column}</span>
            <span className="old">{value(c.before)}</span>
            <ArrowRight size={15} />
            <span className="new">{value(c.after)}</span>
            <span className="delta">{c.delta}</span>
          </span>
        ))}
        {full && <span className="all-cols">+ {entry.cells.length - 2} more</span>}
      </span>
      <ChevronRight size={17} className="drill" />
    </button>
  );
}
export function Report({
  result,
  opts,
  titles,
}: {
  result: Result;
  opts: Options;
  titles: [string, string];
}) {
  const [status, filter] = useState<Kind | "Differences" | "All">("Differences"),
    [field, only] = useState(""),
    [query, search] = useState(""),
    [page, turn] = useState(0);
  const [item, inspect] = useState<Entry | null>(null),
    [download, dialog] = useState(false),
    [error, fail] = useState(""),
    [working, pending] = useState(false),
    [order, sort] = useState("input");
  const rows = useMemo(() => {
    const list = selectRows(result.entries, status, query, field);
    if (order === "alpha")
      list.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
    if (order === "delta") {
      const peak = (x: Entry) =>
        x.cells.reduce(
          (v, c) => Math.max(v, field && field !== c.column ? 0 : Math.abs(Number(c.delta) || 0)),
          0,
        );
      list.sort((a, b) => peak(b) - peak(a));
    }
    return list;
  }, [result, status, query, field, order]);
  const total = rows.length,
    pages = Math.ceil(total / chunk),
    current = Math.max(0, Math.min(page, pages - 1)),
    count = result.counts;
  const filterDescription = [status, field && "Field " + field, query && "Search " + query]
    .filter(Boolean)
    .join(" · ");
  const data = rows.slice(current * chunk, (current + 1) * chunk);
  const labels = [...kinds];
  async function submit(mode: "csv" | "json" | "xlsx") {
    if (working) return;
    fail("");
    pending(true);
    try {
      await new Promise((done) => requestAnimationFrame(done));
      const name = "comparison-" + dayString() + "." + mode;
      if (mode === "xlsx") {
        const zip = exportReport(result, opts, rows, titles, filterDescription);
        saveFile(
          name,
          new Blob([new Uint8Array(zip)], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        );
      }
      if (mode === "csv")
        saveFile(name, toCSV(asMatrix(rows, result.keyTitle)), "text/csv;charset=utf-8");
      if (mode === "json")
        saveJSON(name, {
          source: titles,
          match: result.keyTitle,
          options: opts,
          filters: filterDescription,
          overall: result.counts,
          rows: rows.map(({ label, kind, cells }) => ({ id: label, kind, cells })),
        });
      dialog(false);
    } catch (e) {
      fail(errMessage(e));
    } finally {
      pending(false);
    }
  }
  function setFilter(kind: typeof status) {
    filter(kind);
    turn(0);
  }
  return (
    <section className="report">
      <div className="report-title between">
        <div>
          <h2>
            {format(count.Changed + count.Added + count.Removed)}{" "}
            {count.Changed + count.Added + count.Removed === 1 ? "row differs" : "rows differ"}
          </h2>
          <p className="meta">
            Matched by {result.keyTitle}
            {opts.sum
              ? " · Counting totals for " + opts.sum + " · " + result.sumCount + " rows combined"
              : ""}
          </p>
        </div>
        <div className="buttons">
          <CopyText text={summary(result, opts)} label="Copy summary" className="subtle" />
          <button
            className="action"
            disabled={!rows.length}
            onClick={() => {
              fail("");
              dialog(true);
            }}
          >
            <Download size={17} />
            Export results
          </button>
        </div>
      </div>
      {result.added.length > 0 && (
        <p className="schema-msg">Added columns · {result.added.join(", ")}</p>
      )}
      {result.removed.length > 0 && (
        <p className="schema-msg">Removed columns · {result.removed.join(", ")}</p>
      )}
      <div className="counts">
        {labels.map((k) => {
          const Icon = glyph[k];
          return (
            <button
              className={"stat " + k}
              aria-label={(k === "Same" ? "Unchanged" : k) + " " + format(count[k])}
              key={k}
              aria-pressed={status === k}
              onClick={() => setFilter(k === status ? "Differences" : k)}
            >
              <span className="flag">
                <Icon size={17} />
              </span>
              <span>{k === "Same" ? "Unchanged" : k}</span>
              <b>{format(count[k])}</b>
            </button>
          );
        })}
      </div>
      <div className="filters">
        <label className="find">
          <Search size={17} />
          <input
            type="search"
            value={query}
            aria-label="Search IDs and changed values"
            placeholder="Search IDs and values"
            onChange={(e) => {
              search(e.target.value);
              turn(0);
            }}
          />
        </label>
        <select
          aria-label="Rows"
          value={status}
          onChange={(e) => setFilter(e.target.value as typeof status)}
        >
          <option value="Differences">Differences</option>
          <option value="All">All rows</option>
          {kinds.map((s) => (
            <option key={s} value={s}>
              {s === "Same" ? "Unchanged" : s}
            </option>
          ))}
        </select>
        <select
          aria-label="Column"
          value={field}
          onChange={(e) => {
            only(e.target.value);
            turn(0);
          }}
        >
          <option value="">Any field</option>
          {result.fields.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
        <select
          aria-label="Sort order"
          value={order}
          onChange={(e) => {
            sort(e.target.value);
            turn(0);
          }}
        >
          <option value="input">File order</option>
          <option value="alpha">ID order</option>
          <option value="delta">Largest change</option>
        </select>
      </div>
      <div className="result-table">
        <div className="table-heading">
          <span>{result.keyTitle}</span>
          <span>Status</span>
          <span className="change-line">
            <span>Field</span>
            <span>Before</span>
            <span />
            <span>After</span>
            <span>Delta</span>
          </span>
          <span />
        </div>
        {data.map((row) => (
          <ChangedRow key={row.left + "-" + row.right} entry={row} inspect={inspect} />
        ))}
        {!total && (
          <div className="nothing">
            <b>
              {count.Changed + count.Added + count.Removed === 0
                ? "Everything matches"
                : "No rows match this filter"}
            </b>
            <button
              className="text-link"
              onClick={() => {
                setFilter("All");
                only("");
                search("");
              }}
            >
              See all rows
            </button>
          </div>
        )}
        {!!total && (
          <div className="pager between">
            <span>
              {format(current * chunk + 1)}–{format(current * chunk + data.length)} of{" "}
              {format(rows.length)} rows
            </span>
            {pages > 1 && (
              <div className="buttons">
                <button
                  className="icon-btn"
                  disabled={!current}
                  aria-label="Previous page"
                  onClick={() => turn(current - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                {current + 1} / {pages}
                <button
                  className="icon-btn"
                  disabled={current + 1 >= pages}
                  aria-label="Next page"
                  onClick={() => turn(current + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {item && (
        <Modal title={item.label} close={() => inspect(null)} wide>
          <p className="meta">
            {item.kind === "Same" ? "Unchanged" : item.kind} · {item.cells.length}{" "}
            {item.cells.length === 1 ? "field" : "fields"}
          </p>
          <div className="table-scroll detail">
            <table>
              <thead>
                <tr>
                  {["Field", "Before", "After", "Delta"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {item.cells.map((c) => (
                  <tr key={c.column}>
                    <td>{c.column}</td>
                    <td>{value(c.before)}</td>
                    <td>{value(c.after)}</td>
                    <td>{c.delta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="buttons end">
            <CopyText
              label="Copy changes"
              text={asMatrix([item], result.keyTitle)
                .map((r) => r.join("\t"))
                .join("\n")}
            />
          </div>
        </Modal>
      )}
      {download && (
        <Modal
          title="Export results"
          close={() => {
            if (!working) dialog(false);
          }}
        >
          <div className="form">
            <p className="explain">
              All {format(total)} matching rows across every page. One line per field, with original
              and updated values.
            </p>
            <div className="export-options">
              {(
                [
                  [
                    "xlsx",
                    "Excel workbook",
                    "Highlighted changes and a summary sheet",
                    FileSpreadsheet,
                  ],
                  ["csv", "CSV", "For spreadsheets and other tools", Table],
                  ["json", "JSON", "Structured changes, grouped by ID", FileJson],
                ] as const
              ).map(([id, name, info, Icon]) => (
                <button key={id} disabled={working} onClick={() => submit(id)}>
                  <Icon size={23} />
                  <span>
                    <b>{name}</b>
                    <small>{info}</small>
                  </span>
                  <Download size={17} />
                </button>
              ))}
            </div>
            <ErrorText text={error} />
            {working && <p role="status">Building your report…</p>}
          </div>
        </Modal>
      )}
    </section>
  );
}
