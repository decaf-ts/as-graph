/**
 * @module as-graph/node/triggers/imap
 * @summary `core.trigger.imap` node: waits for or fetches a mailbox message.
 * @description Resolves IMAP credentials from the execution context, connects
 * through {@link ImapService}, and emits the newest matching message.
 */
import { model } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import type { GraphExecutionContext } from "../../../engine/execution/GraphExecutionContext";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import { ImapService, type ImapMessage } from "@decaf-ts/integrations/comms/imap";
import {
  asBoolean,
  asNonEmptyString,
  asNumber,
  resolveNodeCredential,
} from "../../storage/support";
import { credentialSecret, credentialValue } from "../../credentials";

/** Loose input record accepted by the IMAP trigger. */
export type ImapTriggerInput = Record<string, unknown>;

/** Output of a resolved IMAP trigger. */
export interface ImapTriggerOutput {
  /** The selected message. */
  payload: ImapMessage;
  /** The selected message (alias of `payload`). */
  message: ImapMessage;
  /** Message UID. */
  uid: number;
  /** Message subject. */
  subject?: string;
  /** Sender addresses/names. */
  from: string[];
  /** ISO message date. */
  date?: string;
  /** Plain-text body. */
  text?: string;
}

/**
 * Graph trigger node that waits for or fetches an IMAP mailbox message.
 *
 * @example
 * ```typescript
 * const node = new ImapTriggerNode();
 * node.mailbox = "INBOX";
 * node.waitForNew = true;
 * ```
 */
@node("core.trigger.imap", {
  kind: "core.trigger.imap",
  category: "Trigger",
  color: "#3b82f6",
  icon: "ti-mail",
  width: 96,
  height: 96,
  labels: ["trigger", "imap", "email", "mail", "inbox"],
  metadata: {
    title: "graph.node.trigger.imap.name",
    description: "graph.node.trigger.imap.description",
    trigger: {
      type: "imap",
      mailbox: "INBOX",
      unseen: true,
    },
  },
})
@model()
export class ImapTriggerNode extends GraphNode<
  ImapTriggerInput,
  ImapTriggerOutput
> {
  /**
   * Resolves credentials and returns the newest matching message.
   *
   * @param request - The execution request supplying credential references.
   * @param context - The execution context supplying the abort signal.
   * @returns The selected message and flattened fields.
   * @throws {GraphExecutionError} `GRAPH_IMAP_HOST_REQUIRED`,
   *   `GRAPH_IMAP_CREDENTIALS_REQUIRED`, `GRAPH_IMAP_NO_MESSAGE`, or
   *   `GRAPH_IMAP_TRIGGER_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<ImapTriggerInput>,
    context: GraphExecutionContext
  ): Promise<GraphExecutionValues> {
    const secret = await resolveNodeCredential(
      context,
      request.credentials,
      "imap",
      false,
      "IMAP trigger"
    );
    const host =
      asNonEmptyString(this.host) ??
      credentialValue(secret, "host", "IMAP trigger") ??
      credentialValue(secret, "imapHost", "IMAP trigger");
    const user =
      credentialValue(secret, "user", "IMAP trigger") ??
      credentialValue(secret, "username", "IMAP trigger");
    const password = credentialSecret(
      secret,
      ["password", "pass"],
      "IMAP trigger"
    );
    const accessToken =
      credentialValue(secret, "accessToken", "IMAP trigger") ??
      credentialValue(secret, "token", "IMAP trigger");

    if (!host) {
      throw new GraphExecutionError(
        "IMAP trigger requires a host (set it or add 'host' to the imap credential)",
        "GRAPH_IMAP_HOST_REQUIRED"
      );
    }
    if (!user || (!password && !accessToken)) {
      throw new GraphExecutionError(
        "IMAP trigger requires a user and a password or access token; refusing to connect without credentials",
        "GRAPH_IMAP_CREDENTIALS_REQUIRED"
      );
    }

    const timeoutMs = asNumber(this.timeoutMs) ?? 30_000;
    const pollIntervalMs = asNumber(this.pollIntervalMs) ?? 2_000;
    const service = new ImapService({
      host,
      port: asNumber(this.port),
      secure: asBoolean(this.secure, true),
      user,
      password,
      accessToken,
      mailbox: asNonEmptyString(this.mailbox) ?? "INBOX",
      limit: asNumber(this.limit) ?? 1,
      unseen: asBoolean(this.unseen, false),
      since: asNonEmptyString(this.since),
      timeoutMs,
      pollIntervalMs,
    });

    try {
      const message =
        asBoolean(this.waitForNew, true)
          ? await service.waitForMessage(
              { timeoutMs, pollIntervalMs },
              { signal: context.abortSignal }
            )
          : (await service.fetchMessages()).at(-1);
      if (!message) {
        throw new GraphExecutionError(
          "IMAP trigger found no matching message",
          "GRAPH_IMAP_NO_MESSAGE"
        );
      }
      return {
        payload: message,
        message,
        uid: message.uid,
        subject: message.subject,
        from: message.from
          .map((entry) => entry.address ?? entry.name)
          .filter((entry): entry is string => !!entry),
        date: message.date,
        text: message.text,
      };
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      throw new GraphExecutionError(
        `IMAP trigger failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_IMAP_TRIGGER_FAILED"
      );
    }
  }

  /** Fallback input when no credential/field is configured. */
  @input({ handle: "value" })
  value?: unknown;

  /** IMAP host; can be supplied by the credential instead. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.host.label",
    placeholder: "graph.node.trigger.imap.fields.host.placeholder",
    type: "text",
  })
  @input({ handle: "host", userControlled: true })
  host?: string;

  /** IMAP port. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.port.label",
    type: "number",
  })
  @input({ handle: "port", userControlled: true })
  port?: number;

  /** Whether to use TLS; defaults to `true`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.secure.label",
    type: "checkbox",
  })
  @input({ handle: "secure", userControlled: true })
  secure?: boolean = true;

  /** Mailbox to read; defaults to `INBOX`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.mailbox.label",
    placeholder: "graph.node.trigger.imap.fields.mailbox.placeholder",
    type: "text",
  })
  @input({ handle: "mailbox", userControlled: true })
  mailbox?: string = "INBOX";

  /** Whether to fetch unseen messages only; defaults to `false`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.unseen.label",
    type: "checkbox",
  })
  @input({ handle: "unseen", userControlled: true })
  unseen?: boolean = false;

  /** ISO date lower bound for matching messages. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.since.label",
    type: "text",
  })
  @input({ handle: "since", userControlled: true })
  since?: string;

  /** Maximum number of messages to consider; defaults to 1. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.limit.label",
    type: "number",
  })
  @input({ handle: "limit", userControlled: true })
  limit?: number = 1;

  /** Whether to poll for a new message; defaults to `true`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.waitForNew.label",
    type: "checkbox",
  })
  @input({ handle: "waitForNew", userControlled: true })
  waitForNew?: boolean = true;

  /** Maximum wait time in milliseconds; defaults to 30000. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number = 30_000;

  /** Poll interval in milliseconds; defaults to 2000. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.imap.fields.pollIntervalMs.label",
    type: "number",
  })
  @input({ handle: "pollIntervalMs", userControlled: true })
  pollIntervalMs?: number = 2_000;

  /** The selected message. */
  @output({ handle: "payload" })
  payload!: ImapMessage;

  /** The selected message (alias of `payload`). */
  @output({ handle: "message" })
  message!: ImapMessage;

  /** Message UID. */
  @output({ handle: "uid" })
  uid!: number;

  /** Message subject. */
  @output({ handle: "subject" })
  subject?: string;

  /** Sender addresses/names. */
  @output({ handle: "from" })
  from!: string[];

  /** ISO message date. */
  @output({ handle: "date" })
  date?: string;

  /** Plain-text body. */
  @output({ handle: "text" })
  text?: string;
}
