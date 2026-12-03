const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const filename = path.join(__dirname, "src/modules/fa-sr/components/diamond-inventory-workbench.tsx");
const source = fs.readFileSync(filename, "utf8");
const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function nodes(node, predicate) {
  const matches = predicate(node) ? [node] : [];
  ts.forEachChild(node, (child) => { matches.push(...nodes(child, predicate)); });
  return matches;
}

function declaration(name) {
  const matches = nodes(ast, (node) => ts.isVariableDeclaration(node) && node.name.getText(ast) === name);
  assert.equal(matches.length, 1, `Expected one ${name} declaration`);
  return matches[0];
}

function calls(node) {
  return nodes(node, ts.isCallExpression).map((call) => call.expression.getText(ast));
}

function assertDraftOnly(name) {
  const invoked = calls(declaration(name));
  for (const forbidden of ["setRows", "createInventory", "updateInventory", "saveRow"]) {
    assert.ok(!invoked.includes(forbidden), `${name} must not call ${forbidden}`);
  }
}

const compiled = ts.transpileModule(`${source}\nexports.formulas = { withFormulas, emptyDraft };`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const exportsObject = {};
vm.runInNewContext(compiled, {
  exports: exportsObject,
  require: () => new Proxy({}, { get: (_, key) => key === "cn" ? (...values) => values.join(" ") : () => null }),
});
const { withFormulas, emptyDraft } = exportsObject.formulas;

test("the main table has no inline editing controls or change/blur handlers", () => {
  const tables = nodes(ast, (node) => ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === "Table");
  assert.ok(tables.length >= 1);
  const controls = nodes(tables[0], (node) =>
    (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
    ["Input", "SearchableSelect"].includes(node.tagName.getText(ast)));
  assert.equal(controls.length, 0);
  const handlers = nodes(tables[0], (node) => ts.isJsxAttribute(node) && ["onChange", "onBlur"].includes(node.name.getText(ast)));
  assert.equal(handlers.length, 0);
});

test("modal field changes and item lookups cannot mutate or persist table rows", () => {
  for (const name of ["patchEdit", "applyLookup", "applyEditLookup"]) assertDraftOnly(name);
  assert.ok(calls(declaration("patchEdit")).includes("withFormulas"));
  assert.ok(calls(declaration("applyEditLookup")).includes("setEditRow"));
});

test("a completed lookup cannot reopen a cancelled modal", () => {
  const setters = nodes(declaration("applyEditLookup"), (node) =>
    ts.isCallExpression(node) && node.expression.getText(ast) === "setEditRow");
  assert.equal(setters.length, 1);
  assert.ok(ts.isArrowFunction(setters[0].arguments[0]));
  assert.match(setters[0].arguments[0].getText(ast), /current\?\.clientKey === next\.clientKey/);
});

test("Save is the sole caller that persists an edited row", () => {
  const saves = nodes(ast, (node) => ts.isCallExpression(node) && node.expression.getText(ast) === "saveRow");
  assert.equal(saves.length, 1);
  assert.ok(calls(declaration("saveEditDialog")).includes("saveRow"));
  assert.match(declaration("saveEditDialog").getText(ast), /if \(!editRow \|\| editBusy\) return/);
});

test("Add opens an unsaved modal instead of inserting a blank row", () => {
  assertDraftOnly("addRow");
  assert.ok(calls(declaration("addRow")).includes("openEdit"));
  assert.ok(calls(declaration("addRow")).includes("emptyDraft"));
  const draft = emptyDraft(10);
  assert.equal(draft.id, undefined);
  assert.equal(draft.sort_order, 10);
  assert.equal(draft.opening_qty, 0);
  assert.equal(draft.purchase_qty, 1);
});

test("physical-item operations use purchase, transfer, and sale movement endpoints", () => {
  const saveRowText = declaration("saveRow").getText(ast);
  assert.match(saveRowText, /purchaseInventory\(payload\)/);
  assert.doesNotMatch(saveRowText, /createInventory\(payload\)/);
  assert.match(source, /transferInventory\(transferSource\.id/);
  assert.match(source, /sellInventory\(saleSource\.id/);
});

test("draft price and quantity calculations leave the saved row unchanged", () => {
  const saved = Object.freeze({
    item_code: "MEE-10048262", original_price: 500000, adjustment: 0,
    opening_qty: 2, purchase_qty: 1, out_qty: 1,
  });
  const draft = withFormulas({ ...saved, original_price: 600000.5, adjustment: -5000.25 }, [
    { item_code: saved.item_code, price: 100000.75 },
  ]);
  assert.equal(draft.ready_to_sale_price, 695001);
  assert.equal(draft.closing_qty, 2);
  assert.equal(draft.closing_amount, 1390002);
  assert.equal(saved.original_price, 500000);
  assert.equal(saved.adjustment, 0);
});

test("zero and cleared values recalculate within the draft", () => {
  const draft = withFormulas({ original_price: 0, adjustment: 0, opening_qty: 0, purchase_qty: 0, out_qty: 0 });
  assert.equal(draft.ready_to_sale_price, 0);
  assert.equal(draft.closing_qty, 0);
  assert.equal(draft.closing_amount, 0);
  const cleared = withFormulas({ original_price: null, adjustment: null, opening_qty: null, purchase_qty: null, out_qty: null });
  assert.equal(cleared.ready_to_sale_price, null);
  assert.equal(cleared.closing_qty, null);
  assert.equal(cleared.closing_amount, null);
});
