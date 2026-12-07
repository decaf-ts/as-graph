/**
 * @module as-graph/workflows/basic/kind-fixtures
 * @summary Focused per-kind coverage fixtures for the engine-neutral
 * (basic) catalogue (P3-06 / SAA-2810).
 * @description The `basic/` demo workflows exercise a curated subset of the
 * built-in catalogue. This module fills the remaining built-in kinds with one
 * focused, manifest-derived workflow each so every built-in kind has a
 * persisted document a reviewer can open, and the coverage report can assert
 * "every kind has a fixture or a documented stub" without hand-maintaining a
 * list that drifts from the runtime manifests.
 *
 * Fixtures are generated from `GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND`: the
 * workflow boundary ports and edges mirror the kind's declared inputs/outputs,
 * so a manifest change is reflected here automatically (R8 fixture drift).
 *
 * Kinds that need an external service or the host filesystem are still emitted
 * as documents but are marked non-executable with a documented `skipReason`;
 * their executed evidence lives in the loopback integration suites.
 */
import { GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND } from "../../node/manifests";
import type {
  GraphJsonValue,
  GraphNodeManifest,
  GraphPortManifest,
} from "../../shared/graph";
import { document, edge, node, port } from "../builders";
import type { GraphConfigCombo, GraphWorkflowFixture } from "../types";

/** Every engine-neutral built-in kind the runtime catalogue publishes. */
export const ALL_BUILTIN_NODE_KINDS: readonly string[] = Object.keys(
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND
).sort((left, right) => left.localeCompare(right));

/** A documented reason a generated coverage fixture is not executed. */
interface CoverageStub {
  /** Category used in the skip reason. */
  kind: "external-service" | "host-filesystem" | "local-coverage";
  /** Human description of the dependency. */
  detail: string;
}

const EXTERNAL_SERVICE_PATTERNS: ReadonlyArray<{
  pattern: RegExp;
  detail: string;
}> = [
  {
    pattern: /^core\.storage\./,
    detail:
      "an external storage service (SQL database, Redis, RabbitMQ or object store)",
  },
  {
    pattern: /^core\.comms\./,
    detail: "an external messaging provider",
  },
  {
    pattern: /^core\.devops\.(ftp|github|gitlab)$/,
    detail: "an external DevOps service",
  },
  {
    pattern:
      /^core\.io\.(googleSheets|airtable|graphql|microsoftExcel|confluence|jira|googleDocs|microsoftSharePoint|googleCalendar)$/,
    detail: "an external SaaS API",
  },
  {
    pattern: /^core\.trigger\.(rabbitmq|redis|sse|postgres)$/,
    detail: "an external event source",
  },
];

const HOST_FILESYSTEM_KINDS: ReadonlySet<string> = new Set([
  "core.io.readPDF",
  "core.io.readBinaryFile",
  "core.io.readBinaryFiles",
  "core.io.readWriteFile",
  "core.io.writeBinaryFile",
  "core.devops.executeCommand",
]);

/**
 * Classifies a built-in kind into the documented stub category it belongs to.
 *
 * @param kind - The node kind.
 * @returns The documented stub category and reason.
 */
function coverageStubFor(kind: string): CoverageStub {
  const external = EXTERNAL_SERVICE_PATTERNS.find(({ pattern }) =>
    pattern.test(kind)
  );
  if (external) {
    return { kind: "external-service", detail: external.detail };
  }
  if (HOST_FILESYSTEM_KINDS.has(kind)) {
    return { kind: "host-filesystem", detail: "the host filesystem" };
  }
  return {
    kind: "local-coverage",
    detail: "the node-family integration/unit suites",
  };
}

/**
 * Builds the documented skip reason for a generated coverage fixture.
 *
 * @param kind - The node kind.
 * @returns The skip reason written onto the fixture.
 */
function skipReasonFor(kind: string): string {
  const stub = coverageStubFor(kind);
  if (stub.kind === "external-service") {
    return `Coverage fixture only: this kind needs ${stub.detail}. The persisted document keeps the kind visible in the catalogue/UI; executed evidence lives in the loopback integration stubs under tests/integration/graph/nodes.`;
  }
  if (stub.kind === "host-filesystem") {
    return `Coverage fixture only: this kind reads or writes ${stub.detail}. The persisted document keeps the kind visible in the catalogue/UI; executed evidence lives in the node-family integration suites.`;
  }
  return `Coverage fixture only: generated from the node manifest so every built-in kind has a document a reviewer can open; executed evidence lives in ${stub.detail}.`;
}

/**
 * Returns a deterministic, schema-shaped workflow value for one data port.
 *
 * @param portId - The node data input port id.
 * @returns The JSON-safe placeholder value wired onto the port.
 */
function inputValueFor(portId: string): GraphJsonValue {
  if (/^(value|input|input2|payload|data)$/i.test(portId)) {
    return { id: 1, name: "fixture", amount: 10 };
  }
  if (/amount|size|count|topk|topn|iterations|timeout|max|dimension|score|port|code|limit/i.test(portId)) {
    return 1;
  }
  if (/approved|strict|hasdefault|enabled|semantic|secure|ssl|tls|boolean/i.test(portId)) {
    return false;
  }
  if (/documents|chunks|values|tools|skills|scorers|memories|channels|events|cases/i.test(portId)) {
    return [];
  }
  if (/options|filter|schema|structuredoutput|resumeschema|embedding|connection|variables|headers|parameters/i.test(portId)) {
    return {};
  }
  return `${portId}-value`;
}

/**
 * Builds the focused workflow document and execution inputs for one kind.
 *
 * @param manifest - The runtime manifest of the kind.
 * @returns The document, its wired inputs, and whether the node has any ports.
 */
function buildKindDocument(manifest: GraphNodeManifest): {
  document: ReturnType<typeof document>;
  inputs: Record<string, GraphJsonValue>;
  hasPorts: boolean;
} {
  const dataInputs = manifest.inputs.filter(
    (inputPort) => inputPort.configurable !== true
  );
  const outputs = manifest.outputs;
  const parameters: Record<string, GraphJsonValue> = {};
  const operation = manifest.parameters.find(
    (parameter) =>
      parameter.id === "operation" && parameter.defaultValue !== undefined
  );
  if (operation?.defaultValue !== undefined) {
    parameters.operation = operation.defaultValue;
  }

  const inputs: Record<string, GraphJsonValue> = {};
  const workflowInputs = manifest.inputs.map((inputPort) => {
    const id = `in-${inputPort.id}`;
    if (inputPort.configurable !== true) {
      inputs[id] = inputValueFor(inputPort.id);
    } else if (parameters[inputPort.id] !== undefined) {
      inputs[id] = parameters[inputPort.id];
    }
    return port(id, {
      label: `${inputPort.label} (${manifest.kind})`,
      ...(inputPort.schema ? { schema: inputPort.schema } : {}),
      ...(inputPort.required ? { required: true } : {}),
    });
  });
  const workflowOutputs = outputs.map((outputPort) =>
    port(`out-${outputPort.id}`, {
      label: `${outputPort.label} (${manifest.kind})`,
      ...(outputPort.schema ? { schema: outputPort.schema } : {}),
    })
  );

  const slug = manifest.kind.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  const nodeInstance = node("target", manifest.kind, parameters);
  return {
    document: document({
      id: `fixture-kind-${slug}`,
      name: `fixture-kind-${slug}`,
      inputs: workflowInputs,
      outputs: workflowOutputs,
      nodes: [nodeInstance],
      edges: [
        ...dataInputs.map((inputPort: GraphPortManifest) =>
          edge(`e-in-${inputPort.id}`, ["workflow", `in-${inputPort.id}`], [
            "node",
            "target",
            inputPort.id,
          ])
        ),
        ...outputs.map((outputPort) =>
          edge(`e-out-${outputPort.id}`, ["node", "target", outputPort.id], [
            "workflow",
            `out-${outputPort.id}`,
          ])
        ),
      ],
    }),
    inputs,
    hasPorts: manifest.inputs.length > 0 || outputs.length > 0,
  };
}

/**
 * Infers the config-combination coverage a generated fixture demonstrates.
 *
 * @param manifest - The kind's manifest.
 * @param hasParameters - Whether the fixture writes node parameters.
 * @returns The combo list.
 */
function combosFor(
  manifest: GraphNodeManifest,
  hasParameters: boolean
): GraphConfigCombo[] {
  const combos = new Set<GraphConfigCombo>(["defaults"]);
  if (manifest.inputs.some((inputPort) => inputPort.configurable === true)) {
    combos.add("exposed-ports");
  }
  if (manifest.inputs.some((inputPort) => inputPort.configurable !== true)) {
    combos.add("straight-value");
  }
  if (hasParameters) {
    combos.add("user-controlled-properties");
  }
  return [...combos];
}

/**
 * Builds the coverage fixture for one built-in kind.
 *
 * @param manifest - The kind's runtime manifest.
 * @returns The coverage fixture, or `undefined` when the kind has no ports.
 */
export function buildBasicKindFixture(
  manifest: GraphNodeManifest
): GraphWorkflowFixture | undefined {
  const built = buildKindDocument(manifest);
  if (!built.hasPorts) return undefined;
  return {
    id: built.document.id,
    document: built.document,
    kinds: [manifest.kind],
    targetKinds: [manifest.kind],
    combos: combosFor(
      manifest,
      Object.keys(built.document.nodes[0].parameters).length > 0
    ),
    executable: false,
    skipReason: skipReasonFor(manifest.kind),
    inputs: built.inputs,
    expectedOutputs: {},
  };
}

/**
 * Builds the per-kind coverage fixtures for every built-in kind that the
 * supplied set of already-covered kinds does not include.
 *
 * @param covered - Kinds already exercised by the demo workflows.
 * @returns The coverage fixtures, sorted by kind.
 */
export function buildBasicKindFixtures(
  covered: Iterable<string> = []
): GraphWorkflowFixture[] {
  const alreadyCovered = new Set(covered);
  return ALL_BUILTIN_NODE_KINDS.filter((kind) => !alreadyCovered.has(kind))
    .map((kind) => GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind])
    .filter((manifest): manifest is GraphNodeManifest => manifest !== undefined)
    .map(buildBasicKindFixture)
    .filter((fixture): fixture is GraphWorkflowFixture => fixture !== undefined);
}
