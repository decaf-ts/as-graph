/**
 * @module as-graph/tests/unit/graph/nodes/CompressionTriggerCatalogueContract.test
 * @summary P4-03 catalogue contract for the five new built-in kinds:
 * `core.io.compression`, `core.trigger.{imap,rss,ical,file}`.
 * @description Pins presence in both the manifest and class maps, the
 * IO/Trigger category split, the `binaryStream`/`trigger` capabilities, the
 * migrated `value` port labels, i18n resolution and fixture coverage.
 */
import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../../src/node";
import { graphNodeMetadataOf } from "../../../../src/shared/graph";
import { basicKindFixturesByKind } from "../../../../src/workflows";

const EN: unknown = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../assets/i18n/en.json"), "utf8")
);

function resolveLocaleKey(tree: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, segment) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return undefined;
    }
    return (node as Record<string, unknown>)[segment];
  }, tree);
}

const KINDS: Array<{ kind: string; category: "IO" | "Trigger" }> = [
  { kind: "core.io.compression", category: "IO" },
  { kind: "core.trigger.imap", category: "Trigger" },
  { kind: "core.trigger.rss", category: "Trigger" },
  { kind: "core.trigger.ical", category: "Trigger" },
  { kind: "core.trigger.file", category: "Trigger" },
];

const I18N_NAMESPACES: Record<string, string> = {
  "core.io.compression": "io.compression",
  "core.trigger.imap": "trigger.imap",
  "core.trigger.rss": "trigger.rss",
  "core.trigger.ical": "trigger.ical",
  "core.trigger.file": "trigger.file",
};

const PRIMARY_OUTPUT: Record<string, string> = {
  "core.io.compression": "result",
  "core.trigger.imap": "payload",
  "core.trigger.rss": "payload",
  "core.trigger.ical": "payload",
  "core.trigger.file": "payload",
};

describe("P4-03 catalogue contract", () => {
  it.each(KINDS)("registers $kind as a manifest and a class", ({ kind }) => {
    expect(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind]).toBeDefined();
    expect(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind].kind).toBe(kind);
    expect(GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[kind]).toBeDefined();
  });

  it.each(KINDS)("publishes $kind as $category", ({ kind, category }) => {
    expect(GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind].display.category).toBe(
      category
    );
  });

  it("declares binaryStream on the compression node and trigger on each trigger", () => {
    const compressionClass = GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND["core.io.compression"];
    const declared = (graphNodeMetadataOf(compressionClass) as {
      capabilities?: string[];
    }).capabilities;
    expect(declared).toContain("binaryStream");

    for (const { kind, category } of KINDS) {
      if (category !== "Trigger") continue;
      expect(
        GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind].capabilities
      ).toContain("trigger");
    }
  });

  it("localizes every new kind's `value` port (no bare `value` label)", () => {
    for (const { kind } of KINDS) {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      const valuePort = manifest.inputs.find((port) => port.id === "value");
      expect(valuePort).toBeDefined();
      expect(valuePort?.label).not.toBe("value");
    }
  });

  it("resolves the name, description, field and port i18n keys", () => {
    for (const { kind } of KINDS) {
      const ns = I18N_NAMESPACES[kind];
      const keys = [
        `graph.node.${ns}.name`,
        `graph.node.${ns}.description`,
        `graph.node.${ns}.ports.input.value.label`,
        `graph.node.${ns}.ports.output.${PRIMARY_OUTPUT[kind]}.label`,
      ];
      for (const key of keys) {
        expect({ key, value: resolveLocaleKey(EN, key) }).toEqual({
          key,
          value: expect.any(String),
        });
      }
    }
  });

  it("is covered by the central basic fixture registry", () => {
    for (const { kind } of KINDS) {
      expect(basicKindFixturesByKind[kind]).toBeDefined();
    }
  });
});
