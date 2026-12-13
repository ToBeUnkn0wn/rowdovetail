import test from "node:test";
import assert from "node:assert/strict";
import { installDOM } from "../../scripts/dom.mjs";
const dom = installDOM();
const { createElement } = await import("react");
const { render, screen, fireEvent, cleanup, within } = await import("@testing-library/react");
const { default: App } = await import("../app/page.tsx");
const button = (name) => screen.getByRole("button", { name });
const setup = () => render(createElement(App));
test.afterEach(() => {
  cleanup();
  localStorage.clear();
});
test.after(() => dom.window.close());
function paste(side, value) {
  fireEvent.click(button("Paste data for " + side));
  fireEvent.change(screen.getByLabelText("Paste rows"), { target: { value } });
  fireEvent.click(button("Use pasted data"));
}
test("Example drill-down, status and column filters, Excel option and reset", () => {
  setup();
  fireEvent.click(button("Load example"));
  assert.ok(screen.getByText("5 rows differ"));
  fireEvent.click(button(/P-113/));
  assert.ok(within(screen.getByRole("dialog")).getByText("Unit price"));
  fireEvent.click(button("Close dialog"));
  fireEvent.click(button(/Changed 3/));
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "Quantity" } });
  assert.ok(screen.getByText("1–2 of 2 rows"));
  fireEvent.click(button("Export results"));
  assert.ok(button(/Excel workbook/));
  fireEvent.click(button("Close dialog"));
  fireEvent.click(button("Exit example"));
  assert.ok(button("Load example"));
});
test("Two actual local file objects with reordered rows", async () => {
  setup();
  const files = [
    new File(["SKU,Name,Price\nB,Tape,2\nA,Brush,6"], "first.csv"),
    new File(["SKU,Name,Price\nA,Brush,6\nB,Tape,4"], "second.csv"),
  ];
  fireEvent.change(screen.getByLabelText("Choose original file"), { target: { files } });
  assert.ok(await screen.findByText("1 row differs"));
  assert.ok(screen.getByText("+2"));
  fireEvent.click(button("Swap files"));
  assert.ok(screen.getByText("-2"));
});
test("Repeated IDs can be resolved by a total that persists after reload", () => {
  setup();
  const a = "ID,Qty,Note\nB,3,private-value\nB,8,Test",
    b = "ID,Qty,Note\nB,10,Test";
  paste("original", a);
  paste("updated", b);
  assert.match(screen.getByRole("alert").textContent, /share/);
  fireEvent.click(button("More keys or totals"));
  fireEvent.change(screen.getByRole("combobox", { name: /Combine duplicate IDs/ }), {
    target: { value: "Qty" },
  });
  assert.ok(screen.getByText("-1"));
  fireEvent.click(button("Save rules"));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Restock" } });
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Save rules"));
  assert.equal(localStorage.getItem("rowdovetail:rules:v1").includes("private-value"), false);
  cleanup();
  setup();
  paste("original", a);
  paste("updated", b);
  assert.ok(screen.getByText("-1"));
  assert.ok(screen.getByText(/Applied saved rules/));
});
test("Saved rules can be deleted, and the example stays distinct from real data", () => {
  setup();
  fireEvent.click(button("Load example"));
  fireEvent.click(button("Remove original file"));
  assert.equal(screen.queryByText("stock-friday.csv"), null);
  paste("original", "SKU,Price\nA1,8");
  paste("updated", "SKU,Price\nA1,9");
  fireEvent.click(button("Save rules"));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Prices" } });
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Save rules"));
  fireEvent.click(button("Saved rules"));
  fireEvent.click(button("Remove Prices"));
  fireEvent.click(button("Remove"));
  assert.equal(localStorage.getItem("rowdovetail:rules:v1"), "[]");
});
