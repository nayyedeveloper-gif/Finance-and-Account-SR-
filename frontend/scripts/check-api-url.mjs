import fs from "node:fs";
import path from "node:path";

const frontendRoot = path.resolve(import.meta.dirname, "..");
const production = process.argv.includes("--production") || process.env.NODE_ENV === "production";

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const values = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function loadApiUrl() {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;

  const files = production
    ? [".env.production.local", ".env.local", ".env.production", ".env"]
    : [".env.development.local", ".env.local", ".env.development", ".env"];

  for (const file of files) {
    const values = parseEnvFile(path.join(frontendRoot, file));
    if (values.NEXT_PUBLIC_API_URL) return values.NEXT_PUBLIC_API_URL;
  }

  return "";
}

function assertApiUrl(raw) {
  const value = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!value) {
    if (production) {
      throw new Error("NEXT_PUBLIC_API_URL is required for production builds and must end with /api/v1.");
    }
    return;
  }

  if (!/^https?:\/\/\S+\/api\/v1$/i.test(value)) {
    throw new Error(
      `NEXT_PUBLIC_API_URL must be an http(s) URL ending in /api/v1. Received: ${value}`,
    );
  }
}

try {
  assertApiUrl(loadApiUrl());
  console.log("API URL check passed");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
