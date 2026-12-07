/**
 * @module as-graph/tests/unit/graph/manifest-contract.test
 * @summary Manifest-contract anti-drift test for the generated node catalogue
 * (P3-07): the runtime built-in + Mastra manifests, the generated snapshot, and
 * the published appendix must stay byte-for-byte consistent.
 * @description Rebuilds the canonical contract from the live runtime manifests,
 * compares it to `manifest-catalogue.snapshot.json`, and cross-checks every
 * appendix row, the documented deltas and post-appendix additions. Any port,
 * parameter, type, required/configurable/defaultInput, display-name, category or
 * engine-availability drift fails this suite. The snapshot is never updated here.
 */
import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  GRAPH_BUILT_IN_NODE_MANIFESTS,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../src/node";
import {
  MASTRA_NODE_MANIFESTS,
  MASTRA_NODE_MANIFESTS_BY_KIND,
} from "../../../src/mastra/nodes";
import type {
  GraphNodeManifest,
  GraphParameterDefinition,
  GraphPortManifest,
} from "../../../src/shared/graph";

const SNAPSHOT = JSON.parse(
  readFileSync(resolve(__dirname, "./manifest-catalogue.snapshot.json"), "utf8")
);
const APPENDIX = readFileSync(
  resolve(__dirname, "../../../workdocs/state-of-the-art/appendix-node-catalogue.md"),
  "utf8"
);
const EN: unknown = JSON.parse(
  readFileSync(resolve(__dirname, "../../../assets/i18n/en.json"), "utf8")
);

type Owner = "builtin" | "mastra";

interface ContractInputPort {
  id: string;
  type: string | null;
  required: boolean;
  configurable: boolean;
  defaultInput: boolean;
}

interface ContractOutputPort {
  id: string;
  type: string | null;
  required: boolean;
}

interface ContractParameter {
  id: string;
  type: string;
  required: boolean;
}

interface ContractEntry {
  kind: string;
  owner: Owner;
  displayName: unknown;
  category: unknown;
  engineAvailability: string;
  inputPorts: ContractInputPort[];
  outputPorts: ContractOutputPort[];
  parameterShape: ContractParameter[];
}

interface DocumentedDelta {
  appendixDisplayName?: string;
  extraDataIn?: string[];
  extraConfigurable?: string[];
  extraOutputs?: string[];
  extraParameters?: string[];
}

interface AppendixRow {
  number: number;
  kind: string;
  displayName: string;
  category: string;
  availability: string;
  dataIn: string[];
  configurable: string[];
  outputs: string[];
  parameters: string[];
}

function resolveLocale(tree: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, segment) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return undefined;
    return (node as Record<string, unknown>)[segment];
  }, tree);
}

function label(value: unknown): unknown {
  if (typeof value !== "string") return value;
  if (!value.startsWith("graph.")) return value;
  const resolved = resolveLocale(EN, value);
  return typeof resolved === "string" ? resolved : value;
}

const portType = (p: GraphPortManifest): string | null =>
  p.schema && typeof p.schema.type === "string" ? p.schema.type : null;

const inputPort = (p: GraphPortManifest): ContractInputPort => ({
  id: p.id,
  type: portType(p),
  required: p.required === true,
  configurable: p.configurable === true,
  defaultInput: !!(p.metadata && p.metadata.defaultInput),
});

const outputPort = (p: GraphPortManifest): ContractOutputPort => ({
  id: p.id,
  type: portType(p),
  required: p.required === true,
});

const parameter = (p: GraphParameterDefinition): ContractParameter => ({
  id: p.id,
  type: p.type,
  required: p.required === true,
});

function shape(manifest: GraphNodeManifest, owner: Owner): ContractEntry {
  const local = owner === "builtin" ? "L" : "-";
  const mastra =
    owner === "mastra" || manifest.kind !== "core.flow.break" ? "M" : "-";
  return {
    kind: manifest.kind,
    owner,
    displayName: label(manifest.display?.name),
    category: label(manifest.display?.category),
    engineAvailability: `${local} / ${mastra} / -`,
    inputPorts: (manifest.inputs || []).map(inputPort),
    outputPorts: (manifest.outputs || []).map(outputPort),
    parameterShape: (manifest.parameters || []).map(parameter),
  };
}

const buildContract = (): ContractEntry[] => [
  ...GRAPH_BUILT_IN_NODE_MANIFESTS.map((m) => shape(m, "builtin")),
  ...MASTRA_NODE_MANIFESTS.map((m) => shape(m, "mastra")),
];

function splitList(cell: string): string[] {
  const trimmed = cell.trim();
  if (trimmed === "" || trimmed === "—") return [];
  return trimmed.split(",").map((item) => item.trim());
}

function normalizeAvailability(cell: string): string {
  return cell.replace(/\s*\/\s*/g, " / ").trim();
}

function parseAppendixRows(): AppendixRow[] {
  const rows: AppendixRow[] = [];
  for (const line of APPENDIX.split(/\r?\n/)) {
    if (!line.startsWith("|") || !/^\|\s*\d+\s*\|/.test(line)) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 9) continue;
    rows.push({
      number: Number(cells[0]),
      kind: cells[1].replace(/`/g, ""),
      displayName: cells[2],
      category: cells[3],
      availability: normalizeAvailability(cells[4]),
      dataIn: splitList(cells[5]),
      configurable: splitList(cells[6]),
      outputs: splitList(cells[7]),
      parameters: splitList(cells[8]),
    });
  }
  return rows;
}

function strip(ids: string[], extra: string[]): string[] {
  return ids.filter((id) => !extra.includes(id));
}

function expectNonEmptyUniqueIds(ids: string[], context: string): void {
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0) {
      throw new Error(`${context}: empty or non-string id ${JSON.stringify(id)}`);
    }
  }
  const unique = new Set(ids);
  if (unique.size !== ids.length) {
    throw new Error(
      `${context}: duplicate ids (${ids.length} entries, ${unique.size} unique)`
    );
  }
}

describe("manifest contract snapshot parity", () => {
  it("rebuilds exactly the canonical snapshot kinds", () => {
    expect(buildContract()).toEqual(SNAPSHOT.kinds);
  });
});

describe("manifest catalogue counts", () => {
  const rows = parseAppendixRows();

  it("matches the published built-in, Mastra, contract and appendix counts", () => {
    expect(GRAPH_BUILT_IN_NODE_MANIFESTS.length).toBe(100);
    expect(MASTRA_NODE_MANIFESTS.length).toBe(43);
    expect(buildContract().length).toBe(143);
    expect(rows.length).toBe(128);
    expect(new Set(rows.map((row) => row.kind)).size).toBe(128);
  });

  it("keeps snapshot _meta.counts in step with those counts", () => {
    expect(SNAPSHOT._meta.counts).toEqual({
      builtin: GRAPH_BUILT_IN_NODE_MANIFESTS.length,
      mastra: MASTRA_NODE_MANIFESTS.length,
      total: buildContract().length,
      appendixRows: rows.length,
      postAppendixAdditions: Object.keys(SNAPSHOT._meta.postAppendixAdditions)
        .length,
    });
  });
});

describe("appendix parity", () => {
  const rows = parseAppendixRows();
  const entryByKind = new Map<string, any>(
    SNAPSHOT.kinds.map((entry: any) => [entry.kind, entry])
  );

  it("has a runtime kind and matching display/category/availability for every appendix row", () => {
    for (const row of rows) {
      const entry = entryByKind.get(row.kind);
      if (!entry) {
        throw new Error(
          `Appendix kind missing from the runtime snapshot: ${row.kind}`
        );
      }
      const delta: DocumentedDelta =
        SNAPSHOT._meta.documentedDeltas[row.kind] ?? {};
      expect(row.displayName).toBe(
        delta.appendixDisplayName ?? entry.displayName
      );
      expect(row.category).toBe(entry.category);
      expect(row.availability).toBe(entry.engineAvailability);
    }
  });

  it("matches the input/configurable/output/parameter lists after applying documented deltas", () => {
    for (const row of rows) {
      const entry = entryByKind.get(row.kind);
      if (!entry) {
        throw new Error(
          `Appendix kind missing from the runtime snapshot: ${row.kind}`
        );
      }
      const delta: DocumentedDelta =
        SNAPSHOT._meta.documentedDeltas[row.kind] ?? {};

      const runtimeDataIn: string[] = entry.inputPorts
        .filter((p: any) => p.defaultInput)
        .map((p: any) => p.id);
      const runtimeConfigurable: string[] = entry.inputPorts
        .filter((p: any) => p.configurable)
        .map((p: any) => p.id);
      const runtimeOutputs: string[] = entry.outputPorts.map((p: any) => p.id);
      const runtimeParameters: string[] = entry.parameterShape.map(
        (p: any) => p.id
      );

      const comparisons: Array<{
        column: string;
        appendix: string[];
        runtime: string[];
        extra: string[];
      }> = [
        {
          column: "dataIn",
          appendix: row.dataIn,
          runtime: runtimeDataIn,
          extra: delta.extraDataIn ?? [],
        },
        {
          column: "configurable",
          appendix: row.configurable,
          runtime: runtimeConfigurable,
          extra: delta.extraConfigurable ?? [],
        },
        {
          column: "outputs",
          appendix: row.outputs,
          runtime: runtimeOutputs,
          extra: delta.extraOutputs ?? [],
        },
        {
          column: "parameters",
          appendix: row.parameters,
          runtime: runtimeParameters,
          extra: delta.extraParameters ?? [],
        },
      ];

      for (const { column, appendix, runtime, extra } of comparisons) {
        for (const id of extra) {
          if (!runtime.includes(id)) {
            throw new Error(
              `${row.kind}: documented ${column} delta "${id}" is missing from the runtime manifest`
            );
          }
        }
        expect(strip(runtime, extra)).toEqual(appendix);
      }
    }
  });
});

describe("post-appendix additions", () => {
  it("contains exactly the documented kinds not present in the appendix", () => {
    const appendixKinds = new Set(parseAppendixRows().map((row) => row.kind));
    const postAppendix = buildContract()
      .map((entry) => entry.kind)
      .filter((kind) => !appendixKinds.has(kind))
      .sort();

    expect(postAppendix).toEqual(
      [
        "core.agent.a2a",
        "core.agent.knowledge",
        "core.agent.workspace",
        "core.devops.git",
        "core.devops.ssh",
        "core.devops.totp",
        "core.flow.stopAndError",
        "core.io.browser",
        "core.io.compression",
        "core.loop.batches",
        "core.utility.debug",
        "core.trigger.file",
        "core.trigger.ical",
        "core.trigger.imap",
        "core.trigger.rss",
      ].sort()
    );
    expect(postAppendix).toEqual(
      Object.keys(SNAPSHOT._meta.postAppendixAdditions).sort()
    );
  });
});

describe("port and parameter shape invariants", () => {
  const schemaTypes = new Set<string>(SNAPSHOT._meta.schemaTypes);
  const parameterTypes = new Set<string>(SNAPSHOT._meta.parameterTypes);

  it("indexes exactly the snapshot kinds by owner", () => {
    const builtinKinds = SNAPSHOT.kinds
      .filter((entry: any) => entry.owner === "builtin")
      .map((entry: any) => entry.kind)
      .sort();
    const mastraKinds = SNAPSHOT.kinds
      .filter((entry: any) => entry.owner === "mastra")
      .map((entry: any) => entry.kind)
      .sort();

    expect(Object.keys(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND).length).toBe(100);
    expect(Object.keys(MASTRA_NODE_MANIFESTS_BY_KIND).length).toBe(43);
    expect(Object.keys(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND).sort()).toEqual(
      builtinKinds
    );
    expect(Object.keys(MASTRA_NODE_MANIFESTS_BY_KIND).sort()).toEqual(mastraKinds);
  });

  it("keeps every id non-empty and unique within its bucket, with declared types and boolean flags", () => {
    for (const entry of SNAPSHOT.kinds as any[]) {
      const inputIds: string[] = entry.inputPorts.map((p: any) => p.id);
      const outputIds: string[] = entry.outputPorts.map((p: any) => p.id);
      const parameterIds: string[] = entry.parameterShape.map((p: any) => p.id);

      expectNonEmptyUniqueIds(inputIds, `${entry.kind}:inputPorts`);
      expectNonEmptyUniqueIds(outputIds, `${entry.kind}:outputPorts`);
      expectNonEmptyUniqueIds(parameterIds, `${entry.kind}:parameterShape`);

      for (const port of [...entry.inputPorts, ...entry.outputPorts]) {
        expect(typeof port.id).toBe("string");
        expect(port.id.length).toBeGreaterThan(0);
        expect(schemaTypes.has(port.type)).toBe(true);
        expect(typeof port.required).toBe("boolean");
      }

      for (const port of entry.inputPorts) {
        expect(typeof port.configurable).toBe("boolean");
        expect(typeof port.defaultInput).toBe("boolean");
      }

      for (const param of entry.parameterShape) {
        expect(typeof param.id).toBe("string");
        expect(param.id.length).toBeGreaterThan(0);
        expect(parameterTypes.has(param.type)).toBe(true);
        expect(typeof param.required).toBe("boolean");
      }
    }
  });
});
