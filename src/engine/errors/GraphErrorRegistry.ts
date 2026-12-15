/**
 * @module as-graph/errors/GraphErrorRegistry
 * @summary Code registry and typed-class factory for every thrown `GRAPH_*`
 * error code (SAA-2590 / report 08 §2.3).
 * @description
 * Every production `GRAPH_*` code thrown by the graph engine resolves to a
 * concrete Decaf error class whose base encodes the failure semantics and HTTP
 * status (report 08 §2.2). Codes are unchanged; only their class/base/status
 * change. Hand-written classes are referenced via `classRef`; every other code
 * is materialised lazily by {@link createGraphErrorClass}. An unknown code falls
 * back to `GraphExecutionError` at runtime, but the registry-coverage test
 * fails if a thrown code is not registered here.
 *
 * The documented {@link GRAPH_NON_ERROR_LITERALS} are environment/config/DI
 * literals that share the `GRAPH_` prefix but are never thrown as errors.
 */
import {
  BadRequestError,
  ConflictError,
  InternalError,
  NotFoundError,
  SerializationError,
  ValidationError,
} from "@decaf-ts/db-decorators";
import {
  AuthorizationError,
  ConnectionError,
  ForbiddenError,
  UnsupportedError,
} from "@decaf-ts/core";

import { GraphCycleError } from "./GraphCycleError";
import { GraphInputError } from "./GraphInputError";
import { GraphLoopLimitError } from "./GraphLoopLimitError";
import { GraphPinningError } from "./GraphPinningError";
import { GraphPortError } from "./GraphPortError";
import { GraphStoreError } from "./GraphStoreError";
import { GraphTopologyError } from "./GraphTopologyError";
import { GraphRunCancelledError } from "./GraphRunCancelledError";
import {
  GraphWorkflowDocumentRejectedError,
} from "./GraphWorkflowErrors";
import {
  GraphConnectionValidationError,
  GraphCredentialAuthorizationError,
  GraphDocumentValidationError,
} from "../validation/GraphValidationErrors";
import {
  GraphNodeMethodNotFoundError,
  GraphNodeNotFoundError,
  GraphNodeRegistrationError,
} from "../catalog/GraphCatalogueErrors";

/** Constructor shape shared by every Decaf error base used by graph errors. */
export type GraphErrorBaseCtor = new (...args: any[]) => Error;

/** A constructable graph error class carrying the registry metadata. */
export interface GraphErrorCtor {
  new (...args: any[]): Error & {
    graphCode: string;
    details?: unknown;
    code: number;
  };
}

/** One registry row: the immutable code plus its semantic base/status. */
export interface GraphErrorSpec {
  /** The existing `GRAPH_*` literal (unchanged). */
  code: string;
  /** Class name exposed on the thrown instance. */
  name: string;
  /** Semantic Decaf base class. */
  base: GraphErrorBaseCtor;
  /** HTTP status carried in the Decaf `code` field. */
  status: number;
  /** `true` for cooperative control-flow signals (not failures). */
  controlSignal?: boolean;
  /** Hand-written class backing this code, when one exists. */
  classRef?: GraphErrorCtor;
}

/**
 * Environment/config/DI literals that share the `GRAPH_` prefix but are never
 * thrown as errors. The registry-coverage test treats these as explicitly
 * documented non-error literals.
 */
export const GRAPH_NON_ERROR_LITERALS: readonly string[] = [
  "GRAPH_BACKEND_ENGINE",
  "GRAPH_BACKEND_PORT",
  "GRAPH_BINARY_DELETE_GRACE_MS",
  "GRAPH_BINARY_MAX_BUFFER_BYTES",
  "GRAPH_BINARY_PRESIGN",
  "GRAPH_BINARY_STORE",
  "GRAPH_BUS",
  "GRAPH_BUS_REDIS_URL",
  "GRAPH_BUS_TRANSPORT",
  "GRAPH_CATALOGUE_CONTROLLER_OPTIONS",
  "GRAPH_DB_DATABASE",
  "GRAPH_DB_DRIVER",
  "GRAPH_DB_HOST",
  "GRAPH_DB_PASSWORD_FILE",
  "GRAPH_DB_PORT",
  "GRAPH_DB_SCHEMA",
  "GRAPH_DB_URL",
  "GRAPH_DB_USER",
  "GRAPH_ENGINE_CAPABILITY_OPTIONS",
  "GRAPH_FILE_IO_BASE",
  "GRAPH_HTTP_MAX_FILE_BYTES",
  "GRAPH_METRICS",
  "GRAPH_METRICS_EXPORT_MS",
  "GRAPH_METRICS_TOKEN",
  "GRAPH_PIN_SWEEP_INTERVAL_MINUTES",
  "GRAPH_QUEUE_MAX_DEPTH",
  "GRAPH_QUEUE_REDIS_URL",
  "GRAPH_QUOTA_MAX_ACTIVE_RUNS",
  "GRAPH_QUOTA_MAX_RUNS_PER_MINUTE",
  "GRAPH_QUOTA_MAX_STORED_BYTES",
  "GRAPH_REDIS_URL",
  "GRAPH_ROLE",
  "GRAPH_RUN_HEARTBEAT_MS",
  "GRAPH_RUN_LEASE_MS",
  "GRAPH_RUN_MAX_AGE_HOURS",
  "GRAPH_RUN_MAX_COUNT",
  "GRAPH_RUN_MAX_NODE_DATA_BYTES",
  "GRAPH_RUN_OPTIONS",
  "GRAPH_RUN_PRUNE_INTERVAL_MINUTES",
  "GRAPH_RUN_QUEUE",
  "GRAPH_RUN_RECOVERY_INTERVAL_MS",
  "GRAPH_RUN_RETENTION",
  "GRAPH_RUN_SUMMARY_OUTPUT_MAX_BYTES",
  "GRAPH_SEED_DEMO",
  "GRAPH_SHUTDOWN_GRACE_MS",
  "GRAPH_TASK_ENGINE_REDIS_URL",
  "GRAPH_TELEMETRY",
  "GRAPH_WORKER_CONCURRENCY",
  "GRAPH_WORKFLOW_OPTIONS",
];

/** Every registered graph error spec, keyed by its unchanged code. */
export const GRAPH_ERROR_SPECS: readonly GraphErrorSpec[] = [
  { code: "GRAPH_AGGREGATE_DUPLICATE_FIELD", name: "GraphAggregateDuplicateFieldError", base: ValidationError, status: 422 },
  { code: "GRAPH_AGGREGATE_FIELDS_REQUIRED", name: "GraphAggregateFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_AIRTABLE_FIELDS_REQUIRED", name: "GraphAirtableFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_AIRTABLE_OPERATION_FAILED", name: "GraphAirtableOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_AIRTABLE_OPERATION_REQUIRED", name: "GraphAirtableOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_AIRTABLE_RECORD_REQUIRED", name: "GraphAirtableRecordRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_AIRTABLE_TABLE_REQUIRED", name: "GraphAirtableTableRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BACKEND_ENGINE_UNKNOWN", name: "GraphBackendEngineUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_BACKEND_SEED_NOT_SUPPORTED", name: "GraphBackendSeedNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_BACKEND_WORKFLOWS_NOT_SUPPORTED", name: "GraphBackendWorkflowsNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_BINARY_INPUT_REQUIRED", name: "GraphBinaryInputRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BINARY_NOT_FOUND", name: "GraphBinaryNotFoundError", base: NotFoundError, status: 404 },
  { code: "GRAPH_BINARY_STORE_NOT_CONFIGURED", name: "GraphBinaryStoreNotConfiguredError", base: InternalError, status: 500 },
  { code: "GRAPH_BINARY_STORE_UNKNOWN_PROVIDER", name: "GraphBinaryStoreUnknownProviderError", base: ValidationError, status: 422 },
  { code: "GRAPH_BINARY_TOO_LARGE", name: "GraphBinaryTooLargeError", base: ValidationError, status: 422 },
  { code: "GRAPH_BLOB_BUCKET_REQUIRED", name: "GraphBlobBucketRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BLOB_CONTAINER_REQUIRED", name: "GraphBlobContainerRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BLOB_INVALID_PAYLOAD", name: "GraphBlobInvalidPayloadError", base: SerializationError, status: 500 },
  { code: "GRAPH_BLOB_KEY_REQUIRED", name: "GraphBlobKeyRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BLOB_OPERATION_FAILED", name: "GraphBlobOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_BLOB_OPERATION_NOT_SUPPORTED", name: "GraphBlobOperationNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_BLOB_TARGET_KEY_REQUIRED", name: "GraphBlobTargetKeyRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_BREAK_SIGNAL", name: "GraphBreakSignalError", base: ValidationError, status: 500, controlSignal: true },
  { code: "GRAPH_CHILD_RUN_FAILED", name: "GraphChildRunFailedError", base: InternalError, status: 502 },
  { code: "GRAPH_CODE_MODE_UNSUPPORTED_BACKEND", name: "GraphCodeModeUnsupportedBackendError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CODE_SANDBOX_ABORTED", name: "GraphCodeSandboxAbortedError", base: ConflictError, status: 409 },
  { code: "GRAPH_CODE_SANDBOX_CODE_TOO_LONG", name: "GraphCodeSandboxCodeTooLongError", base: BadRequestError, status: 400 },
  { code: "GRAPH_CODE_SANDBOX_COMPILE_ERROR", name: "GraphCodeSandboxCompileErrorError", base: InternalError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_EMPTY_CODE", name: "GraphCodeSandboxEmptyCodeError", base: BadRequestError, status: 400 },
  { code: "GRAPH_CODE_SANDBOX_FORBIDDEN_TOKEN", name: "GraphCodeSandboxForbiddenTokenError", base: BadRequestError, status: 400 },
  { code: "GRAPH_CODE_SANDBOX_MEMORY_LIMIT", name: "GraphCodeSandboxMemoryLimitError", base: InternalError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_NOT_CONFIGURED", name: "GraphCodeSandboxNotConfiguredError", base: InternalError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_PARSE_ERROR", name: "GraphCodeSandboxParseErrorError", base: SerializationError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_RUNTIME_ERROR", name: "GraphCodeSandboxRuntimeErrorError", base: InternalError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_TIMEOUT", name: "GraphCodeSandboxTimeoutError", base: InternalError, status: 500 },
  { code: "GRAPH_CODE_SANDBOX_UNEXPECTED_RESULT", name: "GraphCodeSandboxUnexpectedResultError", base: InternalError, status: 500 },
  { code: "GRAPH_COMPARE_DATASETS_MATCH_FIELDS_REQUIRED", name: "GraphCompareDatasetsMatchFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_COMPRESSION_ARCHIVE_EMPTY", name: "GraphCompressionArchiveEmptyError", base: ValidationError, status: 422 },
  { code: "GRAPH_COMPRESSION_ENTRY_NOT_FOUND", name: "GraphCompressionEntryNotFoundError", base: NotFoundError, status: 404 },
  { code: "GRAPH_COMPRESSION_FAILED", name: "GraphCompressionFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_COMPRESSION_FORMAT_UNKNOWN", name: "GraphCompressionFormatUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_COMPRESSION_INPUT_REQUIRED", name: "GraphCompressionInputRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_COMPRESSION_OPERATION_INVALID", name: "GraphCompressionOperationInvalidError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CONFLUENCE_CREATE_REQUIRED", name: "GraphConfluenceCreateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONFLUENCE_OPERATION_FAILED", name: "GraphConfluenceOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_CONFLUENCE_OPERATION_REQUIRED", name: "GraphConfluenceOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONFLUENCE_PAGE_REQUIRED", name: "GraphConfluencePageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONFLUENCE_SEARCH_REQUIRED", name: "GraphConfluenceSearchRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONFLUENCE_UPDATE_REQUIRED", name: "GraphConfluenceUpdateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONNECTION_VALIDATION_ERROR", name: "GraphConnectionValidationError", base: ValidationError, status: 422, classRef: GraphConnectionValidationError },
  { code: "GRAPH_CONVERT_TO_FILE_SOURCE_REQUIRED", name: "GraphConvertToFileSourceRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CONVERT_TO_FILE_UNSUPPORTED_OPERATION", name: "GraphConvertToFileUnsupportedOperationError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CONVERT_TO_FILE_WORKBOOK_FAILED", name: "GraphConvertToFileWorkbookFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_CREDENTIAL_AUTHORIZATION_ERROR", name: "GraphCredentialAuthorizationError", base: AuthorizationError, status: 401, classRef: GraphCredentialAuthorizationError },
  { code: "GRAPH_CREDENTIAL_DISABLED", name: "GraphCredentialDisabledError", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CREDENTIAL_EXPIRED", name: "GraphCredentialExpiredError", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CREDENTIAL_INVALID_FORMAT", name: "GraphCredentialInvalidFormatError", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CREDENTIAL_MISSING", name: "GraphCredentialMissingError", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CREDENTIAL_NOT_FOUND", name: "GraphCredentialNotFoundError", base: NotFoundError, status: 404 },
  { code: "GRAPH_CREDENTIAL_PROVIDER_UNSUPPORTED", name: "GraphCredentialProviderUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CREDENTIAL_SERVICE_UNAVAILABLE", name: "GraphCredentialServiceUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_CREDENTIAL_TYPE_MISMATCH", name: "GraphCredentialTypeMismatchError", base: AuthorizationError, status: 401 },
  { code: "GRAPH_CRYPTO_ENCRYPTED_DATA_REQUIRED", name: "GraphCryptoEncryptedDataRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CRYPTO_INVALID_PAYLOAD", name: "GraphCryptoInvalidPayloadError", base: SerializationError, status: 500 },
  { code: "GRAPH_CRYPTO_OPERATION_FAILED", name: "GraphCryptoOperationFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_CRYPTO_OPERATION_NOT_SUPPORTED", name: "GraphCryptoOperationNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CRYPTO_PAYLOAD_REQUIRED", name: "GraphCryptoPayloadRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CRYPTO_SALT_REQUIRED", name: "GraphCryptoSaltRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CRYPTO_SIGNATURE_REQUIRED", name: "GraphCryptoSignatureRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_CUSTOM_CONDITION_UNSUPPORTED", name: "GraphCustomConditionUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_CYCLE_ERROR", name: "GraphCycleError", base: ValidationError, status: 422, classRef: GraphCycleError },
  { code: "GRAPH_DAGSTER_AUTHORING_NOT_SUPPORTED", name: "GraphDagsterAuthoringNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_CLIENT_NOT_CONFIGURED", name: "GraphDagsterClientNotConfiguredError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_CODE_MODE_UNSUPPORTED", name: "GraphDagsterCodeModeUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_EVENT_LIMIT_EXCEEDED", name: "GraphDagsterEventLimitExceededError", base: ValidationError, status: 422 },
  { code: "GRAPH_DAGSTER_EVENT_UNSUPPORTED", name: "GraphDagsterEventUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_EXECUTION_NOT_ENABLED", name: "GraphDagsterExecutionNotEnabledError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_EXECUTION_NOT_SUPPORTED", name: "GraphDagsterExecutionNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_OBSERVE_ABORTED", name: "GraphDagsterObserveAbortedError", base: ConflictError, status: 409 },
  { code: "GRAPH_DAGSTER_OBSERVE_TIMEOUT", name: "GraphDagsterObserveTimeoutError", base: InternalError, status: 504 },
  { code: "GRAPH_DAGSTER_PAGE_LIMIT_EXCEEDED", name: "GraphDagsterPageLimitExceededError", base: ValidationError, status: 422 },
  { code: "GRAPH_DAGSTER_REPLAY_NOT_SUPPORTED", name: "GraphDagsterReplayNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DAGSTER_RUN_CONFIG_INVALID", name: "GraphDagsterRunConfigInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_DAGSTER_RUN_FAILED", name: "GraphDagsterRunFailedError", base: InternalError, status: 502 },
  { code: "GRAPH_DAGSTER_RUN_LAUNCH_FAILED", name: "GraphDagsterRunLaunchFailedError", base: InternalError, status: 502 },
  { code: "GRAPH_DAGSTER_RUN_WORKFLOW_MISMATCH", name: "GraphDagsterRunWorkflowMismatchError", base: ForbiddenError, status: 403 },
  { code: "GRAPH_DAGSTER_WORKFLOWS_NOT_SUPPORTED", name: "GraphDagsterWorkflowsNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DATA_INVALID_DATE", name: "GraphDataInvalidDateError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_INVALID_FIELDS", name: "GraphDataInvalidFieldsError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_INVALID_NUMBER", name: "GraphDataInvalidNumberError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_INVALID_NAME", name: "GraphDataTableInvalidNameError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_INVALID_ROW_ID", name: "GraphDataTableInvalidRowIdError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_NAME_REQUIRED", name: "GraphDataTableNameRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_ROW_ID_REQUIRED", name: "GraphDataTableRowIdRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_ROW_LIMIT_EXCEEDED", name: "GraphDataTableRowLimitExceededError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_ROW_TOO_LARGE", name: "GraphDataTableRowTooLargeError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATA_TABLE_UNSUPPORTED_OPERATION", name: "GraphDataTableUnsupportedOperationError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DATA_UNSAFE_PATH", name: "GraphDataUnsafePathError", base: BadRequestError, status: 400 },
  { code: "GRAPH_DATABASE_CONNECTION_REQUIRED", name: "GraphDatabaseConnectionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATABASE_QUERY_FAILED", name: "GraphDatabaseQueryFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_DATABASE_SQL_REQUIRED", name: "GraphDatabaseSqlRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DATE_TIME_UNSUPPORTED_OPERATION", name: "GraphDateTimeUnsupportedOperationError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DELAY_ABORTED", name: "GraphDelayAbortedError", base: ConflictError, status: 409 },
  { code: "GRAPH_DEPLOYMENT_PROJECTION_NOT_EXECUTABLE", name: "GraphDeploymentProjectionNotExecutableError", base: ValidationError, status: 422 },
  { code: "GRAPH_DEPLOYMENT_PROJECTION_REQUIRES_REMOTE_BACKEND", name: "GraphDeploymentProjectionRequiresRemoteBackendError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DRIVER_FEATURE_UNSUPPORTED", name: "GraphDriverFeatureUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DRIVER_INELIGIBLE", name: "GraphDriverIneligibleError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DRIVER_INVALID_SELECTOR", name: "GraphDriverInvalidSelectorError", base: ValidationError, status: 422 },
  { code: "GRAPH_DRIVER_RESOLVER_FAILED", name: "GraphDriverResolverFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_DRIVER_RESUME_MISMATCH", name: "GraphDriverResumeMismatchError", base: ConflictError, status: 409 },
  { code: "GRAPH_DRIVER_UNAVAILABLE", name: "GraphDriverUnavailableError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_DRIVER_UNKNOWN", name: "GraphDriverUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_CHANNEL_CREATE_REQUIRED", name: "GraphDiscordChannelCreateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_CHANNEL_REQUIRED", name: "GraphDiscordChannelRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_CONTENT_REQUIRED", name: "GraphDiscordContentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_EMBEDS_INVALID", name: "GraphDiscordEmbedsInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_GUILD_REQUIRED", name: "GraphDiscordGuildRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_MESSAGE_REQUIRED", name: "GraphDiscordMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_OPERATION_FAILED", name: "GraphDiscordOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_DISCORD_OPERATION_REQUIRED", name: "GraphDiscordOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DISCORD_REACTION_REQUIRED", name: "GraphDiscordReactionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_DOCUMENT_VALIDATION_ERROR", name: "GraphDocumentValidationError", base: ValidationError, status: 422, classRef: GraphDocumentValidationError },
  { code: "GRAPH_EMAIL_MESSAGE_REQUIRED", name: "GraphEmailMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_EMAIL_OPERATION_FAILED", name: "GraphEmailOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_EMAIL_OPERATION_REQUIRED", name: "GraphEmailOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_ENGINE_NOT_AVAILABLE", name: "GraphEngineNotAvailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_ERROR_BOUNDARY", name: "GraphErrorBoundaryError", base: InternalError, status: 500 },
  { code: "GRAPH_EVENT_ID_ERROR", name: "GraphEventIdErrorError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXCEL_OPERATION_FAILED", name: "GraphExcelOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_EXCEL_OPERATION_REQUIRED", name: "GraphExcelOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXCEL_VALUES_INVALID", name: "GraphExcelValuesInvalidError", base: SerializationError, status: 500 },
  { code: "GRAPH_EXCEL_VALUES_REQUIRED", name: "GraphExcelValuesRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXECUTE_COMMAND_FAILED", name: "GraphExecuteCommandFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_EXECUTE_COMMAND_REQUIRED", name: "GraphExecuteCommandRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXECUTION_BACKEND_NOT_REGISTERED", name: "GraphExecutionBackendNotRegisteredError", base: InternalError, status: 500 },
  { code: "GRAPH_EXECUTION_ERROR", name: "GraphExecutionErrorError", base: InternalError, status: 500 },
  { code: "GRAPH_EXECUTION_FRAME_MISSING", name: "GraphExecutionFrameMissingError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXECUTOR_NOT_FOUND", name: "GraphExecutorNotFoundError", base: InternalError, status: 500 },
  { code: "GRAPH_EXTRACT_FROM_FILE_INVALID_INPUT", name: "GraphExtractFromFileInvalidInputError", base: ValidationError, status: 422 },
  { code: "GRAPH_EXTRACT_FROM_FILE_INVALID_JSON", name: "GraphExtractFromFileInvalidJsonError", base: SerializationError, status: 500 },
  { code: "GRAPH_EXTRACT_FROM_FILE_INVALID_WORKBOOK", name: "GraphExtractFromFileInvalidWorkbookError", base: SerializationError, status: 500 },
  { code: "GRAPH_EXTRACT_FROM_FILE_UNSUPPORTED_FORMAT", name: "GraphExtractFromFileUnsupportedFormatError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_FILE_INVALID_PATH", name: "GraphFileInvalidPathError", base: ValidationError, status: 422 },
  { code: "GRAPH_FILE_PATH_FORBIDDEN", name: "GraphFilePathForbiddenError", base: BadRequestError, status: 400 },
  { code: "GRAPH_FILE_TRIGGER_FAILED", name: "GraphFileTriggerFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_FILE_TRIGGER_PATH_REQUIRED", name: "GraphFileTriggerPathRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_FILTER_NO_CONDITION", name: "GraphFilterNoConditionError", base: ValidationError, status: 422 },
  { code: "GRAPH_FTP_CONNECTION_REQUIRED", name: "GraphFtpConnectionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_FTP_OPERATION_FAILED", name: "GraphFtpOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_FTP_PATH_REQUIRED", name: "GraphFtpPathRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITHUB_COMMENT_REQUIRED", name: "GraphGithubCommentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITHUB_OPERATION_FAILED", name: "GraphGithubOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GITHUB_OPERATION_REQUIRED", name: "GraphGithubOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITHUB_TITLE_REQUIRED", name: "GraphGithubTitleRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITLAB_COMMENT_REQUIRED", name: "GraphGitlabCommentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITLAB_OPERATION_FAILED", name: "GraphGitlabOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GITLAB_OPERATION_REQUIRED", name: "GraphGitlabOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GITLAB_TITLE_REQUIRED", name: "GraphGitlabTitleRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GIT_DIRECTORY_REQUIRED", name: "GraphGitDirectoryRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GIT_MESSAGE_REQUIRED", name: "GraphGitMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GIT_OPERATION_FAILED", name: "GraphGitOperationFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_GIT_URL_REQUIRED", name: "GraphGitUrlRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GMAIL_MESSAGE_ID_REQUIRED", name: "GraphGmailMessageIdRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GMAIL_MESSAGE_REQUIRED", name: "GraphGmailMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GMAIL_OPERATION_FAILED", name: "GraphGmailOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GMAIL_OPERATION_REQUIRED", name: "GraphGmailOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_CALENDAR_ATTENDEES_INVALID", name: "GraphGoogleCalendarAttendeesInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_CALENDAR_EVENT_REQUIRED", name: "GraphGoogleCalendarEventRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_CALENDAR_OPERATION_FAILED", name: "GraphGoogleCalendarOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GOOGLE_CALENDAR_OPERATION_REQUIRED", name: "GraphGoogleCalendarOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_DOCUMENT_REQUIRED", name: "GraphGoogleDocsDocumentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_OPERATION_FAILED", name: "GraphGoogleDocsOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GOOGLE_DOCS_OPERATION_REQUIRED", name: "GraphGoogleDocsOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_REPLACE_REQUIRED", name: "GraphGoogleDocsReplaceRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_REQUESTS_INVALID", name: "GraphGoogleDocsRequestsInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_TEXT_REQUIRED", name: "GraphGoogleDocsTextRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_DOCS_TITLE_REQUIRED", name: "GraphGoogleDocsTitleRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_SHEETS_OPERATION_FAILED", name: "GraphGoogleSheetsOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GOOGLE_SHEETS_OPERATION_REQUIRED", name: "GraphGoogleSheetsOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_SHEETS_RANGE_REQUIRED", name: "GraphGoogleSheetsRangeRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_SHEETS_SPREADSHEET_REQUIRED", name: "GraphGoogleSheetsSpreadsheetRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_SHEETS_TITLE_REQUIRED", name: "GraphGoogleSheetsTitleRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GOOGLE_SHEETS_VALUES_REQUIRED", name: "GraphGoogleSheetsValuesRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GRAPHQL_OPERATION_FAILED", name: "GraphGraphqlOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_GRAPHQL_OPERATION_REQUIRED", name: "GraphGraphqlOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_GRAPHQL_QUERY_REQUIRED", name: "GraphGraphqlQueryRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTML_EXTRACT_INVALID_INPUT", name: "GraphHtmlExtractInvalidInputError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTML_EXTRACT_VALUES_REQUIRED", name: "GraphHtmlExtractValuesRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTML_INVALID_INPUT", name: "GraphHtmlInvalidInputError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTML_TEMPLATE_REQUIRED", name: "GraphHtmlTemplateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_INVALID_URL", name: "GraphHttpInvalidUrlError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_PROTOCOL_NOT_ALLOWED", name: "GraphHttpProtocolNotAllowedError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_REQUEST_FAILED", name: "GraphHttpRequestFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_HTTP_REQUEST_TIMEOUT", name: "GraphHttpRequestTimeoutError", base: InternalError, status: 408 },
  { code: "GRAPH_HTTP_RESPONSE_TOO_LARGE", name: "GraphHttpResponseTooLargeError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_TOO_MANY_REDIRECTS", name: "GraphHttpTooManyRedirectsError", base: ValidationError, status: 422 },
  { code: "GRAPH_HTTP_URL_REQUIRED", name: "GraphHttpUrlRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_ICAL_NO_EVENTS", name: "GraphICalNoEventsError", base: NotFoundError, status: 404 },
  { code: "GRAPH_ICAL_SINCE_INVALID", name: "GraphICalSinceInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_ICAL_TRIGGER_FAILED", name: "GraphICalTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_IF_ELSE_DISABLED", name: "GraphIfElseDisabledError", base: ValidationError, status: 422 },
  { code: "GRAPH_IF_NO_CONDITION", name: "GraphIfNoConditionError", base: ValidationError, status: 422 },
  { code: "GRAPH_IMAP_CREDENTIALS_REQUIRED", name: "GraphImapCredentialsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_IMAP_HOST_REQUIRED", name: "GraphImapHostRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_IMAP_NO_MESSAGE", name: "GraphImapNoMessageError", base: NotFoundError, status: 404 },
  { code: "GRAPH_IMAP_TRIGGER_FAILED", name: "GraphImapTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_INPUT_ERROR", name: "GraphInputError", base: ValidationError, status: 422, classRef: GraphInputError },
  { code: "GRAPH_INPUT_TYPE_MISMATCH", name: "GraphInputTypeMismatchError", base: ValidationError, status: 422 },
  { code: "GRAPH_INVALID_EXPR_VALUE", name: "GraphInvalidExprValueError", base: ValidationError, status: 422 },
  { code: "GRAPH_ITEM_LISTS_FIELD_REQUIRED", name: "GraphItemListsFieldRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_ITEM_LISTS_UNSUPPORTED_OPERATION", name: "GraphItemListsUnsupportedOperationError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_JIRA_COMMENT_REQUIRED", name: "GraphJiraCommentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_CREATE_REQUIRED", name: "GraphJiraCreateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_FIELDS_INVALID", name: "GraphJiraFieldsInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_FIELDS_REQUIRED", name: "GraphJiraFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_ISSUE_REQUIRED", name: "GraphJiraIssueRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_OPERATION_FAILED", name: "GraphJiraOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_JIRA_OPERATION_REQUIRED", name: "GraphJiraOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_SEARCH_REQUIRED", name: "GraphJiraSearchRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JIRA_TRANSITION_REQUIRED", name: "GraphJiraTransitionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JWT_CLAIMS_REQUIRED", name: "GraphJwtClaimsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JWT_INVALID_CLAIMS", name: "GraphJwtInvalidClaimsError", base: ValidationError, status: 422 },
  { code: "GRAPH_JWT_OPERATION_FAILED", name: "GraphJwtOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_JWT_TOKEN_REQUIRED", name: "GraphJwtTokenRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_JWT_VERIFICATION_NOT_CONFIGURED", name: "GraphJwtVerificationNotConfiguredError", base: InternalError, status: 500 },
  { code: "GRAPH_LOCAL_UNSUPPORTED_NODE_KIND", name: "GraphLocalUnsupportedNodeKindError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_LOOP_LIMIT_ERROR", name: "GraphLoopLimitError", base: ValidationError, status: 422, classRef: GraphLoopLimitError },
  { code: "GRAPH_MAP_EXPRESSION_REQUIRED", name: "GraphMapExpressionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_MARKDOWN_CONTENT_REQUIRED", name: "GraphMarkdownContentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_MARKDOWN_CONVERSION_FAILED", name: "GraphMarkdownConversionFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_MASTRA_AGENT_UNAVAILABLE", name: "GraphMastraAgentUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_AGENT_ZONE_UNSUPPORTED", name: "GraphMastraAgentZoneUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_CHANNEL_THREAD_MISMATCH", name: "GraphMastraChannelThreadMismatchError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_CHANNEL_UNAVAILABLE", name: "GraphMastraChannelUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_CREDENTIALS_UNAVAILABLE", name: "GraphMastraCredentialsUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_EMBEDDING_UNAVAILABLE", name: "GraphMastraEmbeddingUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_ENGINE_DISABLED", name: "GraphMastraEngineDisabledError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_EXECUTE_ABORTED", name: "GraphMastraExecuteAbortedError", base: ConflictError, status: 409 },
  { code: "GRAPH_MASTRA_EXECUTE_TIMEOUT", name: "GraphMastraExecuteTimeoutError", base: InternalError, status: 504 },
  { code: "GRAPH_MASTRA_EXECUTION_SERVICE_UNAVAILABLE", name: "GraphMastraExecutionServiceUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_HITL_UNAVAILABLE", name: "GraphMastraHitlUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_MANAGEMENT_UNAVAILABLE", name: "GraphMastraManagementUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_MCP_UNAVAILABLE", name: "GraphMastraMcpUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_MEMORY_EMBEDDER_REQUIRED", name: "GraphMastraMemoryEmbedderRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_MEMORY_EMBEDDING_INVALID", name: "GraphMastraMemoryEmbeddingInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_MEMORY_PROVIDER_UNKNOWN", name: "GraphMastraMemoryProviderUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_MEMORY_UNAVAILABLE", name: "GraphMastraMemoryUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_MEMORY_VECTOR_REQUIRED", name: "GraphMastraMemoryVectorRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_METRICS_READ_ONLY", name: "GraphMastraMetricsReadOnlyError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_METRICS_UNAVAILABLE", name: "GraphMastraMetricsUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_MODEL_SCHEMA_UNAVAILABLE", name: "GraphMastraModelSchemaUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_NODE_KIND_UNIMPLEMENTED", name: "GraphMastraNodeKindUnimplementedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_OBSERVABILITY_CREDENTIALS_UNAVAILABLE", name: "GraphMastraObservabilityCredentialsUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_PERSIST_NOT_SUPPORTED", name: "GraphMastraPersistNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_PLAIN_CREDENTIAL_REFUSED", name: "GraphMastraPlainCredentialRefusedError", base: ForbiddenError, status: 403 },
  { code: "GRAPH_MASTRA_PROCESSOR_UNAVAILABLE", name: "GraphMastraProcessorUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_RAG_UNAVAILABLE", name: "GraphMastraRagUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_RESUME_INVALID", name: "GraphMastraResumeInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_RESUME_SCHEMA_UNSAFE", name: "GraphMastraResumeSchemaUnsafeError", base: SerializationError, status: 500 },
  { code: "GRAPH_MASTRA_RESUME_STATE_INVALID", name: "GraphMastraResumeStateInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_RESUME_STEP_UNKNOWN", name: "GraphMastraResumeStepUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_SANDBOX_UNAVAILABLE", name: "GraphMastraSandboxUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_SCHEDULE_UNAVAILABLE", name: "GraphMastraScheduleUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_SCORER_UNAVAILABLE", name: "GraphMastraScorerUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_SERIALIZE_NOT_SUPPORTED", name: "GraphMastraSerializeNotSupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_STORAGE_DOMAIN_INMEMORY", name: "GraphMastraStorageDomainInmemoryError", base: InternalError, status: 500 },
  { code: "GRAPH_MASTRA_STORAGE_UNWIRED", name: "GraphMastraStorageUnwiredError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_STRUCTURED_OUTPUT_MALFORMED", name: "GraphMastraStructuredOutputMalformedError", base: SerializationError, status: 500 },
  { code: "GRAPH_MASTRA_STRUCTURED_OUTPUT_UNRESOLVED", name: "GraphMastraStructuredOutputUnresolvedError", base: SerializationError, status: 500 },
  { code: "GRAPH_MASTRA_SUBAGENT_WIRING_INVALID", name: "GraphMastraSubagentWiringInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_TOOL_UNAVAILABLE", name: "GraphMastraToolUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_TRANSLATION_JSON_UNSAFE", name: "GraphMastraTranslationJsonUnsafeError", base: SerializationError, status: 500 },
  { code: "GRAPH_MASTRA_UNSUPPORTED_KIND", name: "GraphMastraUnsupportedKindError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_UNSUPPORTED_TOPOLOGY", name: "GraphMastraUnsupportedTopologyError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_MASTRA_VECTOR_PROVIDER_UNKNOWN", name: "GraphMastraVectorProviderUnknownError", base: ValidationError, status: 422 },
  { code: "GRAPH_MASTRA_VECTOR_UNAVAILABLE", name: "GraphMastraVectorUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_VOICE_UNAVAILABLE", name: "GraphMastraVoiceUnavailableError", base: ConnectionError, status: 503 },
  { code: "GRAPH_MASTRA_WORKFLOW_FORBIDDEN", name: "GraphMastraWorkflowForbiddenError", base: ForbiddenError, status: 403 },
  { code: "GRAPH_MASTRA_WORKFLOW_NOT_FOUND", name: "GraphMastraWorkflowNotFoundError", base: NotFoundError, status: 404 },
  { code: "GRAPH_MERGE_JOIN_FIELD_REQUIRED", name: "GraphMergeJoinFieldRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_NODE_EXECUTE_NOT_IMPLEMENTED", name: "GraphNodeExecuteNotImplementedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_NODE_METHOD_NOT_FOUND", name: "GraphNodeMethodNotFoundError", base: NotFoundError, status: 404, classRef: GraphNodeMethodNotFoundError },
  { code: "GRAPH_NODE_NOT_FOUND", name: "GraphNodeNotFoundError", base: NotFoundError, status: 404, classRef: GraphNodeNotFoundError },
  { code: "GRAPH_NODE_REGISTRATION_ERROR", name: "GraphNodeRegistrationError", base: InternalError, status: 500, classRef: GraphNodeRegistrationError },
  { code: "GRAPH_OUTLOOK_ATTENDEES_INVALID", name: "GraphOutlookAttendeesInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_OUTLOOK_EVENT_REQUIRED", name: "GraphOutlookEventRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_OUTLOOK_MAIL_REQUIRED", name: "GraphOutlookMailRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_OUTLOOK_MESSAGE_REQUIRED", name: "GraphOutlookMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_OUTLOOK_OPERATION_FAILED", name: "GraphOutlookOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_OUTLOOK_OPERATION_REQUIRED", name: "GraphOutlookOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_OUTPUT_VALIDATION_FAILED", name: "GraphOutputValidationFailedError", base: ValidationError, status: 422 },
  { code: "GRAPH_PINNING_ERROR", name: "GraphPinningError", base: ConflictError, status: 409, classRef: GraphPinningError },
  { code: "GRAPH_PORT_ERROR", name: "GraphPortError", base: ValidationError, status: 422, classRef: GraphPortError },
  { code: "GRAPH_POSTGRES_TRIGGER_CHANNEL_INVALID", name: "GraphPostgresTriggerChannelInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_POSTGRES_TRIGGER_CHANNEL_REQUIRED", name: "GraphPostgresTriggerChannelRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_POSTGRES_TRIGGER_CONNECTION_REQUIRED", name: "GraphPostgresTriggerConnectionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_POSTGRES_TRIGGER_FAILED", name: "GraphPostgresTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_QUOTA_EXCEEDED", name: "GraphQuotaExceededError", base: ConflictError, status: 429 },
  { code: "GRAPH_QUOTA_STORAGE_EXCEEDED", name: "GraphQuotaStorageExceededError", base: ForbiddenError, status: 403 },
  { code: "GRAPH_RABBITMQ_EXCHANGE_REQUIRED", name: "GraphRabbitmqExchangeRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_RABBITMQ_PUBLISH_FAILED", name: "GraphRabbitmqPublishFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_RABBITMQ_QUEUE_REQUIRED", name: "GraphRabbitmqQueueRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_RABBITMQ_TRIGGER_FAILED", name: "GraphRabbitmqTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_RABBITMQ_TRIGGER_QUEUE_REQUIRED", name: "GraphRabbitmqTriggerQueueRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_BINARY_FILE_PATH_REQUIRED", name: "GraphReadBinaryFilePathRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_BINARY_FILES_SELECTOR_REQUIRED", name: "GraphReadBinaryFilesSelectorRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_PDF_DEPENDENCY_MISSING", name: "GraphReadPdfDependencyMissingError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_READ_PDF_FAILED", name: "GraphReadPdfFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_READ_PDF_INVALID_INPUT", name: "GraphReadPdfInvalidInputError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_WRITE_FILE_CONTENT_REQUIRED", name: "GraphReadWriteFileContentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_WRITE_FILE_INVALID_PATH", name: "GraphReadWriteFileInvalidPathError", base: ValidationError, status: 422 },
  { code: "GRAPH_READ_WRITE_FILE_PATH_FORBIDDEN", name: "GraphReadWriteFilePathForbiddenError", base: BadRequestError, status: 400 },
  { code: "GRAPH_READ_WRITE_FILE_PATH_REQUIRED", name: "GraphReadWriteFilePathRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_REDIS_KEY_REQUIRED", name: "GraphRedisKeyRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_REDIS_OPERATION_FAILED", name: "GraphRedisOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_REDIS_TRIGGER_CHANNELS_REQUIRED", name: "GraphRedisTriggerChannelsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_REDIS_TRIGGER_FAILED", name: "GraphRedisTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_REMOVE_DUPLICATES_FIELD_MISSING", name: "GraphRemoveDuplicatesFieldMissingError", base: ValidationError, status: 422 },
  { code: "GRAPH_REMOVE_DUPLICATES_FIELDS_REQUIRED", name: "GraphRemoveDuplicatesFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_RESUME_UNSUPPORTED_BACKEND", name: "GraphResumeUnsupportedBackendError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_RSS_NO_ITEMS", name: "GraphRssNoItemsError", base: NotFoundError, status: 404 },
  { code: "GRAPH_RSS_TRIGGER_FAILED", name: "GraphRssTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_RUN_CANCELLED", name: "GraphRunCancelledError", base: ConflictError, status: 409, classRef: GraphRunCancelledError },
  { code: "GRAPH_RUN_CONCURRENCY_LIMIT", name: "GraphRunConcurrencyLimitError", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_CONFIG_INVALID", name: "GraphRunConfigInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_RUN_DELETE_ACTIVE", name: "GraphRunDeleteActiveError", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_DELETE_UNSUPPORTED", name: "GraphRunDeleteUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_RUN_FAILED", name: "GraphRunFailedError", base: InternalError, status: 502 },
  { code: "GRAPH_RUN_ID_ERROR", name: "GraphRunIdErrorError", base: ValidationError, status: 422 },
  { code: "GRAPH_RUN_IDEMPOTENCY_CONFLICT", name: "GraphRunIdempotencyConflictError", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_INTERRUPTED", name: "GraphRunInterruptedError", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_ORPHANED", name: "GraphRunOrphanedError", base: InternalError, status: 500 },
  { code: "GRAPH_RUN_QUEUE_FULL", name: "GraphRunQueueFullError", base: ConflictError, status: 409 },
  { code: "GRAPH_RUN_RETENTION_INVALID", name: "GraphRunRetentionInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_RUN_SHUTTING_DOWN", name: "GraphRunShuttingDownError", base: ConnectionError, status: 503 },
  { code: "GRAPH_RUN_TIMEOUT", name: "GraphRunTimeoutError", base: InternalError, status: 504 },
  { code: "GRAPH_SHAREPOINT_FIELDS_INVALID", name: "GraphSharepointFieldsInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_SHAREPOINT_ITEM_REQUIRED", name: "GraphSharepointItemRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SHAREPOINT_LIST_REQUIRED", name: "GraphSharepointListRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SHAREPOINT_OPERATION_FAILED", name: "GraphSharepointOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_SHAREPOINT_OPERATION_REQUIRED", name: "GraphSharepointOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SHAREPOINT_SITE_REQUIRED", name: "GraphSharepointSiteRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SLACK_CHANNEL_REQUIRED", name: "GraphSlackChannelRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SLACK_MESSAGE_REQUIRED", name: "GraphSlackMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SLACK_OPERATION_FAILED", name: "GraphSlackOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_SLACK_OPERATION_REQUIRED", name: "GraphSlackOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SLACK_USER_REQUIRED", name: "GraphSlackUserRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SPLIT_OUT_FIELD_REQUIRED", name: "GraphSplitOutFieldRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SPREADSHEET_CONTENT_REQUIRED", name: "GraphSpreadsheetContentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SPREADSHEET_OPERATION_FAILED", name: "GraphSpreadsheetOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_SPREADSHEET_ROWS_REQUIRED", name: "GraphSpreadsheetRowsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SPREADSHEET_UNSUPPORTED_FORMAT", name: "GraphSpreadsheetUnsupportedFormatError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_SSE_TRIGGER_FAILED", name: "GraphSseTriggerFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_SSE_TRIGGER_URL_INVALID", name: "GraphSseTriggerUrlInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_SSE_TRIGGER_URL_REQUIRED", name: "GraphSseTriggerUrlRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SSH_COMMAND_REQUIRED", name: "GraphSshCommandRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SSH_CONNECTION_REQUIRED", name: "GraphSshConnectionRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SSH_OPERATION_FAILED", name: "GraphSshOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_STOP_AND_ERROR", name: "GraphStopAndErrorError", base: InternalError, status: 500 },
  { code: "GRAPH_STORE_ERROR", name: "GraphStoreError", base: InternalError, status: 500, classRef: GraphStoreError },
  { code: "GRAPH_SUB_WORKFLOW_CHILD_LIMIT_EXCEEDED", name: "GraphSubWorkflowChildLimitExceededError", base: ValidationError, status: 422 },
  { code: "GRAPH_SUB_WORKFLOW_DEPTH_EXCEEDED", name: "GraphSubWorkflowDepthExceededError", base: ValidationError, status: 422 },
  { code: "GRAPH_SUB_WORKFLOW_NOT_FOUND", name: "GraphSubWorkflowNotFoundError", base: NotFoundError, status: 404 },
  { code: "GRAPH_SUB_WORKFLOW_REQUIRED", name: "GraphSubWorkflowRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SUMMARIZE_FIELD_NOT_FOUND", name: "GraphSummarizeFieldNotFoundError", base: ValidationError, status: 422 },
  { code: "GRAPH_SUMMARIZE_FIELDS_REQUIRED", name: "GraphSummarizeFieldsRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_SWITCH_NO_MATCH", name: "GraphSwitchNoMatchError", base: ValidationError, status: 422 },
  { code: "GRAPH_TEAMS_CHANNEL_MESSAGE_REQUIRED", name: "GraphTeamsChannelMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TEAMS_OPERATION_FAILED", name: "GraphTeamsOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_TEAMS_OPERATION_REQUIRED", name: "GraphTeamsOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TEAMS_TEAM_REQUIRED", name: "GraphTeamsTeamRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TEAMS_TEXT_REQUIRED", name: "GraphTeamsTextRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TELEGRAM_CHAT_REQUIRED", name: "GraphTelegramChatRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TELEGRAM_MESSAGE_REQUIRED", name: "GraphTelegramMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TELEGRAM_OPERATION_FAILED", name: "GraphTelegramOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_TELEGRAM_OPERATION_REQUIRED", name: "GraphTelegramOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TOPOLOGY_ERROR", name: "GraphTopologyError", base: ValidationError, status: 422, classRef: GraphTopologyError },
  { code: "GRAPH_TOTP_OPERATION_FAILED", name: "GraphTotpOperationFailedError", base: InternalError, status: 500 },
  { code: "GRAPH_TOTP_SECRET_REQUIRED", name: "GraphTotpSecretRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TOTP_TOKEN_REQUIRED", name: "GraphTotpTokenRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_TRIGGER_ABORTED", name: "GraphTriggerAbortedError", base: ConflictError, status: 409 },
  { code: "GRAPH_TRIGGER_PAYLOAD_INVALID", name: "GraphTriggerPayloadInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_TRIGGER_TIMEOUT", name: "GraphTriggerTimeoutError", base: InternalError, status: 408 },
  { code: "GRAPH_UNKNOWN_CONDITION_OP", name: "GraphUnknownConditionOpError", base: ValidationError, status: 422 },
  { code: "GRAPH_UNKNOWN_CONDITION_TYPE", name: "GraphUnknownConditionTypeError", base: ValidationError, status: 422 },
  { code: "GRAPH_VALUE_ADAPTER_MISSING", name: "GraphValueAdapterMissingError", base: ValidationError, status: 422 },
  { code: "GRAPH_WAIT_RESUME_AMBIGUOUS", name: "GraphWaitResumeAmbiguousError", base: ConflictError, status: 409 },
  { code: "GRAPH_WAIT_RESUME_INVALID", name: "GraphWaitResumeInvalidError", base: SerializationError, status: 500 },
  { code: "GRAPH_WAIT_RESUME_NOT_PENDING", name: "GraphWaitResumeNotPendingError", base: ConflictError, status: 409 },
  { code: "GRAPH_WAIT_RESUME_TIMEOUT", name: "GraphWaitResumeTimeoutError", base: InternalError, status: 408 },
  { code: "GRAPH_WAIT_RESUME_UNSUPPORTED", name: "GraphWaitResumeUnsupportedError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_WEBHOOK_RESPONSE_TIMEOUT", name: "GraphWebhookResponseTimeoutError", base: InternalError, status: 408 },
  { code: "GRAPH_WHATSAPP_COMPONENTS_INVALID", name: "GraphWhatsappComponentsInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_WHATSAPP_MEDIA_REQUIRED", name: "GraphWhatsappMediaRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WHATSAPP_MESSAGE_REQUIRED", name: "GraphWhatsappMessageRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WHATSAPP_OPERATION_FAILED", name: "GraphWhatsappOperationFailedError", base: ConnectionError, status: 503 },
  { code: "GRAPH_WHATSAPP_OPERATION_REQUIRED", name: "GraphWhatsappOperationRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WHATSAPP_TEMPLATE_REQUIRED", name: "GraphWhatsappTemplateRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WHATSAPP_TEXT_REQUIRED", name: "GraphWhatsappTextRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WORKFLOW_DOCUMENT_REJECTED", name: "GraphWorkflowDocumentRejectedError", base: ValidationError, status: 422, classRef: GraphWorkflowDocumentRejectedError },
  { code: "GRAPH_WORKFLOW_TRIGGER_EVENT_INVALID", name: "GraphWorkflowTriggerEventInvalidError", base: ValidationError, status: 422 },
  { code: "GRAPH_WORKFLOW_TRIGGER_EVENT_NOT_CONFIGURED", name: "GraphWorkflowTriggerEventNotConfiguredError", base: UnsupportedError, status: 501 },
  { code: "GRAPH_WRITE_BINARY_FILE_CONTENT_REQUIRED", name: "GraphWriteBinaryFileContentRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_WRITE_BINARY_FILE_PATH_REQUIRED", name: "GraphWriteBinaryFilePathRequiredError", base: ValidationError, status: 422 },
  { code: "GRAPH_XML_BUILD_FAILED", name: "GraphXmlBuildFailedError", base: SerializationError, status: 500 },
  { code: "GRAPH_XML_ENTITY_FORBIDDEN", name: "GraphXmlEntityForbiddenError", base: BadRequestError, status: 400 },
  { code: "GRAPH_XML_INPUT_TOO_LARGE", name: "GraphXmlInputTooLargeError", base: ValidationError, status: 422 },
  { code: "GRAPH_XML_INVALID_INPUT", name: "GraphXmlInvalidInputError", base: ValidationError, status: 422 },
  { code: "GRAPH_XML_PARSE_FAILED", name: "GraphXmlParseFailedError", base: SerializationError, status: 500 },
];

const SPEC_BY_CODE = new Map<string, GraphErrorSpec>(
  GRAPH_ERROR_SPECS.map((spec) => [spec.code, spec])
);

const CLASS_CACHE = new Map<string, GraphErrorCtor>();

/**
 * Materialises a concrete Decaf error class for a registry spec. The class
 * extends the semantic base ({@link GraphErrorSpec.base}), carries the
 * unchanged {@link GraphErrorSpec.code} as `graphCode`, the failure
 * `details`, and the spec's HTTP status in Decaf's `code` field.
 */
export function createGraphErrorClass(spec: GraphErrorSpec): GraphErrorCtor {
  const Base = spec.base as unknown as new (message: string) => Error;
  const Generated = class extends Base {
    readonly graphCode: string = spec.code;
    details?: unknown;
    constructor(message: string, details?: unknown) {
      super(message);
      this.name = spec.name;
      try {
        (this as unknown as { code: number }).code = spec.status;
      } catch {
        // Older Decaf bases may expose `code` as read-only; the base status
        // already matches for those (e.g. ValidationError 422).
      }
      this.details = details;
    }
  };
  Object.defineProperty(Generated, "name", { value: spec.name });
  return Generated as unknown as GraphErrorCtor;
}

/** Looks up the registered spec for a code, if any. */
export function graphErrorSpec(
  code: string
): GraphErrorSpec | undefined {
  return SPEC_BY_CODE.get(code);
}

/**
 * Resolves the typed class for a code. Returns `undefined` for an unknown code
 * or a documented control-flow signal so callers fall back to
 * `GraphExecutionError` rather than fabricating a failure class.
 */
export function resolveGraphErrorClass(
  code: string
): GraphErrorCtor | undefined {
  const spec = SPEC_BY_CODE.get(code);
  if (!spec || spec.controlSignal) return undefined;
  if (spec.classRef) return spec.classRef;
  let generated = CLASS_CACHE.get(code);
  if (!generated) {
    generated = createGraphErrorClass(spec);
    CLASS_CACHE.set(code, generated);
  }
  return generated;
}

/** `true` when a code has an explicit registry entry. */
export function isRegisteredGraphErrorCode(code: string): boolean {
  return SPEC_BY_CODE.has(code);
}
