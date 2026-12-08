const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "..", "app", "Modules", "FaSr", "Models");
const files = [
  "DiamondInventory.php", "PlatinumInventory.php", "GoldInventory.php",
  "StockMovement.php", "DiamondAdjustment.php", "PlatinumAdjustment.php",
  "GoldAdjustment.php", "GiaPrice.php", "GiaPriceCard.php",
];
const IMPORT = "use Illuminate\\Database\\Eloquent\\SoftDeletes;";
for (const f of files) {
  const p = path.join(dir, f);
  let s = fs.readFileSync(p, "utf8");
  if (s.includes(IMPORT)) { console.log("skip " + f); continue; }
  const anchor = "use Illuminate\\Database\\Eloquent\\Model;";
  if (!s.includes(anchor)) { console.log("WARN " + f + " no anchor"); continue; }
  s = s.replace(anchor, anchor + "\n" + IMPORT);
  fs.writeFileSync(p, s);
  console.log("ok   " + f);
}
