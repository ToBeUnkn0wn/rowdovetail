import { useState, useRef } from "react";
import {
  ArrowRightLeft,
  ArrowUpFromLine,
  ClipboardPaste,
  FileSpreadsheet,
  FileCheck2,
  Files,
  LoaderCircle,
  X,
  Plus,
  ArrowLeftRight,
  Link2,
  Columns3,
} from "lucide-react";
import { ErrorText } from "../../shared/kit";
import type { Book, Sheet } from "../lib/data";
import { common, type Options } from "../lib/diff";
export type Side = { book?: Book; sheet: number; busy?: boolean; error?: string };
export type Pair = [Side, Side];
export function FilesArea({
  sides,
  change,
  swap,
  paste,
  drop,
}: {
  sides: Pair;
  change: (n: number, s: Side) => void;
  swap: () => void;
  paste: (n: number) => void;
  drop: (i: number, files: FileList) => void;
}) {
  const [over, zone] = useState(-1);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const disabled = sides.some((s) => s.busy);
  return (
    <div className={"dropzones" + (sides.every((s) => s.book) ? " complete" : "")}>
      {sides.map((s, i) => {
        const book = s.book,
          label = i ? "Updated" : "Original";
        const chosen = book?.sheets[s.sheet];
        const alt = sides[1 - i].book;
        const browse = () => refs.current[i]?.click();
        return (
          <section
            key={i}
            className={
              "drop" + (over === i ? " hot" : "") + (book ? " ready" : "") + (s.error ? " bad" : "")
            }
            aria-label={label + " file"}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) zone(i);
            }}
            onDragLeave={(e) => {
              if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
                zone(-1);
            }}
            onDrop={(e) => {
              e.preventDefault();
              zone(-1);
              if (!disabled) drop(i, e.dataTransfer.files);
            }}
          >
            <input
              type="file"
              hidden
              multiple
              accept=".csv,.tsv,.xlsx,.json,.jsonl,.txt,.ndjson"
              aria-label={"Choose " + label.toLowerCase() + " file"}
              ref={(el) => {
                refs.current[i] = el;
              }}
              onChange={(e) => {
                if (e.target.files?.length) drop(i, e.target.files);
                e.target.value = "";
              }}
            />
            {s.busy ? (
              <div className="reading">
                <LoaderCircle className="spin" size={22} />
                Reading {label.toLowerCase()}…
              </div>
            ) : book && chosen ? (
              <>
                <div className="selected-file">
                  <div className="file-icon">
                    <FileCheck2 size={24} />
                  </div>
                  <div className="filename">
                    <small>
                      {label} · {chosen.rows.length.toLocaleString("en-US")} rows ·{" "}
                      {chosen.headers.length} columns
                    </small>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={browse}
                      title="Choose replacement"
                    >
                      {book.name}
                    </button>
                  </div>
                  <button
                    className="icon-btn"
                    aria-label={"Remove " + label.toLowerCase() + " file"}
                    disabled={disabled}
                    onClick={() => change(i, { sheet: 0 })}
                  >
                    <X size={18} />
                  </button>
                </div>
                {book.sheets.length > 1 && (
                  <label className="sheet flex">
                    Sheet
                    <select
                      aria-label={label + " sheet"}
                      value={s.sheet}
                      onChange={(e) => change(i, { ...s, sheet: Number(e.target.value) })}
                    >
                      {book.sheets.map((t, n) => (
                        <option value={n} key={n}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {book.skipped?.map((m) => (
                  <small key={m}>Skipped {m}</small>
                ))}
              </>
            ) : (
              <>
                <div className="drop-content">
                  <div className="filelabel">
                    <span className="letter">{i ? "B" : "A"}</span>
                    <h2>{label} file</h2>
                  </div>
                  <p>
                    {over === i
                      ? "Release to open"
                      : "Drop " + (i ? "the newer version" : "the earlier version") + " here"}
                  </p>
                  <div className="buttons">
                    <button
                      className="action file-pick"
                      aria-label={"Choose file for " + label.toLowerCase()}
                      disabled={disabled}
                      onClick={browse}
                    >
                      <ArrowUpFromLine size={16} />
                      Choose file
                    </button>
                    <button
                      className="action outline"
                      disabled={disabled}
                      onClick={() => paste(i)}
                      aria-label={"Paste data for " + label.toLowerCase()}
                    >
                      <ClipboardPaste size={16} />
                      Paste data
                    </button>
                  </div>
                  {alt && alt.sheets.length > 1 && (
                    <button
                      type="button"
                      className="text-link"
                      onClick={() =>
                        change(i, { book: alt, sheet: sides[1 - i].sheet === 0 ? 1 : 0 })
                      }
                    >
                      Use another sheet from {alt.name}
                    </button>
                  )}
                </div>
              </>
            )}
            <ErrorText text={s.error} />
          </section>
        );
      })}
      <button
        type="button"
        title="Swap files"
        aria-label="Swap files"
        disabled={disabled || !sides.some((s) => s.book)}
        className="swap"
        onClick={swap}
      >
        <ArrowLeftRight size={19} />
      </button>
    </div>
  );
}
export function Matching({
  a,
  b,
  opts,
  set,
  settings,
  save,
}: {
  a: Sheet;
  b: Sheet;
  opts: Options;
  set: (o: Options) => void;
  settings: () => void;
  save: () => void;
}) {
  const both = common(a, b),
    [more, expand] = useState(false);
  function keys(next: string[]) {
    set({
      ...opts,
      position: false,
      keys: next,
      ignore: opts.ignore.filter((v) => !next.includes(v)),
      sum: next.includes(opts.sum) ? "" : opts.sum,
    });
  }
  const show = more || opts.keys.length > 1 || opts.sum;
  return (
    <div className="matching">
      <div className="match-top">
        <div className="key-controls">
          <label className="match-by">
            <Link2 size={18} />
            Match by
            <select
              value={opts.position ? "@position" : opts.keys[0] || ""}
              aria-label="Match rows by"
              onChange={(e) => {
                if (e.target.value === "@position")
                  set({ ...opts, position: true, keys: [], sum: "" });
                else keys([e.target.value]);
              }}
            >
              {!opts.keys.length && !opts.position && (
                <option value="" disabled>
                  Select a column
                </option>
              )}
              {both.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
              <option value="@position">Row position</option>
            </select>
          </label>
          {!!both.length && !opts.position && (
            <button
              className="subtle"
              aria-expanded={!!show}
              onClick={() => {
                if (show) {
                  set({ ...opts, keys: opts.keys.slice(0, 1), sum: "" });
                  expand(false);
                } else expand(true);
              }}
            >
              {show ? <X size={15} /> : <Plus size={16} />}
              {show ? "Single key" : "More keys or totals"}
            </button>
          )}
        </div>
        <div className="buttons">
          <button type="button" className="subtle" onClick={settings}>
            <Columns3 size={16} />
            Options{opts.ignore.length > 0 && " (" + opts.ignore.length + ")"}
          </button>
          <button type="button" className="action outline" onClick={save}>
            Save rules
          </button>
        </div>
      </div>
      {opts.position && (
        <p className="position-hint">Matching by row order treats moved rows as changes.</p>
      )}
      {!opts.position && show && (
        <div className="composite">
          <div>
            <b>Identify each row using</b>
            <div className="options">
              {both.map((h) => (
                <label className="check" key={h}>
                  <input
                    type="checkbox"
                    checked={opts.keys.includes(h)}
                    disabled={opts.keys.length === 1 && opts.keys.includes(h)}
                    onChange={(e) =>
                      keys(e.target.checked ? [...opts.keys, h] : opts.keys.filter((v) => v !== h))
                    }
                  />
                  {h}
                </label>
              ))}
            </div>
          </div>
          <label className="field">
            Combine duplicate IDs
            <select
              value={opts.sum}
              onChange={(e) =>
                set({
                  ...opts,
                  sum: e.target.value,
                  ignore: opts.ignore.filter((v) => v !== e.target.value),
                })
              }
            >
              <option value="">Flag duplicates</option>
              {both
                .filter((h) => !opts.keys.includes(h))
                .map((h) => (
                  <option key={h} value={h}>
                    Total {h}
                  </option>
                ))}
            </select>
            <small>
              {opts.sum
                ? "Only totals for " + opts.sum + " are compared."
                : "Choose a column to add all values for each ID."}
            </small>
          </label>
        </div>
      )}
    </div>
  );
}
