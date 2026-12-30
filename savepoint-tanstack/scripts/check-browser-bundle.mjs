import assert from "node:assert/strict";
import console from "node:console";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

const assets = fileURLToPath(
  new URL("../.output/public/assets/", import.meta.url)
);
const chunks = readdirSync(assets, { recursive: true }).filter((name) =>
  /\.m?js$/.test(name)
);
assert.ok(chunks.length, "Expected browser JavaScript chunks");
for (const chunk of chunks) {
  const source = readFileSync(join(assets, chunk), "utf8");
  assert.ok(
    !/PrismaClient|@prisma\/(adapter-pg|client\/runtime)|PrismaPgAdapter/.test(
      source
    ),
    `Database runtime found in browser chunk ${chunk}`
  );
}
console.log(`Checked ${chunks.length} browser chunks`);
