const fs = require("fs");
const p = "src/modules/fa-sr/hooks/index.ts";
let src = fs.readFileSync(p, "utf8");
let n = 0;
const swap = (from, to, label) => {
  if (!src.includes(from)) { console.log("WARN " + label); return; }
  src = src.split(from).join(to);
  n++;
  console.log("ok   " + label);
};

const metals = [
  ["diamond", "FaSrDiamondInventory"],
  ["platinum", "FaSrPlatinumInventory"],
  ["gold", "FaSrGoldInventory"],
];

for (const [slug, type] of metals) {
  swap(
    "  const deleteInventory = (id: string) =>\n" +
      "    mutate<void>(`/fa-sr/" + slug + "-inventories/${id}`, \"DELETE\", undefined, \"Row deleted\");",
    "  const deleteInventory = (id: string) =>\n" +
      "    mutate<void>(`/fa-sr/" + slug + "-inventories/${id}`, \"DELETE\", undefined, \"Row deleted\");\n\n" +
      "  const restoreInventory = (id: string) =>\n" +
      "    mutate<" + type + ">(`/fa-sr/" + slug + "-inventories/${id}/restore`, \"POST\", undefined, \"Row restored\");",
    slug + " restoreInventory"
  );

  swap(
    "return { createInventory, purchaseInventory, transferInventory, sellInventory, updateInventory, deleteInventory, loading };",
    "return { createInventory, purchaseInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };",
    slug + " return +restore"
  );
}

fs.writeFileSync(p, src);
console.log(n + " edits");
