// Moves the bulk-select checkbox column to the leftmost DOM position
// (before Register Date) in all 3 inventory workbenches.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "src", "modules", "fa-sr", "components");

const FILES = [
  { file: "diamond-inventory-workbench.tsx", rowSpan: false, firstHead: `            {head("Register Date")}` },
  { file: "platinum-inventory-workbench.tsx", rowSpan: false, firstHead: `            {head("Register Date")}` },
  { file: "gold-inventory-workbench.tsx", rowSpan: true, firstHead: `            {head("Register\\nDate", "min-w-[9rem] whitespace-pre-line")}` },
];

function mustReplace(src, from, to, tag) {
  const idx = src.indexOf(from);
  if (idx === -1) throw new Error(`ANCHOR MISSING [${tag}]`);
  if (src.indexOf(from, idx + 1) !== -1) throw new Error(`ANCHOR NOT UNIQUE [${tag}]`);
  return src.replace(from, to);
}

const checkHeadPlain = `            <TableHead className={CHECK_HEAD}>
              <input
                ref={headerCheckRef}
                type="checkbox"
                className="h-4 w-4 cursor-pointer accent-slate-600"
                checked={allVisibleSelected}
                disabled={selectableIds.size === 0}
                onChange={toggleAllVisible}
                title={t("faSr.selectAllRows")}
              />
            </TableHead>
`;
const checkHeadSpan = checkHeadPlain.replace("<TableHead ", "<TableHead rowSpan={2} ");

const checkCell = `                <TableCell className={cn(CHECK_CELL, rowBg || "bg-background")}>
                  {row.id && !deleted ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-slate-600"
                      checked={selectedIds.has(row.id)}
                      disabled={busy}
                      onChange={() => toggleRowSelected(row.id as string)}
                      title={t("faSr.selectRow")}
                    />
                  ) : null}
                </TableCell>
`;

for (const f of FILES) {
  const p = path.join(DIR, f.file);
  let src = fs.readFileSync(p, "utf8");

  const head = f.rowSpan ? checkHeadSpan : checkHeadPlain;

  // remove from in-front-of ITEM CODE, insert before first column head
  src = mustReplace(src, head, "", "head-remove");
  src = mustReplace(src, f.firstHead, head + f.firstHead, "head-insert");

  // same for the body cell — before the Register Date cell
  const regCell = `                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.register_date} />`;
  src = mustReplace(src, checkCell, "", "cell-remove");
  src = mustReplace(src, regCell, checkCell + regCell, "cell-insert");

  fs.writeFileSync(p, src);
  console.log(`${f.file}: moved`);
}
console.log("done");
