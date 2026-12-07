# 02 — Nodes: Storage, Triggers, Comms, DevOps

Generated from the runtime manifests (`GRAPH_BUILT_IN_NODE_MANIFESTS` + `MASTRA_NODE_MANIFESTS`). Integration-backed nodes. Each wraps a reusable `@decaf-ts/integrations` service booted with explicit config (never reads secrets from Environment); credentials resolve through the engine credential service.

**Nodes in this file: 36.**

Legend: `*` after a port id = required. "Port-replaceable config" lists the node properties the engine can substitute with an incoming port value at run time (manifest `input` ports with `configurable: true`). Parameters are the editor/config form fields and are persisted as node parameters/state.

**Storybook coverage in this file:** 6 of 36 kinds have a dedicated Storybook entry (6 `Graph/Node Workflows` + 0 boundary rendering); the rest have no frontend-manifest story yet. Full matrix and recipe: `07-storybook-coverage.md`.


---
### PostgreSQL — `core.storage.postgres`

- **Category / family:** Storage · labels: storage, database, postgres, sql
- **Description:** Run SQL against a PostgreSQL database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `pg` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### MySQL — `core.storage.mySql`

- **Category / family:** Storage · labels: storage, database, mysql, sql
- **Description:** Run SQL against a MySQL database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `mysql2` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft SQL Server — `core.storage.microsoftSql`

- **Category / family:** Storage · labels: storage, database, mssql, sqlserver, sql
- **Description:** Run SQL against a Microsoft SQL Server database and return the result rows.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** TypeORMAdapter (`@decaf-ts/for-typeorm`) + `mssql` driver
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`*, `database`*, `username`*, `sql`*
  - number: `port`
  - boolean: `ssl`, `acceptSelfSigned`
  - array: `parameters`
- **Output ports:** `result` (array), `rows` (array), `rowCount` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `ssl` (SSL) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `sql` (SQL statement) | string | yes | — | drives the corresponding port/behaviour |
  | `parameters` (Query parameters) | collection | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/storage/databaseNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Redis — `core.storage.redis`

- **Category / family:** Storage · labels: storage, redis, cache, keyvalue
- **Description:** Run key/value, list, publish, or info commands against Redis.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/redis`
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(get|delete|set|incr|keys|llen|lpop|rpop|lpush|rpush|publish|info): `operation`
  - string: `host`, `username`, `prefix`, `key`, `value`, `pattern`, `channel`, `section`
  - number: `port`, `database`, `ttlSeconds`
  - boolean: `tls`
- **Output ports:** `result` (object), `value` (object), `count` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `database` (Database index) | number | no | — | drives the corresponding port/behaviour |
  | `tls` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `prefix` (Key prefix) | string | no | — | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `value` (Value) | string | no | — | drives the corresponding port/behaviour |
  | `ttlSeconds` (TTL (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `pattern` (Pattern) | string | no | — | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | no | — | drives the corresponding port/behaviour |
  | `section` (Info section) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/redisNode.test.ts`, `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### RabbitMQ — `core.storage.rabbitmq`

- **Category / family:** Storage · labels: storage, rabbitmq, amqp, queue, publish
- **Description:** Publish a message to a RabbitMQ queue or topic exchange.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `amqplib` connection/channel
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** 
  - enum(queue|exchange): `mode`
  - string: `queue`, `exchange`, `exchangeType`, `routingKey`, `host`, `username`, `vhost`, `value`
  - number: `port`
  - boolean: `ssl`
- **Output ports:** `result` (boolean), `target` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `mode` (Mode) | options | no | "queue" | drives the corresponding port/behaviour |
  | `queue` (Queue) | string | no | — | drives the corresponding port/behaviour |
  | `exchange` (Exchange) | string | no | — | drives the corresponding port/behaviour |
  | `exchangeType` (Exchange type) | string | no | — | drives the corresponding port/behaviour |
  | `routingKey` (Routing key) | string | no | — | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `vhost` (Virtual host) | string | no | — | drives the corresponding port/behaviour |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `value` (Message) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### S3 — `core.storage.s3`

- **Category / family:** Storage · labels: storage, s3, blob, aws
- **Description:** Read, write, list, copy, or delete objects in an S3-compatible bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/s3`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; S3BlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `region`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
  - boolean: `forcePathStyle`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `region` (Region) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `forcePathStyle` (Force path-style URLs) | boolean | no | false | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### AWS S3 — `core.storage.awsS3`

- **Category / family:** Storage · labels: storage, s3, blob, aws
- **Description:** Read, write, list, copy, or delete objects in an Amazon S3 bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/s3` + `@decaf-ts/integrations/blob`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `region`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
  - boolean: `forcePathStyle`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `region` (Region) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `forcePathStyle` (Force path-style URLs) | boolean | no | false | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Google Cloud Storage — `core.storage.googleCloudStorage`

- **Category / family:** Storage · labels: storage, gcs, blob, google
- **Description:** Read, write, list, copy, or delete objects in a Google Cloud Storage bucket.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/gcp`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; GcsBlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `bucket`*, `sourceId`, `projectId`, `apiEndpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `bucket` (Bucket) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `projectId` (Project ID) | string | no | — | drives the corresponding port/behaviour |
  | `apiEndpoint` (API endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Azure Storage — `core.storage.azureStorage`

- **Category / family:** Storage · labels: storage, azure, blob
- **Description:** Read, write, list, copy, or delete blobs in an Azure Storage container.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/blob/azure`; `@decaf-ts/integrations/shared/http`; `@decaf-ts/integrations/blob`; AzureBlobStoreService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|get|delete|put|stat|has|url|copy): `operation`
  - string: `key`, `targetKey`, `content`, `contentType`, `prefix`, `cursor`, `container`*, `sourceId`, `accountName`, `endpoint`
  - enum(base64|utf8): `encoding`
  - object: `metadataValues`
  - number: `limit`, `expiresInSeconds`
  - enum(get|put): `urlOperation`
- **Output ports:** `result` (object), `value` (string), `contentLength` (number), `contentType` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `key` (Key) | string | no | — | drives the corresponding port/behaviour |
  | `targetKey` (Target key) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `metadataValues` (Metadata) | object | no | — | drives the corresponding port/behaviour |
  | `prefix` (Prefix) | string | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `urlOperation` (URL operation) | options | no | "get" | drives the corresponding port/behaviour |
  | `expiresInSeconds` (Expires in (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `container` (Container) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `accountName` (Account name) | string | no | — | drives the corresponding port/behaviour |
  | `endpoint` (Endpoint) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/storage/blobNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/GraphInheritedPorts.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Crypto — `core.devops.crypto`

- **Category / family:** DevOps · labels: devops, crypto, hash, encrypt, sign
- **Description:** Hash, sign, encrypt, decrypt, or generate cryptographic material.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** CryptoService; `@decaf-ts/crypto` primitives
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(hash|hmac|encrypt|decrypt|sign|verify|generate): `operation`
  - enum(MD5|SHA1|SHA256|SHA384|SHA512|SHA3-256|SHA3-384|SHA3-512): `algorithm`
  - enum(hex|base64): `encoding`
  - string: `payload`, `encryptedData`, `salt`, `publicKey`, `signature`, `namedCurve`
  - enum(rsa|ec|ed25519): `keyType`
  - number: `modulusLength`
- **Output ports:** `result` (object), `encodings` (array)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "hash" | drives the corresponding port/behaviour |
  | `algorithm` (Algorithm) | options | no | "SHA256" | drives the corresponding port/behaviour |
  | `encoding` (Output encoding) | options | no | "hex" | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `payload` (Payload) | string | no | — | drives the corresponding port/behaviour |
  | `encryptedData` (Encrypted data) | string | no | — | drives the corresponding port/behaviour |
  | `salt` (Salt) | string | no | — | drives the corresponding port/behaviour |
  | `publicKey` (Public key) | string | no | — | drives the corresponding port/behaviour |
  | `signature` (Signature) | string | no | — | drives the corresponding port/behaviour |
  | `keyType` (Key type) | options | no | "rsa" | drives the corresponding port/behaviour |
  | `modulusLength` (RSA modulus length) | number | no | — | drives the corresponding port/behaviour |
  | `namedCurve` (Named curve) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/devops/cryptoNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### JWT — `core.devops.jwt`

- **Category / family:** DevOps · labels: devops, jwt, token, auth
- **Description:** Sign, verify, or decode JSON Web Tokens.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/crypto/jwt`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sign|verify|decode): `operation`
  - string: `token`, `expiry`, `verifyUrl`
  - object: `claims`
  - number: `clockToleranceSeconds`
- **Output ports:** `result` (object), `token` (string), `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `operation` (Operation) | options | no | "decode" | drives the corresponding port/behaviour |
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `token` (Token) | string | no | — | drives the corresponding port/behaviour |
  | `claims` (Claims) | object | no | — | drives the corresponding port/behaviour |
  | `expiry` (Expiry) | string | no | — | drives the corresponding port/behaviour |
  | `verifyUrl` (JWKS URL) | string | no | — | drives the corresponding port/behaviour |
  | `clockToleranceSeconds` (Clock tolerance (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/devops/jwtNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/credentials/GraphNodeCredentials.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Execute Command — `core.devops.executeCommand`

- **Category / family:** DevOps · labels: devops, shell, command, process
- **Description:** Run a shell command on the host and capture its output.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `node:child_process`
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - string: `command`*, `cwd`, `shell`
  - number: `timeoutMs`
  - boolean: `failOnError`
- **Output ports:** `result` (object), `stdout` (string), `stderr` (string), `exitCode` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `command` (Command) | string | yes | — | drives the corresponding port/behaviour |
  | `cwd` (Working directory) | string | no | — | drives the corresponding port/behaviour |
  | `shell` (Shell) | string | no | — | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `failOnError` (Fail on error) | boolean | no | false | drives the corresponding port/behaviour |

- **Test coverage:** 3 test file(s) reference this kind; `tests/integration/graph/nodes/devops/executeCommandNode.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### FTP — `core.devops.ftp`

- **Category / family:** DevOps · labels: devops, ftp, sftp, files
- **Description:** List, download, or delete files over SFTP.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/sftp`; Ssh2SftpService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(list|delete|download): `operation`
  - string: `host`*, `username`*, `sourceId`, `remotePath`, `path`
  - number: `port`
  - enum(base64|utf8): `encoding`
- **Output ports:** `result` (object), `content` (string), `size` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "list" | drives the corresponding port/behaviour |
  | `host` (Host) | string | yes | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `sourceId` (Source ID) | string | no | — | drives the corresponding port/behaviour |
  | `remotePath` (Remote directory) | string | no | — | drives the corresponding port/behaviour |
  | `path` (Remote path) | string | no | — | drives the corresponding port/behaviour |
  | `encoding` (Encoding) | options | no | "utf8" | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/devops/ftpNode.test.ts`, `tests/integration/graph/nodes/storage/credentialFailClosed.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### GitHub — `core.devops.github`

- **Category / family:** DevOps · labels: devops, github, git, issues
- **Description:** Read repositories, manage issues, and list pull requests.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/devops/github`; `@decaf-ts/integrations/shared/http`; GithubService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(getRepo|listIssues|createIssue|commentIssue|listPullRequests): `operation`
  - string: `owner`, `repo`, `title`, `body`, `baseUrl`
  - number: `number`, `limit`, `page`
  - array: `labels`, `assignees`
  - enum(all|open|closed): `state`
- **Output ports:** `result` (object), `number` (number), `url` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getRepo" | drives the corresponding port/behaviour |
  | `owner` (Owner) | string | no | — | drives the corresponding port/behaviour |
  | `repo` (Repository) | string | no | — | drives the corresponding port/behaviour |
  | `number` (Issue number) | number | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `labels` (Labels) | collection | no | — | drives the corresponding port/behaviour |
  | `assignees` (Assignees) | collection | no | — | drives the corresponding port/behaviour |
  | `state` (State) | options | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `page` (Page) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/devops/githubGitlabNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### GitLab — `core.devops.gitlab`

- **Category / family:** DevOps · labels: devops, gitlab, git, issues
- **Description:** Read projects, manage issues, and list merge requests.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/devops/gitlab`; `@decaf-ts/integrations/shared/http`; GitlabService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listIssues|createIssue|commentIssue|getProject|listMergeRequests): `operation`
  - string: `projectId`, `title`, `body`, `search`, `baseUrl`
  - number: `iid`, `limit`, `page`
  - array: `labels`, `assigneeIds`
  - enum(all|closed|opened): `state`
- **Output ports:** `result` (object), `iid` (number), `url` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "getProject" | drives the corresponding port/behaviour |
  | `projectId` (Project ID) | string | no | — | drives the corresponding port/behaviour |
  | `iid` (Issue IID) | number | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `labels` (Labels) | collection | no | — | drives the corresponding port/behaviour |
  | `assigneeIds` (Assignee IDs) | collection | no | — | drives the corresponding port/behaviour |
  | `state` (State) | options | no | — | drives the corresponding port/behaviour |
  | `search` (Search) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `page` (Page) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/integration/graph/nodes/devops/githubGitlabNodes.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Slack — `core.comms.slack`

- **Category / family:** Comms · labels: comms, slack, messaging, chat
- **Description:** Post messages to Slack or read channels and users.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/slack`; `@decaf-ts/integrations/shared/http`; SlackService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(postMessage|listConversations|getConversation|getUser): `operation`
  - string: `channel`, `text`, `threadTs`, `cursor`, `types`, `userId`, `baseUrl`
  - array: `blocks`
  - number: `limit`
  - boolean: `excludeArchived`, `replyBroadcast`, `unfurlLinks`, `unfurlMedia`
- **Output ports:** `result` (object), `channel` (string), `ts` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "postMessage" | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `blocks` (Blocks) | collection | no | — | drives the corresponding port/behaviour |
  | `threadTs` (Thread timestamp) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `cursor` (Cursor) | string | no | — | drives the corresponding port/behaviour |
  | `types` (Conversation types) | string | no | — | drives the corresponding port/behaviour |
  | `userId` (User ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `excludeArchived` (Exclude archived) | boolean | no | — | drives the corresponding port/behaviour |
  | `replyBroadcast` (Reply broadcast) | boolean | no | — | drives the corresponding port/behaviour |
  | `unfurlLinks` (Unfurl links) | boolean | no | — | drives the corresponding port/behaviour |
  | `unfurlMedia` (Unfurl media) | boolean | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Telegram — `core.comms.telegram`

- **Category / family:** Comms · labels: comms, telegram, messaging, bot
- **Description:** Send Telegram bot messages and read updates.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/telegram`; `@decaf-ts/integrations/shared/http`; TelegramService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendMessage|getMe|getUpdates|sendChatAction): `operation`
  - string: `chatId`, `text`, `action`, `baseUrl`
  - enum(HTML|Markdown|MarkdownV2): `parseMode`
  - boolean: `disableNotification`, `disablePreview`
  - number: `replyToMessageId`, `messageThreadId`, `offset`, `limit`, `timeoutSeconds`
- **Output ports:** `result` (object), `messageId` (number)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMessage" | drives the corresponding port/behaviour |
  | `chatId` (Chat ID) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `parseMode` (Parse mode) | options | no | — | drives the corresponding port/behaviour |
  | `disableNotification` (Disable notification) | boolean | no | — | drives the corresponding port/behaviour |
  | `disablePreview` (Disable link preview) | boolean | no | — | drives the corresponding port/behaviour |
  | `replyToMessageId` (Reply-to message ID) | number | no | — | drives the corresponding port/behaviour |
  | `messageThreadId` (Message thread ID) | number | no | — | drives the corresponding port/behaviour |
  | `offset` (Update offset) | number | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `timeoutSeconds` (Long-poll timeout (seconds)) | number | no | — | drives the corresponding port/behaviour |
  | `action` (Chat action) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft Teams — `core.comms.teams`

- **Category / family:** Comms · labels: comms, teams, microsoft, messaging
- **Description:** Post to Teams webhooks or channels and list teams and channels.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/teams`; `@decaf-ts/integrations/shared/http`; TeamsService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(listChannels|sendWebhook|sendChannelMessage|listTeams): `operation`
  - string: `text`, `title`, `teamId`, `channelId`, `content`, `baseUrl`
  - boolean: `markdown`
  - enum(text|html): `contentType`
  - number: `limit`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendWebhook" | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `title` (Title) | string | no | — | drives the corresponding port/behaviour |
  | `markdown` (Markdown) | boolean | no | — | drives the corresponding port/behaviour |
  | `teamId` (Team ID) | string | no | — | drives the corresponding port/behaviour |
  | `channelId` (Channel ID) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | options | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Gmail — `core.comms.gmail`

- **Category / family:** Comms · labels: comms, gmail, email, google
- **Description:** Send Gmail messages and read mailbox messages and labels.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/gmail`; `@decaf-ts/integrations/shared/http`; GmailService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(send|list|get|labels): `operation`
  - string: `userId`, `from`, `to`, `cc`, `bcc`, `subject`, `text`, `html`, `replyTo`, `query`, `pageToken`, `messageId`, `baseUrl`
  - number: `maxResults`
  - array: `labelIds`
  - enum(full|metadata|minimal|raw): `format`
- **Output ports:** `result` (object), `id` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "send" | drives the corresponding port/behaviour |
  | `userId` (User ID) | string | no | — | drives the corresponding port/behaviour |
  | `from` (From) | string | no | — | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `html` (HTML) | string | no | — | drives the corresponding port/behaviour |
  | `replyTo` (Reply-to) | string | no | — | drives the corresponding port/behaviour |
  | `query` (Search query) | string | no | — | drives the corresponding port/behaviour |
  | `maxResults` (Max results) | number | no | — | drives the corresponding port/behaviour |
  | `pageToken` (Page token) | string | no | — | drives the corresponding port/behaviour |
  | `labelIds` (Label IDs) | collection | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `format` (Message format) | options | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Email Send — `core.comms.emailSend`

- **Category / family:** Comms · labels: comms, email, smtp, imap
- **Description:** Send email over SMTP or Microsoft Graph and read the inbox.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/email`; `@decaf-ts/integrations/shared/http`; EmailService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(send|listInbox|listImap): `operation`*
  - enum(smtp|graph): `provider`
  - string: `host`, `username`, `from`, `to`, `cc`, `bcc`, `subject`, `text`, `html`, `replyTo`, `mailbox`, `since`, `subjectFilter`, `graphBaseUrl`, `baseUrl`
  - number: `port`, `limit`
  - boolean: `secure`
- **Output ports:** `result` (object), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | yes | "send" | drives the corresponding port/behaviour |
  | `provider` (Provider) | options | no | — | drives the corresponding port/behaviour |
  | `host` (SMTP host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (SMTP port) | number | no | — | drives the corresponding port/behaviour |
  | `secure` (Use TLS) | boolean | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `from` (From) | string | no | — | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `html` (HTML) | string | no | — | drives the corresponding port/behaviour |
  | `replyTo` (Reply-to) | string | no | — | drives the corresponding port/behaviour |
  | `mailbox` (Mailbox) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `since` (Received since) | string | no | — | drives the corresponding port/behaviour |
  | `subjectFilter` (Subject filter) | string | no | — | drives the corresponding port/behaviour |
  | `graphBaseUrl` (Graph base URL) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/comms/commsNodes.test.ts`, `tests/integration/graph/nodes/credentialsStage3b.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Discord — `core.comms.discord`

- **Category / family:** Comms · labels: comms, discord, messaging, chat
- **Description:** Send and read Discord messages, channels, and reactions as a bot.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/discord`; `@decaf-ts/integrations/shared/http`; DiscordService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendMessage|getMessage|listMessages|getChannel|listChannels|createChannel|deleteChannel|addReaction): `operation`
  - string: `channelId`, `guildId`, `messageId`, `content`, `embeds`, `name`, `topic`, `parentId`, `emoji`, `before`, `baseUrl`
  - boolean: `tts`
  - number: `channelType`, `limit`
- **Output ports:** `result` (object), `channelId` (string), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMessage" | drives the corresponding port/behaviour |
  | `channelId` (Channel ID) | string | no | — | drives the corresponding port/behaviour |
  | `guildId` (Server ID) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `content` (Content) | string | no | — | drives the corresponding port/behaviour |
  | `embeds` (Embeds (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `tts` (Text to speech) | boolean | no | — | drives the corresponding port/behaviour |
  | `name` (Channel name) | string | no | — | drives the corresponding port/behaviour |
  | `channelType` (Channel type) | number | no | — | drives the corresponding port/behaviour |
  | `topic` (Channel topic) | string | no | — | drives the corresponding port/behaviour |
  | `parentId` (Parent category ID) | string | no | — | drives the corresponding port/behaviour |
  | `emoji` (Emoji) | string | no | — | drives the corresponding port/behaviour |
  | `limit` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `before` (Before message ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### WhatsApp — `core.comms.whatsApp`

- **Category / family:** Comms · labels: comms, whatsapp, messaging, meta
- **Description:** Send WhatsApp Business Cloud messages and read media metadata.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/whatsapp`; `@decaf-ts/integrations/shared/http`; WhatsAppService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(sendText|sendTemplate|sendMedia|markAsRead|getMedia): `operation`
  - string: `phoneNumberId`, `to`, `text`, `templateName`, `languageCode`, `components`, `mediaId`, `mediaUrl`, `caption`, `filename`, `messageId`, `baseUrl`
  - boolean: `previewUrl`
  - enum(image|audio|video|document): `mediaType`
- **Output ports:** `result` (object), `messageId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendText" | drives the corresponding port/behaviour |
  | `phoneNumberId` (Phone number ID) | string | no | — | drives the corresponding port/behaviour |
  | `to` (Recipient) | string | no | — | drives the corresponding port/behaviour |
  | `text` (Text) | string | no | — | drives the corresponding port/behaviour |
  | `previewUrl` (Preview links) | boolean | no | — | drives the corresponding port/behaviour |
  | `templateName` (Template name) | string | no | — | drives the corresponding port/behaviour |
  | `languageCode` (Language code) | string | no | — | drives the corresponding port/behaviour |
  | `components` (Template components (JSON)) | string | no | — | drives the corresponding port/behaviour |
  | `mediaType` (Media type) | options | no | — | drives the corresponding port/behaviour |
  | `mediaId` (Media ID) | string | no | — | drives the corresponding port/behaviour |
  | `mediaUrl` (Media URL) | string | no | — | drives the corresponding port/behaviour |
  | `caption` (Caption) | string | no | — | drives the corresponding port/behaviour |
  | `filename` (File name) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Microsoft Outlook — `core.comms.microsoftOutlook`

- **Category / family:** Comms · labels: comms, outlook, microsoft, email, calendar
- **Description:** Send and read Outlook mail and calendar events through Microsoft Graph.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/comms/outlook`; `@decaf-ts/integrations/shared/http`; MicrosoftOutlookService
- **Data input ports:** `value` (object)
- **Port-replaceable config (configurable input ports):** 
  - enum(getMessage|listMessages|sendMail|listEvents|createEvent|deleteEvent): `operation`
  - string: `to`, `cc`, `bcc`, `subject`, `body`, `folderId`, `messageId`, `eventId`, `start`, `end`, `timeZone`, `location`, `attendees`, `filter`, `search`, `baseUrl`
  - enum(Text|HTML): `contentType`
  - boolean: `saveToSentItems`
  - number: `top`
- **Output ports:** `result` (object), `messageId` (string), `eventId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `value` (value) | object | no | — | drives the corresponding port/behaviour |
  | `operation` (Operation) | options | no | "sendMail" | drives the corresponding port/behaviour |
  | `to` (To) | string | no | — | drives the corresponding port/behaviour |
  | `cc` (CC) | string | no | — | drives the corresponding port/behaviour |
  | `bcc` (BCC) | string | no | — | drives the corresponding port/behaviour |
  | `subject` (Subject) | string | no | — | drives the corresponding port/behaviour |
  | `body` (Body) | string | no | — | drives the corresponding port/behaviour |
  | `contentType` (Content type) | options | no | — | drives the corresponding port/behaviour |
  | `saveToSentItems` (Save to sent items) | boolean | no | — | drives the corresponding port/behaviour |
  | `folderId` (Folder ID) | string | no | — | drives the corresponding port/behaviour |
  | `messageId` (Message ID) | string | no | — | drives the corresponding port/behaviour |
  | `eventId` (Event ID) | string | no | — | drives the corresponding port/behaviour |
  | `start` (Start) | string | no | — | drives the corresponding port/behaviour |
  | `end` (End) | string | no | — | drives the corresponding port/behaviour |
  | `timeZone` (Time zone) | string | no | — | drives the corresponding port/behaviour |
  | `location` (Location) | string | no | — | drives the corresponding port/behaviour |
  | `attendees` (Attendees) | string | no | — | drives the corresponding port/behaviour |
  | `top` (Limit) | number | no | — | drives the corresponding port/behaviour |
  | `filter` (Filter) | string | no | — | drives the corresponding port/behaviour |
  | `search` (Search) | string | no | — | drives the corresponding port/behaviour |
  | `baseUrl` (Base URL) | string | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/vendors/Stage5cVendorNodesLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5cVendorNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Execute Workflow Trigger — `core.trigger.executeWorkflow`

- **Category / family:** Trigger · labels: trigger, workflow, subworkflow
- **Description:** Entry point for a workflow invoked as a sub-workflow.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphExecutionEngine (sub-workflow invocation entry)
- **Data input ports:** `payload` (object)
- **Port-replaceable config (configurable input ports):** 
  - object: `schema`
- **Output ports:** `result` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |
  | `schema` (Payload schema) | object | no | — | Declared payload shape |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/ExecuteWorkflowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/GeneralEngineNodeManifests.test.ts`, `tests/unit/graph/nodes/SubWorkflowNodes.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Error trigger — `core.trigger.error`

- **Category / family:** Trigger · labels: trigger, error, failure, workflow
- **Description:** Starts an error workflow when another workflow fails, carrying the failing execution, workflow, and error context.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (error handler entry)
- **Data input ports:** `payload` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object), `execution` (object), `workflow` (object), `error` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Workflow trigger — `core.trigger.workflow`

- **Category / family:** Trigger · labels: trigger, workflow, lifecycle, activate, update
- **Description:** Starts the workflow when this workflow is activated or updated.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (workflow lifecycle events)
- **Data input ports:** `event` (object)
- **Port-replaceable config (configurable input ports):** 
  - array: `events`*
- **Output ports:** `payload` (object), `event` (string), `timestamp` (string), `workflowId` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `events` (Events) | collection | yes | ["activate"] | drives the corresponding port/behaviour |
  | `event` (event) | object | no | — | drives the corresponding port/behaviour |
  | `payload` (payload) | object | no | — | drives the corresponding port/behaviour |
  | `timestamp` (timestamp) | object | no | — | drives the corresponding port/behaviour |
  | `workflowId` (workflowId) | object | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### RabbitMQ trigger — `core.trigger.rabbitmq`

- **Category / family:** Trigger · labels: trigger, rabbitmq, amqp, queue
- **Description:** Starts the workflow when a message is received on the configured RabbitMQ queue.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `amqplib` consumer + GraphRunService
- **Data input ports:** `queue` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `exchange`, `exchangeType`, `routingKey`, `host`, `username`, `vhost`
  - number: `port`, `timeoutMs`
  - boolean: `ssl`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `queue` (string), `properties` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `queue` (Queue) | string | yes | — | queue-name |
  | `exchange` (Exchange) | string | no | — | drives the corresponding port/behaviour |
  | `exchangeType` (Exchange type) | string | no | — | drives the corresponding port/behaviour |
  | `routingKey` (Routing key) | string | no | — | drives the corresponding port/behaviour |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `vhost` (Virtual host) | string | no | — | drives the corresponding port/behaviour |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Redis trigger — `core.trigger.redis`

- **Category / family:** Trigger · labels: trigger, redis, pubsub, channel
- **Description:** Starts the workflow when a message is published on the configured Redis channel.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `@decaf-ts/integrations/redis`
- **Data input ports:** `channels` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`, `username`, `prefix`
  - number: `port`, `database`, `timeoutMs`
  - boolean: `tls`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `channel` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `channels` (Channels) | string | yes | — | channel-name, other-* |
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | no | — | drives the corresponding port/behaviour |
  | `database` (Database index) | number | no | — | drives the corresponding port/behaviour |
  | `tls` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `prefix` (Channel prefix) | string | no | — | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### SSE trigger — `core.trigger.sse`

- **Category / family:** Trigger · labels: trigger, sse, events, stream
- **Description:** Starts the workflow when a Server-Sent Events stream emits its first event.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `eventsource` client + GraphRunService
- **Data input ports:** `url` (string)
- **Port-replaceable config (configurable input ports):** 
  - boolean: `jsonParseBody`
  - number: `timeoutMs`
- **Output ports:** `payload` (object), `message` (string), `event` (string), `id` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `url` (URL) | string | yes | — | http://example.com/events |
  | `jsonParseBody` (JSON parse body) | boolean | no | true | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Postgres trigger — `core.trigger.postgres`

- **Category / family:** Trigger · labels: trigger, postgres, sql, listen, notify
- **Description:** Starts the workflow when a Postgres LISTEN/NOTIFY channel receives its first notification.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** `pg` LISTEN/NOTIFY + GraphRunService
- **Data input ports:** `channel` (string)
- **Port-replaceable config (configurable input ports):** 
  - string: `host`, `database`*, `username`*
  - number: `port`, `timeoutMs`
  - boolean: `ssl`, `acceptSelfSigned`, `jsonParseBody`
- **Output ports:** `payload` (object), `message` (string), `channel` (string)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `host` (Host) | string | no | — | drives the corresponding port/behaviour |
  | `port` (Port) | number | no | — | drives the corresponding port/behaviour |
  | `database` (Database) | string | yes | — | drives the corresponding port/behaviour |
  | `username` (Username) | string | yes | — | drives the corresponding port/behaviour |
  | `channel` (Channel) | string | yes | — | n8n_channel |
  | `ssl` (TLS) | boolean | no | false | drives the corresponding port/behaviour |
  | `acceptSelfSigned` (Accept self-signed certificate) | boolean | no | false | drives the corresponding port/behaviour |
  | `jsonParseBody` (JSON parse body) | boolean | no | false | drives the corresponding port/behaviour |
  | `timeoutMs` (Timeout (ms)) | number | no | — | drives the corresponding port/behaviour |
  | `credentialRef` (Credential reference) | credential | no | — | drives the corresponding port/behaviour |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/triggers/Stage5bEventingTriggersLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/Stage5bEventingTriggers.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **UI validation recipe:** no dedicated fixture ships for this kind — build a minimal workflow containing it in the for-angular editor, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** **none yet.** This kind is absent from for-angular's `GraphNodeManifestSnapshot`, so neither `Graph/Node Workflows` nor `Graph/Node Configurations` lists it. To add an individual working-workflow story: (1) regenerate `GraphNodeManifestSnapshot` from the backend manifest, (2) add/reuse a fixture under `as-graph/src/workflows`, (3) add a `NodeWorkflowSpec` entry in `for-angular/src/stories/graph-node-workflows.stories.ts`. Until then use the live editor or the backend catalogue; see `07-storybook-coverage.md` for the full matrix and the implementation recipe.

---

### Manual trigger — `core.trigger.manual`

- **Category / family:** Trigger · labels: trigger, manual, entrypoint
- **Description:** Starts the workflow when the user clicks Run. The input form is generated from the trigger's input schema.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (manual run entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Test coverage:** 8 test file(s) reference this kind; `tests/integration/graph/engineContracts.test.ts`, `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/integration/mastra/MastraAgentZones.test.ts`, `tests/integration/mastra/MastraSubAgents.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/ManualTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`, `tests/unit/ts-workspace.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/manual-log.workflow.ts`, `src/workflows/coverage.ts`, `src/workflows/mastra/composites.ts`.
- **UI validation recipe:** open reference workflow **fixture-manual-log** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerManual` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-manual`). Opens fixture `fixture-manual-log` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerManual` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-manual`).

---

### Webhook trigger — `core.trigger.webhook`

- **Category / family:** Trigger · labels: trigger, webhook, http
- **Description:** Starts the workflow when an HTTP request is received on the configured path and method.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService + GraphWebhookResponseRegistry
- **Data input ports:** `schema` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `schema` (Request schema) | object | yes | — | Define the expected request body |

- **Test coverage:** 5 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/dagster/DagsterGraphExecutionBackend.test.ts`, `tests/unit/graph/nodes/WebhookTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerWebhook` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-webhook`). Opens fixture `fixture-webhook-form` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerWebhook` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-webhook`).

---

### Schedule trigger — `core.trigger.schedule`

- **Category / family:** Trigger · labels: trigger, schedule, cron
- **Description:** Starts the workflow on a cron-like schedule with timezone support.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** schedule/cron evaluator + GraphRunService
- **Data input ports:** `cron` (string)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `cron` (Schedule) | string | yes | — | 0 * * * * |

- **Test coverage:** 6 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraDefaultStepHandlers.test.ts`, `tests/unit/graph/mastra/MastraScheduleTrigger.test.ts`, `tests/unit/graph/nodes/ScheduleTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/schedule-code.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-schedule-code** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerSchedule` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-schedule`). Opens fixture `fixture-schedule-code` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerSchedule` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-schedule`).

---

### Event trigger — `core.trigger.event`

- **Category / family:** Trigger · labels: trigger, event, bus
- **Description:** Starts the workflow when an event is published on the configured internal event bus topic.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (event dispatch entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/EventTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/event-map.workflow.ts`, `src/workflows/basic/index.ts`.
- **UI validation recipe:** open reference workflow **fixture-event-map** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerEvent` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-event`). Opens fixture `fixture-event-map` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerEvent` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-event`).

---

### Form trigger — `core.trigger.form`

- **Category / family:** Trigger · labels: trigger, form, public
- **Description:** Starts the workflow when a generated form is submitted. Field definitions drive the form schema.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (form submission entry)
- **Data input ports:** `schema` (object)
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `payload` (object)
- **Config options / parameters:**

  | parameter | type | required | default | purpose |
  |:--|:--|:--|:--|:--|
  | `schema` (Form schema) | object | yes | — | Define the form fields |

- **Test coverage:** 4 test file(s) reference this kind; `tests/integration/graph/nodes/GeneralEngineFlowLive.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/nodes/FormTriggerNode.test.ts`, `tests/unit/nest/GraphNodeCatalogueController.test.ts`.
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerForm` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-form`). Opens fixture `fixture-webhook-form` on the real graph page and shows the node's run inputs/outputs when Play is enabled. Runnable today on the named engine (subject to the as-graph backend being started; see the module header for `?graphBackend=`). Config-only view: `Graph/Node Configurations → triggerForm` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-form`).

---

### Chat trigger — `core.trigger.chat`

- **Category / family:** Trigger · labels: trigger, chat, entrypoint
- **Description:** Starts the workflow when a chat message is received. Emits message, sessionId, and userId.
- **Engine availability:** local: **yes** · Mastra: **yes** · Dagster: **no (read-only deployment catalog)**. Engine-neutral built-in: runs on both the local interpreter and the Mastra backend (except loop/approval which the Mastra compiler translates natively).
- **Services / collaborators:** GraphRunService (chat entry)
- **Data input ports:** none
- **Port-replaceable config (configurable input ports):** none
- **Output ports:** `message` (string), `sessionId` (string), `userId` (string)
- **Test coverage:** 9 test file(s) reference this kind; `tests/evals/core-agent.eval.ts`, `tests/integration/graph/engineContracts.test.ts`, `tests/integration/mastra/MastraAgentDriverRun.test.ts`, `tests/integration/mastra/MastraMemoryDriverRun.test.ts`, `tests/integration/mastra/MastraProcessorGuardrailRun.test.ts`, `tests/unit/graph/GraphBuiltInRegistrations.test.ts`, `tests/unit/graph/mastra/MastraOnlyKindLocalFailClosed.test.ts`, `tests/unit/graph/nodes/ChatTriggerNode.test.ts` … (+1 more).
- **Fixture workflow(s):** `src/workflows/basic/index.ts`, `src/workflows/basic/webhook-form.workflow.ts`, `src/workflows/mastra/chat-agent.workflow.ts`.
- **UI validation recipe:** open reference workflow **fixture-webhook-form, fixture-chat-agent** in the for-angular graph editor, find this node on the canvas/an open run, click **Start**, then click the node to inspect run inputs/outputs in the split view and the run log dock.

- **Storybook story:** `Graph/Node Workflows → triggerChat` (`for-angular/src/stories/graph-node-workflows.stories.ts`; story id `graph-node-workflows--trigger-chat`). Opens fixture `fixture-chat-agent` on the real graph page with `?engine=mastra` and shows the node's run inputs/outputs when Play is enabled. **Not playable yet:** Mastra chat/model connection must be mocked or configured before it can play. Config-only view: `Graph/Node Configurations → triggerChat` (`for-angular/src/stories/graph-node-configs.stories.ts`; story id `graph-node-configurations--trigger-chat`).

