import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { it } from "@decaf-ts/for-testing";

const PACKAGE_ROOT = path.resolve(__dirname, "../..");
const PACKAGE_JSON = JSON.parse(
  readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")
) as {
  name: string;
  version: string;
  sideEffects?: unknown;
};
const PACKAGE_NAME = PACKAGE_JSON.name;

const EXPECTED_SIDE_EFFECTS = [
  "./lib/esm/index.js",
  "./lib/cjs/index.cjs",
  "./lib/esm/log/LogParameters.js",
  "./lib/cjs/log/LogParameters.cjs",
  "./lib/esm/shared/graph/category-styles.js",
  "./lib/cjs/shared/graph/category-styles.cjs",
  "./lib/esm/shared/graph/overrides/index.js",
  "./lib/cjs/shared/graph/overrides/index.cjs",
  "./lib/esm/shared/graph/overrides/overrides.js",
  "./lib/cjs/shared/graph/overrides/overrides.cjs",
  "./lib/esm/mastra/MastraPersistence.js",
  "./lib/cjs/mastra/MastraPersistence.cjs",
];

const UNUSED_MARKER = "Payload is not a canonical GraphWorkflowDocument";
const UNUSED_LAYOUT_MARKER = "buildLayoutOptions";
const GRAPH_LOG_KEYS = [
  "ip",
  "namespaces",
  "nodeId",
  "organization",
  "roles",
  "runId",
  "user",
  "workflowId",
];

function sourceModuleForEntry(entry: string): string | undefined {
  if (entry.startsWith("./lib/esm/")) {
    return entry.replace("./lib/esm/", "./src/").replace(/\.js$/, ".ts");
  }
  if (entry.startsWith("./lib/cjs/")) {
    return entry.replace("./lib/cjs/", "./src/").replace(/\.cjs$/, ".ts");
  }
  return undefined;
}

function linkDependencies(consumer: string): void {
  const srcNm = path.join(PACKAGE_ROOT, "node_modules");
  const destNm = path.join(consumer, "node_modules");
  for (const entry of readdirSync(srcNm)) {
    if (entry.startsWith(".")) continue;
    const src = path.join(srcNm, entry);
    if (entry.startsWith("@")) {
      for (const sub of readdirSync(src)) {
        if (sub.startsWith(".")) continue;
        const dest = path.join(destNm, entry, sub);
        if (existsSync(dest)) continue;
        mkdirSync(path.dirname(dest), { recursive: true });
        symlinkSync(path.join(src, sub), dest, "dir");
      }
    } else {
      const dest = path.join(destNm, entry);
      if (existsSync(dest)) continue;
      symlinkSync(src, dest, "dir");
    }
  }
}

function externalBareImportsPlugin(): Plugin {
  return {
    name: "decaf-external-bare-imports",
    setup(buildApi) {
      buildApi.onResolve({ filter: /^[^./]/ }, (args) => {
        if (
          args.path === PACKAGE_NAME ||
          args.path.startsWith(`${PACKAGE_NAME}/`)
        ) {
          return null;
        }
        return { path: args.path, external: true };
      });
    },
  };
}

function preparePackedConsumer(): string {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "decaf-se-asgraph-"));
  const packDir = path.join(tempRoot, "pack");
  mkdirSync(packDir);
  const packOutput = execFileSync(
    "npm",
    ["pack", "--json", "--ignore-scripts", "--pack-destination", packDir],
    { cwd: PACKAGE_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  const tarball = JSON.parse(packOutput)[0].filename as string;
  execFileSync("tar", ["-xzf", path.join(packDir, tarball), "-C", packDir]);
  const consumer = path.join(tempRoot, "consumer");
  const packageDest = path.join(
    consumer,
    "node_modules",
    ...PACKAGE_NAME.split("/")
  );
  mkdirSync(path.dirname(packageDest), { recursive: true });
  renameSync(path.join(packDir, "package"), packageDest);
  linkDependencies(consumer);
  return tempRoot;
}

async function bundleAndRun(
  tempRoot: string,
  name: string,
  kind: "esm" | "cjs",
  source: string
): Promise<{ bundle: string; probe: any }> {
  const consumer = path.join(tempRoot, "consumer");
  const extension = kind === "esm" ? "mjs" : "cjs";
  const entryPath = path.join(consumer, `entry-${name}-${kind}.${extension}`);
  const outfile = path.join(consumer, `out-${name}-${kind}.${extension}`);
  writeFileSync(entryPath, source);
  await build({
    entryPoints: [entryPath],
    bundle: true,
    platform: "node",
    format: kind,
    outfile,
    logLevel: "silent",
    plugins: [externalBareImportsPlugin()],
    absWorkingDir: consumer,
  });
  const bundle = readFileSync(outfile, "utf8");
  const run = spawnSync(process.execPath, [outfile], {
    cwd: consumer,
    encoding: "utf8",
    env: { ...process.env, NODE_NO_WARNINGS: "1" },
  });
  if (run.status !== 0) {
    throw new Error(
      `${name} ${kind} bundle exited ${run.status}: ${run.stderr || run.stdout}`
    );
  }
  const line = run.stdout
    .trim()
    .split(/\r?\n/)
    .find((candidate) => candidate.startsWith("__PROBE__"));
  if (!line) {
    throw new Error(`${name} ${kind} probe output missing: ${run.stdout}`);
  }
  return {
    bundle,
    probe: JSON.parse(line.slice("__PROBE__".length)),
  };
}

function rootSource(kind: "esm" | "cjs"): string {
  const prelude =
    kind === "esm"
      ? `import { GraphInputError as USED } from ${JSON.stringify(PACKAGE_NAME)};\nimport { Metadata } from "@decaf-ts/decoration";\nimport { logParameterRegistry } from "@decaf-ts/logging";\n`
      : `const { GraphInputError: USED } = require(${JSON.stringify(PACKAGE_NAME)});\nconst { Metadata } = require("@decaf-ts/decoration");\nconst { logParameterRegistry } = require("@decaf-ts/logging");\n`;
  return `${prelude}const keys = logParameterRegistry.keys();
console.log("__PROBE__" + JSON.stringify({
  used: typeof USED,
  keys: ${JSON.stringify(GRAPH_LOG_KEYS)}.filter((key) => keys.includes(key)).sort(),
  nodes: typeof Metadata.nodes,
  workflows: typeof Metadata.workflows,
}));`;
}

function sharedSource(kind: "esm" | "cjs"): string {
  const specifier = `${PACKAGE_NAME}/shared`;
  const prelude =
    kind === "esm"
      ? `import { graphCategoryStyleOf as USED } from ${JSON.stringify(specifier)};\nimport { Metadata } from "@decaf-ts/decoration";\n`
      : `const { graphCategoryStyleOf: USED } = require(${JSON.stringify(specifier)});\nconst { Metadata } = require("@decaf-ts/decoration");\n`;
  return `${prelude}console.log("__PROBE__" + JSON.stringify({
  used: typeof USED,
  nodes: typeof Metadata.nodes,
  workflows: typeof Metadata.workflows,
  agentStyle: USED("Agent"),
}));`;
}

describe("sideEffects manifest", () => {
  it("declares only the intentional import-time entries as an array", () => {
    expect(Array.isArray(PACKAGE_JSON.sideEffects)).toBe(true);
    expect(PACKAGE_JSON.sideEffects).toEqual(EXPECTED_SIDE_EFFECTS);
  });

  it("maps every declared entry to a built file or source module", () => {
    expect(Array.isArray(PACKAGE_JSON.sideEffects)).toBe(true);
    for (const entry of PACKAGE_JSON.sideEffects as string[]) {
      const builtPath = path.join(PACKAGE_ROOT, entry);
      if (existsSync(builtPath)) continue;
      const sourceModule = sourceModuleForEntry(entry);
      expect(sourceModule).toBeDefined();
      expect(
        existsSync(path.join(PACKAGE_ROOT, sourceModule as string))
      ).toBe(true);
    }
  });
});

describe("packed consumer sideEffects probes", () => {
  let tempRoot: string | undefined;
  const builtEsmWorkflowService = path.join(
    PACKAGE_ROOT,
    "lib/esm/engine/services/GraphWorkflowService.js"
  );
  const builtEsmLayoutOptions = path.join(
    PACKAGE_ROOT,
    "lib/esm/shared/graph/layout/layout-options.js"
  );

  beforeAll(() => {
    tempRoot = preparePackedConsumer();
  });

  afterAll(() => {
    if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
    expect(tempRoot && existsSync(tempRoot)).toBeFalsy();
    tempRoot = undefined;
  });

  it("keeps unused-export markers present in the shipped package", () => {
    expect(existsSync(builtEsmWorkflowService)).toBe(true);
    expect(readFileSync(builtEsmWorkflowService, "utf8")).toContain(
      UNUSED_MARKER
    );
    expect(existsSync(builtEsmLayoutOptions)).toBe(true);
    expect(readFileSync(builtEsmLayoutOptions, "utf8")).toContain(
      UNUSED_LAYOUT_MARKER
    );
  });

  for (const kind of ["esm", "cjs"] as const) {
    it(`preserves root log-parameter and graph registrations in a bundled ${kind} consumer`, async () => {
      const { probe } = await bundleAndRun(
        tempRoot as string,
        "root",
        kind,
        rootSource(kind)
      );
      expect(probe.used).toBe("function");
      expect(probe.keys).toEqual(GRAPH_LOG_KEYS);
      expect(probe.nodes).toBe("function");
      expect(probe.workflows).toBe("function");
    });

    it(`preserves shared metadata and category registrations in a bundled ${kind} consumer`, async () => {
      const { probe } = await bundleAndRun(
        tempRoot as string,
        "shared",
        kind,
        sharedSource(kind)
      );
      expect(probe.used).toBe("function");
      expect(probe.nodes).toBe("function");
      expect(probe.workflows).toBe("function");
      expect(probe.agentStyle).toEqual({
        color: "#7c3aed",
        icon: "ti-robot",
      });
    });
  }

  it("tree-shakes unused exports from the bundled ESM root consumer", async () => {
    const { bundle } = await bundleAndRun(
      tempRoot as string,
      "root",
      "esm",
      rootSource("esm")
    );
    expect(bundle).not.toContain(UNUSED_MARKER);
    expect(bundle).not.toContain(UNUSED_LAYOUT_MARKER);
  });

  it("tree-shakes unused exports from the bundled ESM shared consumer", async () => {
    const { bundle } = await bundleAndRun(
      tempRoot as string,
      "shared",
      "esm",
      sharedSource("esm")
    );
    expect(bundle).not.toContain(UNUSED_MARKER);
    expect(bundle).not.toContain(UNUSED_LAYOUT_MARKER);
  });
});
