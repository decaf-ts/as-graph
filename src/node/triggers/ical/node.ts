/**
 * @module as-graph/node/triggers/ical
 * @summary `core.trigger.ical` node: emits the next upcoming iCalendar event.
 * @description Fetches or parses an iCalendar source, filters events to a
 * look-ahead window, and emits the earliest event plus the calendar summary.
 */
import { model } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../base";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { GraphExecutionError } from "../../../engine/errors/GraphExecutionError";
import {
  ICalService,
  type ICalCalendar,
  type ICalEvent,
} from "@decaf-ts/integrations/triggers/ical";
import { asNonEmptyString, asNumber } from "../../storage/support";

/** Loose input record accepted by the iCalendar trigger. */
export type ICalTriggerInput = Record<string, unknown>;

/** Output of a resolved iCalendar trigger. */
export interface ICalTriggerOutput {
  /** The earliest selected event. */
  payload: ICalEvent;
  /** The earliest selected event (alias of `payload`). */
  event: ICalEvent;
  /** Event summary, when present. */
  summary?: string;
  /** ISO event start. */
  start?: string;
  /** ISO event end. */
  end?: string;
  /** All events inside the look-ahead window, sorted by start. */
  events: ICalEvent[];
  /** Calendar metadata and total event count. */
  calendar: Pick<ICalCalendar, "prodId" | "version" | "name"> & {
    count: number;
  };
}

function startOf(event: ICalEvent): number {
  const parsed = event.start ? Date.parse(event.start) : Number.NaN;
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
}

/**
 * Graph trigger node that emits the next upcoming iCalendar event.
 *
 * @example
 * ```typescript
 * const node = new ICalTriggerNode();
 * node.url = "https://example.com/calendar.ics";
 * node.lookaheadDays = 7;
 * ```
 */
@node("core.trigger.ical", {
  kind: "core.trigger.ical",
  category: "Trigger",
  color: "#3b82f6",
  icon: "ti-calendar-event",
  width: 96,
  height: 96,
  labels: ["trigger", "ical", "icalendar", "calendar", "events"],
  metadata: {
    title: "graph.node.trigger.ical.name",
    description: "graph.node.trigger.ical.description",
    trigger: {
      type: "ical",
      lookaheadDays: 30,
      limit: 1,
    },
  },
})
@model()
export class ICalTriggerNode extends GraphNode<
  ICalTriggerInput,
  ICalTriggerOutput
> {
  /**
   * Fetches or parses the calendar and selects the next event.
   *
   * @param request - The execution request carrying a `value` URL or iCalendar
   *   source fallback.
   * @returns The selected event and calendar summary.
   * @throws {GraphExecutionError} `GRAPH_ICAL_SINCE_INVALID` for a bad `since`,
   *   `GRAPH_ICAL_NO_EVENTS` when the window is empty, or
   *   `GRAPH_ICAL_TRIGGER_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<ICalTriggerInput>
  ): Promise<GraphExecutionValues> {
    const service = new ICalService({
      timeoutMs: asNumber(this.timeoutMs) ?? 15_000,
    });
    const value = asNonEmptyString(request?.inputs?.["value"]);
    const configuredUrl = asNonEmptyString(this.url);
    const isSource = value?.toUpperCase().includes("BEGIN:VCALENDAR");
    const url = configuredUrl ?? (value && !isSource ? value : undefined);

    try {
      const calendar = isSource
        ? service.parse(value as string)
        : await service.fetchCalendar(url);
      const sinceText = asNonEmptyString(this.since);
      const since = sinceText ? Date.parse(sinceText) : Date.now();
      if (Number.isNaN(since)) {
        throw new GraphExecutionError(
          `iCalendar trigger 'since' value '${sinceText}' is not a valid date`,
          "GRAPH_ICAL_SINCE_INVALID"
        );
      }
      const lookaheadDays = Math.max(0, asNumber(this.lookaheadDays) ?? 30);
      const until = since + lookaheadDays * 86_400_000;
      const limit = Math.max(1, Math.floor(asNumber(this.limit) ?? 1));
      const events = calendar.events
        .filter((event) => {
          const start = startOf(event);
          return start >= since && start <= until;
        })
        .sort((left, right) => startOf(left) - startOf(right))
        .slice(0, limit);
      const event = events[0];
      if (!event) {
        throw new GraphExecutionError(
          "iCalendar trigger found no upcoming events in the look-ahead window",
          "GRAPH_ICAL_NO_EVENTS"
        );
      }
      return {
        payload: event,
        event,
        summary: event.summary,
        start: event.start,
        end: event.end,
        events,
        calendar: {
          prodId: calendar.prodId,
          version: calendar.version,
          name: calendar.name,
          count: calendar.events.length,
        },
      };
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      throw new GraphExecutionError(
        `iCalendar trigger failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_ICAL_TRIGGER_FAILED"
      );
    }
  }

  /** Fallback input: a calendar URL or inline iCalendar source. */
  @input({ handle: "value" })
  value?: unknown;

  /** Calendar URL to fetch when no inline source is supplied. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.ical.fields.url.label",
    placeholder: "graph.node.trigger.ical.fields.url.placeholder",
    type: "text",
  })
  @input({ handle: "url", userControlled: true })
  url?: string;

  /** ISO date marking the start of the look-ahead window; defaults to now. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.ical.fields.since.label",
    type: "text",
  })
  @input({ handle: "since", userControlled: true })
  since?: string;

  /** Number of days to look ahead; defaults to 30. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.ical.fields.lookaheadDays.label",
    type: "number",
  })
  @input({ handle: "lookaheadDays", userControlled: true })
  lookaheadDays?: number = 30;

  /** Maximum number of events to emit; defaults to 1. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.ical.fields.limit.label",
    type: "number",
  })
  @input({ handle: "limit", userControlled: true })
  limit?: number = 1;

  /** Fetch timeout in milliseconds; defaults to 15000. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.ical.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number = 15_000;

  /** The earliest selected event. */
  @output({ handle: "payload" })
  payload!: ICalEvent;

  /** The earliest selected event (alias of `payload`). */
  @output({ handle: "event" })
  event!: ICalEvent;

  /** Event summary. */
  @output({ handle: "summary" })
  summary?: string;

  /** ISO event start. */
  @output({ handle: "start" })
  start?: string;

  /** ISO event end. */
  @output({ handle: "end" })
  end?: string;

  /** All events inside the look-ahead window. */
  @output({ handle: "events" })
  events!: ICalEvent[];

  /** Calendar metadata and total event count. */
  @output({ handle: "calendar" })
  calendar!: ICalTriggerOutput["calendar"];
}
