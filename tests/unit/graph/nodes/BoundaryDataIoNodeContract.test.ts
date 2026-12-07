/**
 * @module as-graph/tests/unit/graph/nodes/BoundaryDataIoNodeContract.test
 * @summary Per-kind manifest and port contract for the Boundary/Data/IO node
 * kinds (SAA-2829 / P3-02).
 * @description Asserts, for each of the 40 Boundary/Data/IO built-in kinds, that
 * `GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind]` exists, publishes the appendix
 * category, exposes the expected data-in (non-configurable) input ports,
 * configurable input ports, output ports and parameter ids, and stays
 * structurally consistent with the node-class-derived `graphNodeManifest`.
 *
 * Expected shape is taken from the P3-02 audit matrix on SAA-2806, which was
 * generated from `workdocs/state-of-the-art/appendix-node-catalogue.md`. Labels
 * are intentionally not compared: the published catalogue applies the P3-01
 * localization overlay (`withLocalizedValuePorts`) that rewrites `value` port
 * labels, while the node-class manifest keeps the base labels. Only ids,
 * direction and category are contract surface here.
 *
 * Known appendix nuance: `core.data.merge` and `core.data.compareDatasets`
 * declare a second wireable input port `input2`. The appendix `Data in` column
 * lists only the default input (`input`); `input2` is enumerated under
 * `Parameters`. This suite asserts `input2` as a real input port and treats the
 * appendix `Data in` column as the default-input column for those two kinds
 * only (see the dedicated `describe` block at the bottom).
 */
import { describe, it, expect } from "@jest/globals";

import {
  GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../../src/node";
import { graphNodeManifest } from "../../../../src/shared/graph";
import type { GraphPortManifest } from "../../../../src/shared/graph";

interface KindContract {
  kind: string;
  category: "Boundary" | "Data" | "IO";
  /** Non-configurable input ports (`configurable !== true`), in manifest order. */
  dataIn: string[];
  /** Configurable input ports (`configurable === true`), in manifest order. */
  configurable: string[];
  outputs: string[];
  parameters: string[];
}

/**
 * Catalogue-introduced parameters that have no node-class decorator backing.
 * `credentialRef` is merged onto credential-bound kinds by `withCredential` in
 * `src/node/manifests.ts`; the class-derived manifest does not carry it, so it is
 * excluded from the published-vs-class parameter reconciliation while still
 * being asserted against the audit/appendix parameter list below.
 */
const CATALOGUE_ONLY_PARAMETERS = new Set(["credentialRef"]);

const CASES: KindContract[] = [
  {
    kind: "result",
    category: "Boundary",
    dataIn: ["value"],
    configurable: [],
    outputs: [],
    parameters: ["value"],
  },
  {
    kind: "value",
    category: "Boundary",
    dataIn: [],
    configurable: [],
    outputs: ["value"],
    parameters: [],
  },
  {
    kind: "core.data.aggregate",
    category: "Data",
    dataIn: ["value"],
    configurable: [
      "aggregate",
      "fieldsToAggregate",
      "destinationFieldName",
      "include",
      "fieldsToInclude",
      "fieldsToExclude",
      "mergeLists",
      "keepMissing",
      "disableDotNotation",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "aggregate",
      "fieldsToAggregate",
      "destinationFieldName",
      "include",
      "fieldsToInclude",
      "fieldsToExclude",
      "mergeLists",
      "keepMissing",
      "disableDotNotation",
    ],
  },
  {
    kind: "core.data.compareDatasets",
    category: "Data",
    // `input2` is a real second wireable input; the appendix lists it under
    // `Parameters` because `Data in` is default-input-only for this kind.
    dataIn: ["input", "input2"],
    configurable: [
      "fieldsToMatch",
      "resolve",
      "multipleMatches",
      "fuzzyCompare",
      "preferWhenMix",
      "exceptWhenMix",
      "skipFields",
      "disableDotNotation",
    ],
    outputs: ["onlyInA", "same", "different", "onlyInB"],
    parameters: [
      "input",
      "input2",
      "fieldsToMatch",
      "resolve",
      "multipleMatches",
      "fuzzyCompare",
      "preferWhenMix",
      "exceptWhenMix",
      "skipFields",
      "disableDotNotation",
    ],
  },
  {
    kind: "core.data.dataTable",
    category: "Data",
    dataIn: ["value"],
    configurable: [
      "operation",
      "tableName",
      "rowId",
      "rowIdField",
      "row",
      "limit",
    ],
    outputs: ["result", "count"],
    parameters: [
      "value",
      "operation",
      "tableName",
      "rowId",
      "rowIdField",
      "row",
      "limit",
    ],
  },
  {
    kind: "core.data.dateTime",
    category: "Data",
    dataIn: ["value"],
    configurable: ["operation", "format", "amount", "unit"],
    outputs: ["result", "iso", "timestamp"],
    parameters: ["value", "operation", "format", "amount", "unit"],
  },
  {
    kind: "core.data.filter",
    category: "Data",
    dataIn: ["value"],
    configurable: ["condition", "negate"],
    outputs: ["result"],
    parameters: ["value", "condition", "negate"],
  },
  {
    kind: "core.data.itemLists",
    category: "Data",
    dataIn: ["value"],
    configurable: [
      "operation",
      "aggregate",
      "fieldsToAggregate",
      "destinationFieldName",
      "include",
      "fieldsToInclude",
      "fieldsToExclude",
      "mergeLists",
      "keepMissing",
      "maxItems",
      "keep",
      "compareMode",
      "fieldsToCompare",
      "removeOtherFields",
      "sortFields",
      "sortValueType",
      "field",
      "splitOutInclude",
      "destinationField",
      "fieldsToSummarize",
      "fieldsToSplitBy",
      "outputFormat",
      "skipEmptySplitFields",
      "continueIfFieldNotFound",
      "disableDotNotation",
    ],
    outputs: ["result", "discarded"],
    parameters: [
      "value",
      "operation",
      "aggregate",
      "fieldsToAggregate",
      "destinationFieldName",
      "include",
      "fieldsToInclude",
      "fieldsToExclude",
      "mergeLists",
      "keepMissing",
      "maxItems",
      "keep",
      "compareMode",
      "fieldsToCompare",
      "removeOtherFields",
      "sortFields",
      "sortValueType",
      "field",
      "splitOutInclude",
      "destinationField",
      "fieldsToSummarize",
      "fieldsToSplitBy",
      "outputFormat",
      "skipEmptySplitFields",
      "continueIfFieldNotFound",
      "disableDotNotation",
    ],
  },
  {
    kind: "core.data.limit",
    category: "Data",
    dataIn: ["value"],
    configurable: ["maxItems", "keep"],
    outputs: ["result"],
    parameters: ["value", "maxItems", "keep"],
  },
  {
    kind: "core.data.merge",
    category: "Data",
    // `input2` is a real second wireable input; the appendix lists it under
    // `Parameters` because `Data in` is default-input-only for this kind.
    dataIn: ["input", "input2"],
    configurable: ["mode", "combineBy", "joinMode", "joinField", "clashHandling"],
    outputs: ["result"],
    parameters: [
      "input",
      "input2",
      "mode",
      "combineBy",
      "joinMode",
      "joinField",
      "clashHandling",
    ],
  },
  {
    kind: "core.data.removeDuplicates",
    category: "Data",
    dataIn: ["value"],
    configurable: [
      "compareMode",
      "fieldsToCompare",
      "fieldsToExclude",
      "removeOtherFields",
      "disableDotNotation",
    ],
    outputs: ["result", "discarded"],
    parameters: [
      "value",
      "compareMode",
      "fieldsToCompare",
      "fieldsToExclude",
      "removeOtherFields",
      "disableDotNotation",
    ],
  },
  {
    kind: "core.data.renameKeys",
    category: "Data",
    dataIn: ["value"],
    configurable: ["renames", "dotNotation"],
    outputs: ["result"],
    parameters: ["value", "renames", "dotNotation"],
  },
  {
    kind: "core.data.set",
    category: "Data",
    dataIn: ["value"],
    configurable: ["assignments", "includeOtherFields", "dotNotation"],
    outputs: ["result"],
    parameters: ["value", "assignments", "includeOtherFields", "dotNotation"],
  },
  {
    kind: "core.data.sort",
    category: "Data",
    dataIn: ["value"],
    configurable: ["sortFields", "valueType", "dotNotation"],
    outputs: ["result"],
    parameters: ["value", "sortFields", "valueType", "dotNotation"],
  },
  {
    kind: "core.data.splitOut",
    category: "Data",
    dataIn: ["value"],
    configurable: ["field", "include", "destinationField"],
    outputs: ["result"],
    parameters: ["value", "field", "include", "destinationField"],
  },
  {
    kind: "core.data.summarize",
    category: "Data",
    dataIn: ["value"],
    configurable: [
      "fieldsToSummarize",
      "fieldsToSplitBy",
      "outputFormat",
      "skipEmptySplitFields",
      "disableDotNotation",
      "continueIfFieldNotFound",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "fieldsToSummarize",
      "fieldsToSplitBy",
      "outputFormat",
      "skipEmptySplitFields",
      "disableDotNotation",
      "continueIfFieldNotFound",
    ],
  },
  {
    kind: "core.io.airtable",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "baseId",
      "table",
      "recordId",
      "recordFields",
      "typecast",
      "view",
      "filterByFormula",
      "fields",
      "sortField",
      "sortDirection",
      "maxRecords",
      "pageSize",
      "offset",
      "baseUrl",
    ],
    outputs: ["result", "records", "offset"],
    parameters: [
      "value",
      "operation",
      "baseId",
      "table",
      "recordId",
      "recordFields",
      "typecast",
      "view",
      "filterByFormula",
      "fields",
      "sortField",
      "sortDirection",
      "maxRecords",
      "pageSize",
      "offset",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.confluence",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "pageId",
      "spaceKey",
      "title",
      "body",
      "parentId",
      "version",
      "cql",
      "limit",
      "baseUrl",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "operation",
      "pageId",
      "spaceKey",
      "title",
      "body",
      "parentId",
      "version",
      "cql",
      "limit",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.convertToFile",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "sourceProperty",
      "mode",
      "sheetName",
      "fileName",
      "mimeType",
      "delimiter",
      "headerRow",
      "addBOM",
      "format",
      "dataIsBase64",
      "caption",
      "customStyling",
      "capitalize",
    ],
    outputs: ["result", "bytes"],
    parameters: [
      "value",
      "operation",
      "sourceProperty",
      "mode",
      "sheetName",
      "fileName",
      "mimeType",
      "delimiter",
      "headerRow",
      "addBOM",
      "format",
      "dataIsBase64",
      "caption",
      "customStyling",
      "capitalize",
    ],
  },
  {
    kind: "core.io.extractFromFile",
    category: "IO",
    dataIn: ["value"],
    configurable: ["format", "encoding", "delimiter", "headerRow"],
    outputs: ["result", "rows"],
    parameters: ["value", "format", "encoding", "delimiter", "headerRow"],
  },
  {
    kind: "core.io.googleCalendar",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "calendarId",
      "eventId",
      "summary",
      "description",
      "location",
      "start",
      "end",
      "timeZone",
      "attendees",
      "timeMin",
      "timeMax",
      "maxResults",
      "q",
      "singleEvents",
      "baseUrl",
    ],
    outputs: ["result", "eventId"],
    parameters: [
      "value",
      "operation",
      "calendarId",
      "eventId",
      "summary",
      "description",
      "location",
      "start",
      "end",
      "timeZone",
      "attendees",
      "timeMin",
      "timeMax",
      "maxResults",
      "q",
      "singleEvents",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.googleDocs",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "documentId",
      "title",
      "text",
      "findText",
      "replaceText",
      "matchCase",
      "requests",
      "baseUrl",
    ],
    outputs: ["result", "documentId"],
    parameters: [
      "value",
      "operation",
      "documentId",
      "title",
      "text",
      "findText",
      "replaceText",
      "matchCase",
      "requests",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.googleSheets",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "spreadsheetId",
      "range",
      "values",
      "valueInputOption",
      "title",
      "baseUrl",
    ],
    outputs: ["result", "values", "spreadsheetId", "range"],
    parameters: [
      "value",
      "operation",
      "spreadsheetId",
      "range",
      "values",
      "valueInputOption",
      "title",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.graphql",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "endpoint",
      "query",
      "variables",
      "operationName",
    ],
    outputs: ["result", "errors"],
    parameters: [
      "value",
      "operation",
      "endpoint",
      "query",
      "variables",
      "operationName",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.html",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "html",
      "sourceData",
      "dataPropertyName",
      "extractionValues",
      "trimValues",
      "cleanUpText",
      "caption",
      "tableAttributes",
      "headerAttributes",
      "rowAttributes",
      "cellAttributes",
      "customStyling",
      "capitalize",
    ],
    outputs: ["result", "table"],
    parameters: [
      "value",
      "operation",
      "html",
      "sourceData",
      "dataPropertyName",
      "extractionValues",
      "trimValues",
      "cleanUpText",
      "caption",
      "tableAttributes",
      "headerAttributes",
      "rowAttributes",
      "cellAttributes",
      "customStyling",
      "capitalize",
    ],
  },
  {
    kind: "core.io.htmlExtract",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "sourceData",
      "dataPropertyName",
      "extractionValues",
      "trimValues",
      "cleanUpText",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "sourceData",
      "dataPropertyName",
      "extractionValues",
      "trimValues",
      "cleanUpText",
    ],
  },
  {
    kind: "core.io.httpRequest",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "url",
      "method",
      "headers",
      "query",
      "body",
      "responseFormat",
      "fileName",
      "timeoutMs",
      "failOnError",
    ],
    outputs: ["result", "status", "headers"],
    parameters: [
      "value",
      "url",
      "method",
      "headers",
      "query",
      "body",
      "responseFormat",
      "fileName",
      "timeoutMs",
      "failOnError",
    ],
  },
  {
    kind: "core.io.jira",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "projectKey",
      "issueType",
      "summary",
      "description",
      "issueKey",
      "fields",
      "comment",
      "transitionId",
      "jql",
      "maxResults",
      "baseUrl",
    ],
    outputs: ["result", "issueKey"],
    parameters: [
      "value",
      "operation",
      "projectKey",
      "issueType",
      "summary",
      "description",
      "issueKey",
      "fields",
      "comment",
      "transitionId",
      "jql",
      "maxResults",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.markdown",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "mode",
      "markdown",
      "html",
      "destinationKey",
      "headingStyle",
      "hr",
      "bulletMarker",
      "codeBlockFence",
      "emDelimiter",
      "strongDelimiter",
      "linkStyle",
      "ignore",
    ],
    outputs: ["result", "content"],
    parameters: [
      "value",
      "mode",
      "markdown",
      "html",
      "destinationKey",
      "headingStyle",
      "hr",
      "bulletMarker",
      "codeBlockFence",
      "emDelimiter",
      "strongDelimiter",
      "linkStyle",
      "ignore",
    ],
  },
  {
    kind: "core.io.microsoftExcel",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "itemId",
      "driveId",
      "worksheet",
      "range",
      "values",
      "tableId",
      "baseUrl",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "operation",
      "itemId",
      "driveId",
      "worksheet",
      "range",
      "values",
      "tableId",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.microsoftSharePoint",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "siteId",
      "listId",
      "itemId",
      "search",
      "top",
      "filter",
      "fields",
      "baseUrl",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "operation",
      "siteId",
      "listId",
      "itemId",
      "search",
      "top",
      "filter",
      "fields",
      "baseUrl",
      "credentialRef",
    ],
  },
  {
    kind: "core.io.readBinaryFile",
    category: "IO",
    dataIn: ["value"],
    configurable: ["filePath", "path"],
    outputs: ["result", "fileName", "mimeType", "bytes"],
    parameters: ["value", "filePath", "path"],
  },
  {
    kind: "core.io.readBinaryFiles",
    category: "IO",
    dataIn: ["value"],
    configurable: ["fileSelector", "pattern"],
    outputs: ["result", "files", "bytes"],
    parameters: ["value", "fileSelector", "pattern"],
  },
  {
    kind: "core.io.readPDF",
    category: "IO",
    dataIn: ["value"],
    configurable: ["encoding", "password"],
    outputs: ["result", "pages"],
    parameters: ["value", "encoding", "password"],
  },
  {
    kind: "core.io.readWriteFile",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "path",
      "encoding",
      "content",
      "append",
      "createDirectories",
    ],
    outputs: ["result", "bytes"],
    parameters: [
      "value",
      "operation",
      "path",
      "encoding",
      "content",
      "append",
      "createDirectories",
    ],
  },
  {
    kind: "core.io.respondToWebhook",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "respondWith",
      "responseCode",
      "responseHeaders",
      "responseBody",
    ],
    outputs: ["response", "delivered"],
    parameters: [
      "value",
      "respondWith",
      "responseCode",
      "responseHeaders",
      "responseBody",
    ],
  },
  {
    kind: "core.io.spreadsheetFile",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "operation",
      "format",
      "delimiter",
      "content",
      "rows",
      "header",
      "sheetName",
      "fileName",
      "hasHeader",
    ],
    outputs: ["result", "rows", "header", "bytes"],
    parameters: [
      "value",
      "operation",
      "format",
      "delimiter",
      "content",
      "rows",
      "header",
      "sheetName",
      "fileName",
      "hasHeader",
    ],
  },
  {
    kind: "core.io.writeBinaryFile",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "fileName",
      "path",
      "dataPropertyName",
      "encoding",
      "append",
      "createDirectories",
    ],
    outputs: ["result", "bytes"],
    parameters: [
      "value",
      "fileName",
      "path",
      "dataPropertyName",
      "encoding",
      "append",
      "createDirectories",
    ],
  },
  {
    kind: "core.io.compression",
    category: "IO",
    dataIn: ["value", "files"],
    configurable: [
      "operation",
      "format",
      "fileName",
      "entry",
      "level",
      "encoding",
    ],
    outputs: ["result", "fileName", "mimeType", "bytes", "entries"],
    parameters: [
      "value",
      "files",
      "operation",
      "format",
      "fileName",
      "entry",
      "level",
      "encoding",
    ],
  },
  {
    kind: "core.io.xml",
    category: "IO",
    dataIn: ["value"],
    configurable: [
      "mode",
      "dataPropertyName",
      "destinationField",
      "attrkey",
      "charkey",
      "explicitArray",
      "explicitRoot",
      "ignoreAttrs",
      "mergeAttrs",
      "normalize",
      "normalizeTags",
      "trim",
      "cdata",
      "headless",
      "rootName",
      "allowSurrogateChars",
    ],
    outputs: ["result"],
    parameters: [
      "value",
      "mode",
      "dataPropertyName",
      "destinationField",
      "attrkey",
      "charkey",
      "explicitArray",
      "explicitRoot",
      "ignoreAttrs",
      "mergeAttrs",
      "normalize",
      "normalizeTags",
      "trim",
      "cdata",
      "headless",
      "rootName",
      "allowSurrogateChars",
    ],
  },
];

const ids = (ports: GraphPortManifest[]): string[] => ports.map((port) => port.id);

const dataInPorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.configurable !== true);

const configurablePorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter((port) => port.configurable === true);

/**
 * Projection used for published-vs-class structural comparison: the fields that
 * form the port contract. `label` is deliberately excluded because the
 * `withLocalizedValuePorts` overlay rewrites it on the published catalogue.
 */
const portShape = (port: GraphPortManifest) => ({
  id: port.id,
  direction: port.direction,
  configurable: port.configurable === true,
  hidden: port.hidden === true,
});

describe("Boundary/Data/IO per-kind manifest/port contract (SAA-2829)", () => {
  it("covers exactly the 40 scoped kinds (2 Boundary, 14 Data, 24 IO)", () => {
    expect(CASES).toHaveLength(40);
    expect(new Set(CASES.map((entry) => entry.kind)).size).toBe(CASES.length);
    expect(CASES.filter((entry) => entry.category === "Boundary")).toHaveLength(2);
    expect(CASES.filter((entry) => entry.category === "Data")).toHaveLength(14);
    expect(CASES.filter((entry) => entry.category === "IO")).toHaveLength(24);
  });

  it.each(CASES)("publishes $kind in the built-in manifest map", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(entry.kind);
    expect(GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[entry.kind]).toBeDefined();
  });

  it.each(CASES)("publishes the $category display category for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.display.category).toBe(entry.category);
  });

  it.each(CASES)("publishes the data-in input ports for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    const dataIn = dataInPorts(manifest.inputs);
    expect(dataIn.every((port) => port.direction === "input")).toBe(true);
    expect(ids(dataIn)).toEqual(entry.dataIn);
  });

  it.each(CASES)("publishes the configurable input ports for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    const configurable = configurablePorts(manifest.inputs);
    expect(configurable.every((port) => port.direction === "input")).toBe(true);
    expect(ids(configurable)).toEqual(entry.configurable);
  });

  it.each(CASES)("publishes the output ports for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.outputs.every((port) => port.direction === "output")).toBe(true);
    expect(ids(manifest.outputs)).toEqual(entry.outputs);
  });

  it.each(CASES)("publishes the parameter ids for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.parameters.map((parameter) => parameter.id)).toEqual(
      entry.parameters
    );
  });

  it.each(CASES)(
    "stays structurally consistent with graphNodeManifest for $kind",
    (entry) => {
      const published = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
      const nodeClass = GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[entry.kind];
      const derived = graphNodeManifest(nodeClass);

      expect(derived.kind).toBe(entry.kind);
      expect(derived.display.category).toBe(published.display.category);

      expect(derived.inputs.map(portShape)).toEqual(
        published.inputs.map(portShape)
      );
      expect(derived.outputs.map(portShape)).toEqual(
        published.outputs.map(portShape)
      );

      // Catalogue-only parameters (`credentialRef`) are merged by the built-in
      // assembly and are not class-derived, so reconcile without them.
      const derivedParameterIds = derived.parameters.map(
        (parameter) => parameter.id
      );
      const publishedParameterIds = published.parameters
        .map((parameter) => parameter.id)
        .filter((id) => !CATALOGUE_ONLY_PARAMETERS.has(id));
      expect(derivedParameterIds).toEqual(publishedParameterIds);
    }
  );
});

describe("Boundary/Data/IO two-input appendix nuance", () => {
  const TWO_INPUT_KINDS = ["core.data.merge", "core.data.compareDatasets"];

  it.each(TWO_INPUT_KINDS)(
    "declares %s `input2` as a wireable input port and a parameter",
    (kind) => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      const input2 = manifest.inputs.find((port) => port.id === "input2");

      // `input2` must be a real, non-configurable (wireable) input port even
      // though the appendix `Data in` column only lists the default `input`.
      expect(input2).toBeDefined();
      expect(input2?.direction).toBe("input");
      expect(input2?.configurable).not.toBe(true);
      expect(manifest.parameters.some((parameter) => parameter.id === "input2")).toBe(
        true
      );

      // The appendix `Data in` column is the default-input column for these
      // kinds: the first data-in port is `input`, with `input2` second.
      expect(dataInPorts(manifest.inputs)[0]?.id).toBe("input");
      expect(ids(dataInPorts(manifest.inputs))).toEqual(["input", "input2"]);
    }
  );
});
