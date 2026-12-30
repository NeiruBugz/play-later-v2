import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.."
);

const eslint = new ESLint({
  cwd: projectRoot,
  overrideConfigFile: path.join(projectRoot, "eslint.config.mjs"),
});

const RULE_ID = "@typescript-eslint/no-restricted-imports";

async function restrictedImportMessages(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, {
    filePath: path.join(projectRoot, filePath),
  });
  return result.messages.filter((message) => message.ruleId === RULE_ID);
}

const browserReachableFile = "src/widgets/library-grid/ui/synthetic.tsx";

describe("core entries that load the database runtime", () => {
  it.each(["db", "library", "journal", "suggestions", "analytics", "prisma"])(
    "rejects a value import of @continue/core/%s from a browser-reachable file",
    async (entry) => {
      const messages = await restrictedImportMessages(
        `import * as core from "@continue/core/${entry}"; export const used = core;`,
        browserReachableFile
      );
      expect(messages).toHaveLength(1);
    }
  );

  it("allows a type-only import from a browser-reachable file", async () => {
    const messages = await restrictedImportMessages(
      'import type { LibraryItem } from "@continue/core/db"; export type Item = LibraryItem;',
      browserReachableFile
    );
    expect(messages).toEqual([]);
  });

  it.each([
    "src/entities/library-item/api/synthetic.server.ts",
    "src/features/up-next/api/synthetic.worker.ts",
    "src/lambdas/synthetic/index.ts",
  ])("allows a value import from the server module %s", async (filePath) => {
    const messages = await restrictedImportMessages(
      'import { getLibrary } from "@continue/core/library"; export const read = getLibrary;',
      filePath
    );
    expect(messages).toEqual([]);
  });

  it.each(["enums", "igdb", "errors", "up-next", "analytics/pure"])(
    "allows the browser-safe entry @continue/core/%s",
    async (entry) => {
      const messages = await restrictedImportMessages(
        `import * as core from "@continue/core/${entry}"; export const used = core;`,
        browserReachableFile
      );
      expect(messages).toEqual([]);
    }
  );
});
