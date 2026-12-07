/**
 * @module as-graph/tests/unit/graph/nodes/StorageTriggersCommsDevopsNodeContract.test
 * @summary Per-kind manifest and port contract for the Storage/Trigger/Comms/
 * DevOps node kinds (SAA-2834 / P3-04).
 * @description Asserts, for each of the 36 Storage/Trigger/Comms/DevOps built-in
 * kinds (9 Storage, 13 Trigger, 8 Comms, 6 DevOps), that
 * `GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind]` exists, stays consistent with
 * `GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[kind]`, publishes the appendix category,
 * exposes the expected default data-in input port (`metadata.defaultInput`),
 * configurable input ports, output ports, parameter ids (including the
 * credential-bearing `credentialRef`), declares the expected credential type,
 * and stays structurally consistent with the node-class-derived
 * `graphNodeManifest`.
 *
 * Expected shape is taken from
 * `workdocs/state-of-the-art/appendix-node-catalogue.md` (rows 42-49 comms,
 * 64-69 devops, 102-110 storage and 111-123 triggers), which was generated from
 * the runtime manifest dump. The expected values are kept as an explicit
 * literal table below rather than parsed from the workdoc at runtime, so a
 * catalogue regression fails the suite instead of silently updating the
 * expectation.
 *
 * Labels are intentionally not compared: the published catalogue applies the
 * P3-01 localization overlay (`withLocalizedValuePorts`) that rewrites `value`
 * port labels, while the node-class manifest keeps the base labels. Only ids,
 * direction, category and the default-input flag are contract surface here.
 *
 * Credential references (`credentialRef`) are a parameter, never a port: the
 * built-in assembly merges them and the credential requirement onto each
 * credential-bound kind via `withCredential`, so they are excluded from the
 * published-vs-class parameter reconciliation while still being asserted
 * against the appendix parameter list.
 */
import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND,
  GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND,
} from "../../../../src/node";
import { graphNodeManifest } from "../../../../src/shared/graph";
import type { GraphNodeManifest, GraphPortManifest } from "../../../../src/shared/graph";

const EN = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../assets/i18n/en.json"), "utf8")
);

/** Resolves a dotted `graph.*` locale key against the English catalogue. */
function resolveLocale(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((node, segment) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) {
        return undefined;
      }
      return (node as Record<string, unknown>)[segment];
    }, EN);
}

interface KindContract {
  kind: string;
  category: "Storage" | "Trigger" | "Comms" | "DevOps";
  /** Default data-in input ports (`metadata.defaultInput === true`). */
  dataIn: string[];
  /** Configurable input ports (`configurable === true`), in manifest order. */
  configurable: string[];
  outputs: string[];
  parameters: string[];
  /** Credential type the kind declares, when it is credential-bound. */
  credential?: string;
}

/**
 * Catalogue-introduced parameters that have no node-class decorator backing.
 * `credentialRef` is merged onto credential-bound kinds by `withCredential` in
 * `src/node/manifests.ts`; the class-derived manifest does not carry it, so it is
 * excluded from the published-vs-class parameter reconciliation while still
 * being asserted against the appendix parameter list below.
 */
const CATALOGUE_ONLY_PARAMETERS = new Set(["credentialRef"]);

const CASES: KindContract[] = [
  // Storage
  {
    kind: "core.storage.s3",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "bucket", "sourceId", "region", "endpoint", "forcePathStyle"],
    outputs: ["result", "value", "contentLength", "contentType"],
    parameters: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "value", "bucket", "sourceId", "region", "endpoint", "forcePathStyle", "credentialRef"],
    credential: "s3",
  },
  {
    kind: "core.storage.awsS3",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "bucket", "sourceId", "region", "endpoint", "forcePathStyle"],
    outputs: ["result", "value", "contentLength", "contentType"],
    parameters: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "value", "bucket", "sourceId", "region", "endpoint", "forcePathStyle", "credentialRef"],
    credential: "s3",
  },
  {
    kind: "core.storage.googleCloudStorage",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "bucket", "sourceId", "projectId", "apiEndpoint"],
    outputs: ["result", "value", "contentLength", "contentType"],
    parameters: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "value", "bucket", "sourceId", "projectId", "apiEndpoint", "credentialRef"],
    credential: "gcs",
  },
  {
    kind: "core.storage.azureStorage",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "container", "sourceId", "accountName", "endpoint"],
    outputs: ["result", "value", "contentLength", "contentType"],
    parameters: ["operation", "key", "targetKey", "content", "contentType", "encoding", "metadataValues", "prefix", "cursor", "limit", "urlOperation", "expiresInSeconds", "value", "container", "sourceId", "accountName", "endpoint", "credentialRef"],
    credential: "azure-blob",
  },
  {
    kind: "core.storage.postgres",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters"],
    outputs: ["result", "rows", "rowCount"],
    parameters: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters", "value", "credentialRef"],
    credential: "postgres",
  },
  {
    kind: "core.storage.mySql",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters"],
    outputs: ["result", "rows", "rowCount"],
    parameters: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters", "value", "credentialRef"],
    credential: "mysql",
  },
  {
    kind: "core.storage.microsoftSql",
    category: "Storage",
    dataIn: ["value"],
    configurable: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters"],
    outputs: ["result", "rows", "rowCount"],
    parameters: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "sql", "parameters", "value", "credentialRef"],
    credential: "mssql",
  },
  {
    kind: "core.storage.redis",
    category: "Storage",
    dataIn: [],
    configurable: ["operation", "host", "port", "username", "database", "tls", "prefix", "key", "value", "ttlSeconds", "pattern", "channel", "section"],
    outputs: ["result", "value", "count"],
    parameters: ["operation", "host", "port", "username", "database", "tls", "prefix", "key", "value", "ttlSeconds", "pattern", "channel", "section", "credentialRef"],
    credential: "redis",
  },
  {
    kind: "core.storage.rabbitmq",
    category: "Storage",
    dataIn: [],
    configurable: ["mode", "queue", "exchange", "exchangeType", "routingKey", "host", "port", "username", "vhost", "ssl", "value"],
    outputs: ["result", "target"],
    parameters: ["mode", "queue", "exchange", "exchangeType", "routingKey", "host", "port", "username", "vhost", "ssl", "value", "credentialRef"],
    credential: "rabbitmq",
  },
  // Trigger
  {
    kind: "core.trigger.chat",
    category: "Trigger",
    dataIn: [],
    configurable: [],
    outputs: ["message", "sessionId", "userId"],
    parameters: [],
  },
  {
    kind: "core.trigger.error",
    category: "Trigger",
    dataIn: ["payload"],
    configurable: [],
    outputs: ["payload", "execution", "workflow", "error"],
    parameters: ["payload"],
  },
  {
    kind: "core.trigger.event",
    category: "Trigger",
    dataIn: [],
    configurable: [],
    outputs: ["payload"],
    parameters: [],
  },
  {
    kind: "core.trigger.executeWorkflow",
    category: "Trigger",
    dataIn: ["payload"],
    configurable: ["schema"],
    outputs: ["result"],
    parameters: ["payload", "schema"],
  },
  {
    kind: "core.trigger.form",
    category: "Trigger",
    dataIn: ["schema"],
    configurable: [],
    outputs: ["payload"],
    parameters: ["schema"],
  },
  {
    kind: "core.trigger.manual",
    category: "Trigger",
    dataIn: [],
    configurable: [],
    outputs: ["payload"],
    parameters: [],
  },
  {
    kind: "core.trigger.postgres",
    category: "Trigger",
    dataIn: ["channel"],
    configurable: ["host", "port", "database", "username", "ssl", "acceptSelfSigned", "jsonParseBody", "timeoutMs"],
    outputs: ["payload", "message", "channel"],
    parameters: ["host", "port", "database", "username", "channel", "ssl", "acceptSelfSigned", "jsonParseBody", "timeoutMs", "credentialRef"],
    credential: "postgres",
  },
  {
    kind: "core.trigger.rabbitmq",
    category: "Trigger",
    dataIn: ["queue"],
    configurable: ["exchange", "exchangeType", "routingKey", "host", "port", "username", "vhost", "ssl", "jsonParseBody", "timeoutMs"],
    outputs: ["payload", "message", "queue", "properties"],
    parameters: ["queue", "exchange", "exchangeType", "routingKey", "host", "port", "username", "vhost", "ssl", "jsonParseBody", "timeoutMs", "credentialRef"],
    credential: "rabbitmq",
  },
  {
    kind: "core.trigger.redis",
    category: "Trigger",
    dataIn: ["channels"],
    configurable: ["host", "port", "username", "database", "tls", "prefix", "jsonParseBody", "timeoutMs"],
    outputs: ["payload", "message", "channel"],
    parameters: ["channels", "host", "port", "username", "database", "tls", "prefix", "jsonParseBody", "timeoutMs", "credentialRef"],
    credential: "redis",
  },
  {
    kind: "core.trigger.schedule",
    category: "Trigger",
    dataIn: ["cron"],
    configurable: [],
    outputs: ["payload"],
    parameters: ["cron"],
  },
  {
    kind: "core.trigger.sse",
    category: "Trigger",
    dataIn: ["url"],
    configurable: ["jsonParseBody", "timeoutMs"],
    outputs: ["payload", "message", "event", "id"],
    parameters: ["url", "jsonParseBody", "timeoutMs", "credentialRef"],
    credential: "token",
  },
  {
    kind: "core.trigger.webhook",
    category: "Trigger",
    dataIn: ["schema"],
    configurable: [],
    outputs: ["payload"],
    parameters: ["schema"],
  },
  {
    kind: "core.trigger.workflow",
    category: "Trigger",
    dataIn: ["event"],
    configurable: ["events"],
    outputs: ["payload", "event", "timestamp", "workflowId"],
    parameters: ["events", "event", "payload", "timestamp", "workflowId"],
  },
  // Comms
  {
    kind: "core.comms.discord",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "channelId", "guildId", "messageId", "content", "embeds", "tts", "name", "channelType", "topic", "parentId", "emoji", "limit", "before", "baseUrl"],
    outputs: ["result", "channelId", "messageId"],
    parameters: ["value", "operation", "channelId", "guildId", "messageId", "content", "embeds", "tts", "name", "channelType", "topic", "parentId", "emoji", "limit", "before", "baseUrl", "credentialRef"],
    credential: "discord",
  },
  {
    kind: "core.comms.emailSend",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "provider", "host", "port", "secure", "username", "from", "to", "cc", "bcc", "subject", "text", "html", "replyTo", "mailbox", "limit", "since", "subjectFilter", "graphBaseUrl", "baseUrl"],
    outputs: ["result", "messageId"],
    parameters: ["value", "operation", "provider", "host", "port", "secure", "username", "from", "to", "cc", "bcc", "subject", "text", "html", "replyTo", "mailbox", "limit", "since", "subjectFilter", "graphBaseUrl", "baseUrl", "credentialRef"],
    credential: "email",
  },
  {
    kind: "core.comms.gmail",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "userId", "from", "to", "cc", "bcc", "subject", "text", "html", "replyTo", "query", "maxResults", "pageToken", "labelIds", "messageId", "format", "baseUrl"],
    outputs: ["result", "id"],
    parameters: ["value", "operation", "userId", "from", "to", "cc", "bcc", "subject", "text", "html", "replyTo", "query", "maxResults", "pageToken", "labelIds", "messageId", "format", "baseUrl", "credentialRef"],
    credential: "gmail",
  },
  {
    kind: "core.comms.microsoftOutlook",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "to", "cc", "bcc", "subject", "body", "contentType", "saveToSentItems", "folderId", "messageId", "eventId", "start", "end", "timeZone", "location", "attendees", "top", "filter", "search", "baseUrl"],
    outputs: ["result", "messageId", "eventId"],
    parameters: ["value", "operation", "to", "cc", "bcc", "subject", "body", "contentType", "saveToSentItems", "folderId", "messageId", "eventId", "start", "end", "timeZone", "location", "attendees", "top", "filter", "search", "baseUrl", "credentialRef"],
    credential: "microsoft-outlook",
  },
  {
    kind: "core.comms.slack",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "channel", "text", "blocks", "threadTs", "limit", "cursor", "types", "userId", "baseUrl", "excludeArchived", "replyBroadcast", "unfurlLinks", "unfurlMedia"],
    outputs: ["result", "channel", "ts"],
    parameters: ["value", "operation", "channel", "text", "blocks", "threadTs", "limit", "cursor", "types", "userId", "baseUrl", "excludeArchived", "replyBroadcast", "unfurlLinks", "unfurlMedia", "credentialRef"],
    credential: "slack",
  },
  {
    kind: "core.comms.teams",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "text", "title", "markdown", "teamId", "channelId", "content", "contentType", "limit", "baseUrl"],
    outputs: ["result"],
    parameters: ["value", "operation", "text", "title", "markdown", "teamId", "channelId", "content", "contentType", "limit", "baseUrl", "credentialRef"],
    credential: "teams",
  },
  {
    kind: "core.comms.telegram",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "chatId", "text", "parseMode", "disableNotification", "disablePreview", "replyToMessageId", "messageThreadId", "offset", "limit", "timeoutSeconds", "action", "baseUrl"],
    outputs: ["result", "messageId"],
    parameters: ["value", "operation", "chatId", "text", "parseMode", "disableNotification", "disablePreview", "replyToMessageId", "messageThreadId", "offset", "limit", "timeoutSeconds", "action", "baseUrl", "credentialRef"],
    credential: "telegram",
  },
  {
    kind: "core.comms.whatsApp",
    category: "Comms",
    dataIn: ["value"],
    configurable: ["operation", "phoneNumberId", "to", "text", "previewUrl", "templateName", "languageCode", "components", "mediaType", "mediaId", "mediaUrl", "caption", "filename", "messageId", "baseUrl"],
    outputs: ["result", "messageId"],
    parameters: ["value", "operation", "phoneNumberId", "to", "text", "previewUrl", "templateName", "languageCode", "components", "mediaType", "mediaId", "mediaUrl", "caption", "filename", "messageId", "baseUrl", "credentialRef"],
    credential: "whatsapp",
  },
  // DevOps
  {
    kind: "core.devops.crypto",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "algorithm", "encoding", "payload", "encryptedData", "salt", "publicKey", "signature", "keyType", "modulusLength", "namedCurve"],
    outputs: ["result", "encodings"],
    parameters: ["operation", "algorithm", "encoding", "value", "payload", "encryptedData", "salt", "publicKey", "signature", "keyType", "modulusLength", "namedCurve", "credentialRef"],
    credential: "crypto",
  },
  {
    kind: "core.devops.executeCommand",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["command", "cwd", "shell", "timeoutMs", "failOnError"],
    outputs: ["result", "stdout", "stderr", "exitCode"],
    parameters: ["value", "command", "cwd", "shell", "timeoutMs", "failOnError"],
  },
  {
    kind: "core.devops.ftp",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "host", "port", "username", "sourceId", "remotePath", "path", "encoding"],
    outputs: ["result", "content", "size"],
    parameters: ["value", "operation", "host", "port", "username", "sourceId", "remotePath", "path", "encoding", "credentialRef"],
    credential: "sftp",
  },
  {
    kind: "core.devops.github",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "owner", "repo", "number", "title", "body", "labels", "assignees", "state", "limit", "page", "baseUrl"],
    outputs: ["result", "number", "url"],
    parameters: ["value", "operation", "owner", "repo", "number", "title", "body", "labels", "assignees", "state", "limit", "page", "baseUrl", "credentialRef"],
    credential: "github",
  },
  {
    kind: "core.devops.gitlab",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "projectId", "iid", "title", "body", "labels", "assigneeIds", "state", "search", "limit", "page", "baseUrl"],
    outputs: ["result", "iid", "url"],
    parameters: ["value", "operation", "projectId", "iid", "title", "body", "labels", "assigneeIds", "state", "search", "limit", "page", "baseUrl", "credentialRef"],
    credential: "gitlab",
  },
  {
    kind: "core.devops.totp",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "digits", "period", "algorithm", "token", "window", "issuer", "account", "secretLength"],
    outputs: ["result", "token", "valid", "secret", "otpauthUrl", "period", "remaining"],
    parameters: ["value", "operation", "digits", "period", "algorithm", "token", "window", "issuer", "account", "secretLength", "credentialRef"],
    credential: "totp",
  },
  {
    kind: "core.devops.ssh",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "host", "port", "username", "command", "cwd", "timeoutMs", "maxOutputBytes", "env", "hostFingerprint"],
    outputs: ["result", "stdout", "stderr", "exitCode"],
    parameters: ["value", "operation", "host", "port", "username", "command", "cwd", "timeoutMs", "maxOutputBytes", "env", "hostFingerprint", "credentialRef"],
    credential: "ssh",
  },
  {
    kind: "core.devops.git",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "directory", "url", "remote", "branch", "ref", "files", "message", "author", "allowEmpty", "setUpstream", "rebase", "create", "all", "limit", "initialBranch", "depth", "env"],
    outputs: ["result", "stdout", "stderr", "branch", "changes", "commits", "commit"],
    parameters: ["value", "operation", "directory", "url", "remote", "branch", "ref", "files", "message", "author", "allowEmpty", "setUpstream", "rebase", "create", "all", "limit", "initialBranch", "depth", "env", "credentialRef"],
    credential: "git",
  },
  {
    kind: "core.devops.jwt",
    category: "DevOps",
    dataIn: ["value"],
    configurable: ["operation", "token", "claims", "expiry", "verifyUrl", "clockToleranceSeconds"],
    outputs: ["result", "token", "payload"],
    parameters: ["operation", "value", "token", "claims", "expiry", "verifyUrl", "clockToleranceSeconds", "credentialRef"],
    credential: "jwt",
  },
];

const ids = (ports: GraphPortManifest[]): string[] => ports.map((port) => port.id);

const defaultInputPorts = (ports: GraphPortManifest[]): GraphPortManifest[] =>
  ports.filter(
    (port) =>
      port.direction === "input" && port.metadata?.["defaultInput"] === true
  );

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
  defaultInput: port.metadata?.["defaultInput"] === true,
  hidden: port.hidden === true,
});

describe("Storage/Trigger/Comms/DevOps per-kind manifest/port contract (SAA-2834)", () => {
  it("covers exactly the 39 scoped kinds (9 Storage, 13 Trigger, 8 Comms, 9 DevOps)", () => {
    expect(CASES).toHaveLength(39);
    expect(new Set(CASES.map((entry) => entry.kind)).size).toBe(CASES.length);
    expect(CASES.filter((entry) => entry.category === "Storage")).toHaveLength(9);
    expect(CASES.filter((entry) => entry.category === "Trigger")).toHaveLength(13);
    expect(CASES.filter((entry) => entry.category === "Comms")).toHaveLength(8);
    expect(CASES.filter((entry) => entry.category === "DevOps")).toHaveLength(9);
  });

  it.each(CASES)("registers $kind in the manifest and class maps", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest).toBeDefined();
    expect(manifest.kind).toBe(entry.kind);
    expect(GRAPH_BUILT_IN_NODE_CLASSES_BY_KIND[entry.kind]).toBeDefined();
  });

  it.each(CASES)("publishes the $category display category for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    expect(manifest.display.category).toBe(entry.category);
  });

  it.each(CASES)("publishes the default data-in input port(s) for $kind", (entry) => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
    const dataIn = defaultInputPorts(manifest.inputs);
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

  it.each(CASES.filter((entry) => entry.credential))(
    "declares the expected credential type for $kind",
    (entry) => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[entry.kind];
      expect(manifest.credentials?.map((requirement) => requirement.type)).toEqual([
        entry.credential,
      ]);
      expect(
        manifest.parameters.some((parameter) => parameter.id === "credentialRef")
      ).toBe(true);
    }
  );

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

describe("P4-04 DevOps catalogue posture (TOTP / SSH / local Git)", () => {
  const P4_04_KINDS = [
    "core.devops.totp",
    "core.devops.ssh",
    "core.devops.git",
  ];

  it.each(P4_04_KINDS)(
    "publishes resolved display and input-port labels for %s",
    (kind) => {
      const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      expect(manifest.display.category).toBe("DevOps");
      expect(typeof resolveLocale(manifest.display.name)).toBe("string");
      expect(typeof resolveLocale(manifest.display.description)).toBe("string");

      for (const port of manifest.inputs) {
        // No un-localized bare `value` port label in the published catalogue.
        expect(port.id === "value" && port.label === "value").toBe(false);
        if (typeof port.label === "string" && port.label.startsWith("graph.")) {
          expect(typeof resolveLocale(port.label)).toBe("string");
        }
      }
    }
  );

  it("marks core.devops.ssh dangerous and opt-in", () => {
    const manifest = GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND["core.devops.ssh"];
    expect(manifest.metadata).toMatchObject({
      danger: true,
      requiresOptIn: true,
    });
    expect(
      typeof (manifest.metadata as Record<string, unknown>)["dangerReason"]
    ).toBe("string");
  });

  it("requires a credential reference for all three kinds", () => {
    for (const kind of P4_04_KINDS) {
      const manifest: GraphNodeManifest =
        GRAPH_BUILT_IN_NODE_MANIFESTS_BY_KIND[kind];
      expect(manifest.parameters.some((p) => p.id === "credentialRef")).toBe(
        true
      );
      expect(manifest.credentials?.map((r) => r.type)).toEqual([
        kind.replace("core.devops.", ""),
      ]);
    }
  });
});
