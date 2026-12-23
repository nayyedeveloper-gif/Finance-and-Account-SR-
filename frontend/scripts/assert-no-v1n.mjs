import fs from "node:fs";
import path from "node:path";

const staticRoot = path.resolve(import.meta.dirname, "..", ".next", "static");

if (!fs.existsSync(staticRoot)) {
  console.error("Frontend build output is missing. Run npm run build first.");
  process.exit(1);
}

const badFiles = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }
    if (!entry.name.endsWith(".js")) continue;
    const text = fs.readFileSync(fullPath, "utf8");
    if (text.includes("api/v1n")) badFiles.push(fullPath);
  }
}

walk(staticRoot);

if (badFiles.length) {
  console.error("Build contains api/v1n. NEXT_PUBLIC_API_URL must end with /api/v1.");
  for (const file of badFiles) console.error(file);
  process.exit(1);
}

console.log("Build API path check passed");
