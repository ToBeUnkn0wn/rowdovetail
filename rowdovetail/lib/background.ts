import { parseBook } from "./book.ts";
globalThis.onmessage = async ({ data }: MessageEvent) => {
  try {
    const book = await parseBook(data.name, data.content);
    globalThis.postMessage({ book });
  } catch (e) {
    globalThis.postMessage({ error: e instanceof Error ? e.message : "Couldn’t parse this file." });
  }
};
