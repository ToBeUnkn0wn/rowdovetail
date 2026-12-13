import { useState, useMemo, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  ChevronDown,
  Check,
  Columns3,
  Download,
  FileSpreadsheet,
  FolderOpen,
  LockKeyhole,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
  Sparkles,
  Info,
} from "lucide-react";
import {
  Bar,
  Modal,
  Confirm,
  ErrorText,
  Notice,
  errMessage,
  onSubmit,
  useLocal,
} from "../../shared/kit";
import { MAX_BYTES, parseText, type Book, type Sheet } from "../lib/data";
import {
  compare,
  common,
  initial,
  schema,
  applyPreset,
  validateProfiles,
  type Options,
  type Preset,
} from "../lib/diff";
import { sample1, sample2 } from "../lib/examples";
import { FilesArea, Matching, type Side, type Pair } from "./Inputs";
import { ChangedRow, Report } from "./Report";
const empty: Pair = [{ sheet: 0 }, { sheet: 0 }];
const stock = compare(sample1.sheets[0], sample2.sheets[0], { ...initial, keys: ["Part #"] });
type View = "paste" | "settings" | "profiles" | "save" | "guide" | "remove" | null;
function settings(a: Sheet, b: Sheet, presets: Preset[]) {
  const k = schema(a, b),
    profile = presets.find((p) => p.schema === k);
  return { opts: applyPreset(profile?.options ?? initial, a, b), name: profile?.name || "" };
}
function getSheets(p: Pair) {
  return p.map((s) => s.book?.sheets[s.sheet]);
}
export default function Page() {
  const [sides, setSides] = useState<Pair>(empty),
    [opts, set] = useState<Options>(initial),
    [view, open] = useState<View>(null);
  const [paste, pasting] = useState(""),
    [slot, choose] = useState(0),
    [error, fail] = useState(""),
    [message, notify] = useState("");
  const [profiles, save, , storageProblem] = useLocal<Preset[]>(
    "rowdovetail:rules:v1",
    [],
    validateProfiles,
  );
  const [profile, title] = useState(""),
    [selected, select] = useState(""),
    [local, draft] = useState<Options>(initial);
  const [example, demo] = useState(false),
    [reset, remount] = useState(0);
  const jobs = useRef<Map<number, Worker>>(new Map());
  const [a, b] = getSheets(sides);
  const ready = a && b;
  const fields = useMemo(() => (a && b ? [...new Set([...a.headers, ...b.headers])] : []), [a, b]);
  const results = useMemo(() => {
    if (!a || !b) return {};
    try {
      return { report: compare(a, b, opts) };
    } catch (e) {
      return { error: errMessage(e) };
    }
  }, [a, b, opts]);
  useEffect(() => () => jobs.current.forEach((job) => job.terminate()), []);
  function update(next: Pair, trial = false, force?: Options) {
    const [left, right] = getSheets(next);
    if (left && right) {
      const found = settings(left, right, trial ? [] : profiles);
      set(force ?? found.opts);
      if (!force && found.name) notify("Applied saved rules · " + found.name);
    } else set(initial);
    remount((r) => r + 1);
    setSides(next);
    demo(trial);
  }
  function change(i: number, s: Side) {
    const next = [...(example ? empty : sides)] as Pair;
    next[i] = s;
    update(next);
  }
  function edit(next: Options) {
    set(next);
    remount((n) => n + 1);
  }
  function sample() {
    update(
      [
        { book: sample1, sheet: 0 },
        { book: sample2, sheet: 0 },
      ],
      true,
    );
    requestAnimationFrame(() =>
      document.querySelector(".matching")?.scrollIntoView({ block: "start" }),
    );
  }
  function close() {
    open(null);
    fail("");
  }
  function show(v: View) {
    fail("");
    open(v);
  }
  async function parseFile(i: number, file: File): Promise<Side> {
    try {
      if (file.size > MAX_BYTES) throw Error("Choose a file of 15 MB or less.");
      const content = await file.arrayBuffer();
      if (typeof Worker === "undefined") {
        const { parseBook } = await import("../lib/book");
        return { book: await parseBook(file.name, content), sheet: 0 };
      }
      const book = await new Promise<Book>((resolve, reject) => {
        const job = new Worker("/parser.js", { type: "module" });
        jobs.current.set(i, job);
        const end = () => {
          job.terminate();
          jobs.current.delete(i);
          clearTimeout(t);
        };
        const t = setTimeout(() => {
          end();
          reject(Error("Reading took too long. Try a smaller file."));
        }, 35000);
        job.onmessage = ({ data }) => {
          end();
          data.error ? reject(Error(data.error)) : resolve(data.book);
        };
        job.onerror = () => {
          end();
          reject(Error("Couldn’t open the file reader. Reload and try again."));
        };
        job.postMessage({ name: file.name, content }, [content]);
      });
      return { book, sheet: 0 };
    } catch (e) {
      return { ...(example ? { sheet: 0 } : sides[i]), error: errMessage(e), busy: false };
    }
  }
  async function drop(i: number, files: FileList) {
    const list = Array.from(files);
    if (!list.length) return;
    if (list.length > 2) {
      notify("Choose one file for each side, or drop two together.");
      return;
    }
    const pending: Pair = example ? [...empty] : [...sides],
      first = list.length === 2 ? 0 : i;
    list.forEach((_, offset) => {
      pending[first + offset] = { sheet: 0, busy: true };
    });
    update(pending);
    const result = await Promise.all(list.map((file, offset) => parseFile(first + offset, file)));
    const final = [...pending] as Pair;
    result.forEach((s, j) => {
      final[first + j] = s;
    });
    update(final);
  }
  function doPaste() {
    try {
      const book = parseText(paste, slot ? "Updated paste" : "Original paste");
      const pair: Pair = example ? [...empty] : [...sides];
      pair[slot] = { book, sheet: 0 };
      update(pair);
      close();
    } catch (e) {
      fail(errMessage(e));
    }
  }
  function saveRules() {
    if (!a || !b) return;
    const trimmed = profile.trim();
    if (!trimmed || profiles.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      fail("Give these rules a new, unique name.");
      return;
    }
    if (profiles.length >= 40) {
      fail("Remove a saved rule set first. You can keep up to 40.");
      return;
    }
    save([{ name: trimmed, options: opts, schema: schema(a, b) }, ...profiles]);
    notify("Rules saved. Matching files will use these settings.");
    close();
  }
  useEffect(() => {
    if (location.hash === "#example") sample();
  }, []);
  const busy = sides.some((s) => s.busy);
  return (
    <>
      <Bar
        name="RowDovetail"
        source="https://github.com/ToBeUnkn0wn/rowdovetail"
        help={() => show("guide")}
        extra={
          <button
            type="button"
            className="subtle saves"
            onClick={() => show("profiles")}
            aria-label="Saved rules"
          >
            <Bookmark size={17} />
            <span>Saved rules{profiles.length ? " (" + profiles.length + ")" : ""}</span>
          </button>
        }
      />
      <main className={"container" + (ready ? " active" : "")}>
        <div className="lead">
          <div>
            <h1>
              Compare two spreadsheets<span>.</span>
            </h1>
            {!ready && (
              <p>Match rows by ID and see exactly what changed, even if the rows moved.</p>
            )}
          </div>
          {!ready ? (
            <img src="/sheets.svg" width="300" height="144" alt="" />
          ) : (
            <button onClick={() => update(empty)} className="subtle" disabled={busy}>
              <RotateCcw size={16} />
              {example ? "Exit example" : "Start over"}
            </button>
          )}
        </div>
        {example && (
          <p className="trial">
            <Info size={16} />
            Example comparison · Replace a file to use your own data.
          </p>
        )}
        <ErrorText text={storageProblem} />
        <FilesArea
          sides={sides}
          change={change}
          drop={drop}
          paste={(i) => {
            choose(i);
            pasting("");
            show("paste");
          }}
          swap={() => update([sides[1], sides[0]], example, opts)}
        />
        {!ready && (
          <div className="format-note">
            <span>XLSX, CSV, TSV, JSON or JSONL · 15 MB each</span>
            <span>
              <LockKeyhole size={14} />
              Files stay on this device
            </span>
          </div>
        )}
        {a && b ? (
          <>
            <Matching
              key={reset + "_" + a.title + b.title}
              a={a}
              b={b}
              opts={opts}
              set={(next) => {
                set(next);
              }}
              settings={() => {
                draft(opts);
                show("settings");
              }}
              save={() => {
                title("");
                show("save");
              }}
            />
            <ErrorText text={results.error} />
            {results.report && (
              <Report
                key={reset + JSON.stringify(opts)}
                opts={opts}
                result={results.report}
                titles={[
                  sides[0].book!.name + " · " + a.title,
                  sides[1].book!.name + " · " + b.title,
                ]}
              />
            )}
            <div className="footer-note">
              <LockKeyhole size={14} />
              File contents stay in this tab. Saved rules contain column names and settings.
            </div>
          </>
        ) : !busy && !sides.some((s) => s.book) ? (
          <section className="example">
            <div className="example-title between">
              <div>
                <h2>Try an inventory comparison</h2>
                <p>See how stock changed between Monday and Friday.</p>
              </div>
              <button className="action outline" type="button" onClick={sample}>
                Load example <ArrowRight size={17} />
              </button>
            </div>
            <div className="result-table">
              <div className="table-heading">
                <span>Part #</span>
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
              {["P-104", "P-183", "P-141"].map((n, i) => {
                const e = stock.entries.find((x) => x.label === n)!;
                return (
                  <ChangedRow
                    key={n}
                    entry={
                      i ? { ...e, cells: e.cells.filter((c) => c.column === "Description") } : e
                    }
                    inspect={sample}
                  />
                );
              })}
            </div>
          </section>
        ) : (
          <div className="waiting">
            {busy ? "Reading your files locally…" : "Add the other file to start comparing."}
          </div>
        )}
      </main>
      {view === "paste" && (
        <Modal title={slot ? "Paste updated data" : "Paste original data"} close={close} wide>
          <form className="form" onSubmit={onSubmit(doPaste)}>
            <p className="explain">
              Copy cells with headers from Excel or Sheets, or paste CSV, TSV or an array of JSON
              objects.
            </p>
            <textarea
              required
              autoFocus
              aria-label="Paste rows"
              className="pasted"
              rows={9}
              placeholder={"ID,Product,Count\n001,Paper,12\n002,Pen,15"}
              value={paste}
              onChange={(e) => pasting(e.target.value)}
            ></textarea>
            <ErrorText text={error} />
            <div className="buttons end">
              <button type="button" className="action outline" onClick={close}>
                Cancel
              </button>
              <button className="action" type="submit">
                Use pasted data
              </button>
            </div>
          </form>
        </Modal>
      )}
      {view === "settings" && (
        <Modal title="Comparison options" close={close}>
          <div className="form">
            {(
              [
                ["trim", "Ignore leading and trailing spaces"],
                ["fold", "Ignore differences in letter case"],
                ["numeric", "Treat 12 and 12.00 as the same value"],
              ] as const
            ).map(([k, label]) => (
              <label className="check" key={k}>
                <input
                  type="checkbox"
                  checked={local[k]}
                  onChange={(e) => draft({ ...local, [k]: e.target.checked })}
                />
                {label}
              </label>
            ))}
            <small>
              Case and spaces apply to matching IDs too. Numeric formatting applies only to compared
              values.
            </small>
            {!opts.sum && (
              <>
                <h3>Fields to compare</h3>
                <div className="fields">
                  {fields
                    .filter((h) => local.position || !local.keys.includes(h))
                    .map((h) => (
                      <label key={h} className="check">
                        <input
                          type="checkbox"
                          checked={!local.ignore.includes(h)}
                          onChange={(e) =>
                            draft({
                              ...local,
                              ignore: e.target.checked
                                ? local.ignore.filter((x) => x !== h)
                                : [...local.ignore, h],
                            })
                          }
                        />
                        {h}
                      </label>
                    ))}
                </div>
              </>
            )}
            <div className="buttons end">
              <button className="action outline" onClick={close}>
                Cancel
              </button>
              <button
                className="action"
                onClick={() => {
                  edit(local);
                  close();
                }}
              >
                Apply options
              </button>
            </div>
          </div>
        </Modal>
      )}
      {view === "save" && (
        <Modal title="Save comparison rules" close={close}>
          <form onSubmit={onSubmit(saveRules)} className="form">
            <p className="explain">
              We’ll reuse these settings when the same column names appear. Rules are stored in this
              browser. File data stays out of the preset.
            </p>
            <label className="field">
              Name
              <input
                required
                maxLength={55}
                autoFocus
                placeholder="Weekly stock check"
                value={profile}
                onChange={(e) => title(e.target.value)}
              />
            </label>
            <ErrorText text={error} />
            <div className="buttons end">
              <button type="button" className="action outline" onClick={close}>
                Cancel
              </button>
              <button className="action" disabled={!!results.error}>
                <Save size={16} />
                Save rules
              </button>
            </div>
          </form>
        </Modal>
      )}
      {view === "profiles" && (
        <Modal title="Saved rules" close={close}>
          <div className="form">
            <p className="explain">
              {profiles.length
                ? "The latest matching rule set is applied to future pairs of files with the same columns."
                : "Compare two files and choose Save rules. Next time, matching files will use the same columns and settings."}
            </p>
            {profiles.map((p) => (
              <div className="rule" key={p.name}>
                <div>
                  <b>{p.name}</b>
                  <small>
                    {p.options.position ? "Row position" : p.options.keys.join(" / ")}{" "}
                    {p.options.sum && " · Total " + p.options.sum}
                  </small>
                </div>
                {a && b && p.schema === schema(a, b) && (
                  <button
                    className="action outline"
                    onClick={() => {
                      edit(p.options);
                      close();
                    }}
                  >
                    Apply
                  </button>
                )}
                <button
                  className="icon-btn"
                  onClick={() => {
                    select(p.name);
                    show("remove");
                  }}
                  aria-label={"Remove " + p.name}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {view === "remove" && (
        <Confirm
          title="Remove these rules?"
          body={"Remove “" + selected + "” from this browser."}
          accept={() => save(profiles.filter((p) => p.name !== selected))}
          close={close}
        />
      )}
      {view === "guide" && (
        <Modal title="Comparison guide" close={close} wide>
          <div className="prose">
            <h3>Match the right rows</h3>
            <p>
              Use headers in the first row of each file. We suggest a common identifier, such as
              SKU. Check it before using the report. For a part sold in several locations, select
              More keys or totals and add Location. For the total across locations, select just the
              part number and total Quantity. Empty or duplicate IDs need attention.
            </p>
            <h3>How values are read</h3>
            <p>
              Use text cells for IDs with leading zeros. The reader uses stored values, including
              cached formula results. It cannot recalculate formulas or apply Excel’s display
              formatting. Blank rows are skipped. Dates in workbooks become ISO dates. For CSV,
              headers must be unique and the default separators are comma, tab, semicolon and pipe.
            </p>
            <h3>Working with results</h3>
            <p>
              Open a row to see all its changed fields. Use a field filter to find affected IDs.
              Export includes all changed fields for each matching ID, across all pages. Numeric
              deltas use plain decimal numbers. CSV output prefixes potentially executable text with
              an apostrophe. JSON preserves the original strings.
            </p>
            <h3>Privacy and limits</h3>
            <p>
              Files are read in your browser. Rules store column names and comparison settings
              locally. Reloading clears this comparison. Use up to 75,000 rows, 300 columns and
              750,000 cells per sheet. For larger comparisons, split the file by a stable field and
              use the CLI in the source repository.
            </p>
          </div>
        </Modal>
      )}
      <Notice text={message} clear={() => notify("")} />
    </>
  );
}
