import path from "node:path";
import { ESLint } from "eslint";
import { expect, it } from "vitest";

const eslint = new ESLint({
  cwd: path.resolve(".."),
  overrideConfigFile: path.resolve("eslint.config.mjs"),
});
const filePath = "packages/core/src/library/synthetic.ts";

it.each([
  "@/shared/lib/db.server",
  "#/entities/game",
  "../../../../savepoint-tanstack/src/shared/lib/errors",
  "react",
  "node:http",
  "@tanstack/react-start",
  "better-auth",
  "@modelcontextprotocol/sdk/server",
  "@aws-sdk/client-s3",
])("rejects core dependencies on %s", async (source) => {
  const [result] = await eslint.lintText(`import "${source}";`, { filePath });
  expect(result.messages).toContainEqual(
    expect.objectContaining({ ruleId: "no-restricted-imports" })
  );
});

it("allows type-only consumers of the local client", async () => {
  const [result] = await eslint.lintText(
    'import type { PrismaClient } from "../db.js"; export type Client = PrismaClient;',
    { filePath }
  );
  expect(result.messages).toEqual([]);
});
