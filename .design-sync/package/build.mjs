import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = dirname(fileURLToPath(import.meta.url));
const designSyncDir = dirname(packageDir);
const appDir = join(dirname(designSyncDir), "savepoint-tanstack");
const distDir = join(packageDir, "dist");
const nodeModules = join(packageDir, "node_modules");

const listFiles = (dir, pattern) =>
  readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => pattern.test(file))
    .sort()
    .map((file) => join(dir, file));

function appIconsModule() {
  const names = new Set();
  for (const file of listFiles(join(appDir, "src"), /\.tsx?$/)) {
    if (/\.test\.tsx?$/.test(file)) continue;
    const imports = readFileSync(file, "utf8").matchAll(
      /import \{([^}]*)\} from "lucide-react"/g
    );
    for (const [, specifiers] of imports) {
      for (const specifier of specifiers.split(",")) {
        const name = specifier.trim().split(" as ")[0];
        if (name && !name.startsWith("type ")) names.add(name);
      }
    }
  }
  return `export { ${[...names].sort().join(", ")} } from "lucide-react";`;
}

const appIcons = {
  name: "app-icons",
  resolveId: (id) =>
    id === "virtual:app-icons" ? join(packageDir, "src/app-icons.js") : null,
  load: (id) =>
    id === join(packageDir, "src/app-icons.js") ? appIconsModule() : null,
};

async function buildBundle() {
  const { build } = await import("vite");
  const { default: tailwindcss } = await import("@tailwindcss/vite");
  await build({
    configFile: false,
    root: packageDir,
    logLevel: "warn",
    plugins: [appIcons, tailwindcss()],
    resolve: { alias: { "@": join(appDir, "src") } },
    build: {
      outDir: distDir,
      minify: false,
      cssMinify: false,
      lib: {
        entry: join(packageDir, "src/index.ts"),
        formats: ["es"],
        fileName: () => "index.js",
        cssFileName: "components",
      },
      rollupOptions: {
        external: (id) => /^[a-z@]/.test(id) && !/^(@\/|virtual:)/.test(id),
      },
    },
  });
}

function writeStylesheet() {
  const rootRoute = readFileSync(join(appDir, "src/routes/__root.tsx"), "utf8");
  const fontsUrl = rootRoute.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/);
  if (!fontsUrl) throw new Error("No Google Fonts stylesheet in __root.tsx");
  const components = readFileSync(join(distDir, "components.css"), "utf8");
  writeFileSync(
    join(distDir, "styles.css"),
    `@import url("${fontsUrl[0]}");\n${components}`
  );
}

function buildTypes() {
  execFileSync(
    process.execPath,
    [join(nodeModules, "typescript/bin/tsc"), "-p", packageDir],
    { stdio: "inherit" }
  );
  const typesDir = join(distDir, "types");
  const emittedSrc = join(typesDir, "savepoint-tanstack/src");
  const inlineAlias = (text, fromDir) =>
    text.replace(/(["'])@\/([^"']+)\1/g, (_, quote, path) => {
      const target = relative(fromDir, join(emittedSrc, path));
      return `${quote}${target.startsWith(".") ? target : `./${target}`}${quote}`;
    });
  for (const file of listFiles(typesDir, /\.d\.ts$/)) {
    writeFileSync(file, inlineAlias(readFileSync(file, "utf8"), dirname(file)));
  }
  const entry = readFileSync(join(packageDir, "src/components.ts"), "utf8");
  writeFileSync(join(typesDir, "index.d.ts"), inlineAlias(entry, typesDir));
}

function buildDocs() {
  const outDir = join(distDir, "docs");
  mkdirSync(outDir, { recursive: true });
  for (const file of listFiles(join(packageDir, "docs"), /\.md$/)) {
    const name = basename(file, ".md");
    const previewFile = join(designSyncDir, "previews", `${name}.tsx`);
    const notes = readFileSync(file, "utf8").trimEnd();
    const examples = existsSync(previewFile)
      ? `\n\n## Examples\n\n\`\`\`tsx\n${readFileSync(previewFile, "utf8").trimEnd()}\n\`\`\``
      : "";
    writeFileSync(join(outDir, `${name}.md`), `${notes}${examples}\n`);
  }
}

rmSync(distDir, { recursive: true, force: true });
if (!existsSync(nodeModules)) {
  symlinkSync("../../savepoint-tanstack/node_modules", nodeModules);
}
await buildBundle();
writeStylesheet();
buildTypes();
buildDocs();
