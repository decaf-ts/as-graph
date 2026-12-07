/**
 * @module as-graph/tests/unit/graph/CatalogueI18nCoverage.test
 * @summary Catalogue/i18n coverage snapshot across the engine-neutral and
 * Mastra-owned node manifests (06-findings F7/§2.5).
 * @description Asserts, over both published manifest sets, that no data port
 * leaks a bare lower-case `value` label, every `graph.*` locale key used by a
 * manifest resolves in `assets/i18n/en.json`, and the structural/alias/
 * credential/log metadata hints are present and differentiated.
 */
import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  GRAPH_BUILT_IN_NODE_MANIFESTS,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../src/node";
import { MASTRA_NODE_MANIFESTS } from "../../../src/mastra/nodes";

const EN: unknown = JSON.parse(
  readFileSync(resolve(__dirname, "../../../assets/i18n/en.json"), "utf8")
);

/** Resolves a dotted locale key against the parsed locale tree. */
function resolveLocaleKey(tree: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, segment) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return undefined;
    }
    return (node as Record<string, unknown>)[segment];
  }, tree);
}

/** Collects every string in a manifest value that looks like a locale key. */
function localeKeysUsedBy(value: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (typeof node === "string") {
      if (node.startsWith("graph.")) found.add(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node && typeof node === "object") {
      Object.values(node as Record<string, unknown>).forEach(walk);
    }
  };
  walk(value);
  return [...found];
}

const MANIFEST_SETS: Array<{
  label: string;
  manifests: typeof GRAPH_BUILT_IN_NODE_MANIFESTS;
}> = [
  { label: "built-in", manifests: GRAPH_BUILT_IN_NODE_MANIFESTS },
  { label: "mastra", manifests: MASTRA_NODE_MANIFESTS },
];

describe("catalogue/i18n coverage snapshot", () => {
  it.each(MANIFEST_SETS)(
    "$label: has no bare lower-case `value` data-port label (F7)",
    ({ manifests }) => {
      const violations = manifests.flatMap((manifest) =>
        [...manifest.inputs, ...manifest.outputs]
          .filter((port) => port.id === "value" && port.label === "value")
          .map((port) => `${manifest.kind}:${port.direction}:${port.id}`)
      );
      expect(violations).toEqual([]);
    }
  );

  it.each(MANIFEST_SETS)(
    "$label: every graph.* locale key used by a manifest resolves in en.json",
    ({ manifests }) => {
      const missing = manifests.flatMap((manifest) =>
        localeKeysUsedBy(manifest)
          .filter((key) => resolveLocaleKey(EN, key) === undefined)
          .map((key) => `${manifest.kind} -> ${key}`)
      );
      expect(missing).toEqual([]);
    }
  );

  it("marks the eight config-only structural kinds", () => {
    const structuralKinds = [
      "core.trigger.error",
      "core.trigger.webhook",
      "core.trigger.schedule",
      "core.trigger.form",
      "core.flow.switch",
      "core.loop.foreach",
      "core.loop.while",
      "core.loop.until",
    ];
    expect(structuralKinds).toHaveLength(8);

    for (const kind of structuralKinds) {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      expect(manifest).toBeDefined();
      expect({ kind, structuralConfig: manifest.metadata?.structuralConfig }).toEqual({
        kind,
        structuralConfig: true,
      });
    }
  });

  it("aliases the AWS S3 kind to core.storage.s3", () => {
    const awsS3 = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.storage.awsS3"];
    expect(awsS3).toBeDefined();
    expect(awsS3.metadata?.aliasOf).toBe("core.storage.s3");
    expect(awsS3.kind).toBe("core.storage.awsS3");
  });

  it("marks credentialRef parameters as parameter-only (not a port)", () => {
    const representative =
      GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.storage.postgres"];
    const credentialRef = representative.parameters.find(
      (parameter) => parameter.id === "credentialRef"
    );
    expect(credentialRef).toBeDefined();
    expect(credentialRef?.type).toBe("credential");
    expect(credentialRef?.metadata?.notAPort).toBe(true);
  });

  it("differentiates the flow-log and utility-log kinds", () => {
    const flowLog = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.flow.log"];
    const utilityLog =
      GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.utility.log"];

    expect(flowLog.metadata?.logRole).toBe("flow");
    expect(utilityLog.metadata?.logRole).toBe("utility");
    expect(flowLog.metadata?.logRole).not.toBe(utilityLog.metadata?.logRole);

    expect(flowLog.display.name).not.toBe(utilityLog.display.name);
    expect(flowLog.display.description).not.toBe(utilityLog.display.description);

    const flowName = resolveLocaleKey(EN, flowLog.display.name);
    const utilityName = resolveLocaleKey(EN, utilityLog.display.name);
    expect(typeof flowName).toBe("string");
    expect(typeof utilityName).toBe("string");
    expect(flowName).not.toBe(utilityName);
  });
});
