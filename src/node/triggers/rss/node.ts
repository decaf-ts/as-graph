/**
 * @module as-graph/node/triggers/rss
 * @summary `core.trigger.rss` node: emits the newest RSS/Atom feed item.
 * @description Fetches or parses a feed, filters by `since`, sorts newest first,
 * and emits the selected item plus feed metadata.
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
  RssService,
  type Feed,
  type FeedItem,
} from "@decaf-ts/integrations/triggers/rss";
import { asNonEmptyString, asNumber } from "../../storage/support";

/** Loose input record accepted by the RSS trigger. */
export type RssTriggerInput = Record<string, unknown>;

/** Output of a resolved RSS trigger. */
export interface RssTriggerOutput {
  /** The selected feed item. */
  payload: FeedItem;
  /** The selected feed item (alias of `payload`). */
  item: FeedItem;
  /** Item title. */
  title?: string;
  /** Item link. */
  link?: string;
  /** ISO publication/update timestamp. */
  publishedAt?: string;
  /** All items considered, newest first. */
  items: FeedItem[];
  /** Feed-level metadata. */
  feed: Pick<Feed, "title" | "link" | "description">;
}

function timestampOf(item: FeedItem): number {
  const value = item.publishedAt ?? item.updatedAt;
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Graph trigger node that emits the newest RSS/Atom feed item.
 *
 * @example
 * ```typescript
 * const node = new RssTriggerNode();
 * node.url = "https://example.com/feed.xml";
 * node.limit = 3;
 * ```
 */
@node("core.trigger.rss", {
  kind: "core.trigger.rss",
  category: "Trigger",
  color: "#3b82f6",
  icon: "ti-rss",
  width: 96,
  height: 96,
  labels: ["trigger", "rss", "feed", "atom", "news"],
  metadata: {
    title: "graph.node.trigger.rss.name",
    description: "graph.node.trigger.rss.description",
    trigger: {
      type: "rss",
      limit: 1,
    },
  },
})
@model()
export class RssTriggerNode extends GraphNode<
  RssTriggerInput,
  RssTriggerOutput
> {
  /**
   * Fetches or parses the feed and selects the newest item.
   *
   * @param request - The execution request carrying a `value` URL or XML source.
   * @returns The selected item and feed metadata.
   * @throws {GraphExecutionError} `GRAPH_RSS_NO_ITEMS` when nothing matches, or
   *   `GRAPH_RSS_TRIGGER_FAILED`.
   */
  override async execute(
    request: GraphNodeExecutionRequest<RssTriggerInput>
  ): Promise<GraphExecutionValues> {
    const service = new RssService({
      timeoutMs: asNumber(this.timeoutMs) ?? 15_000,
    });
    const value = asNonEmptyString(request?.inputs?.["value"]);
    const configuredUrl = asNonEmptyString(this.url);
    const url = configuredUrl ?? (value && !value.trim().startsWith("<") ? value : undefined);
    const source = value && value.trim().startsWith("<") ? value : undefined;

    try {
      const feed = source
        ? service.parse(source)
        : await service.fetchFeed(url);
      const since = asNonEmptyString(this.since);
      const sinceTime = since ? Date.parse(since) : Number.NaN;
      const filtered = Number.isNaN(sinceTime)
        ? feed.items
        : feed.items.filter((item) => timestampOf(item) > sinceTime);
      const limit = Math.max(1, Math.floor(asNumber(this.limit) ?? 1));
      const items = [...filtered]
        .sort((left, right) => timestampOf(right) - timestampOf(left))
        .slice(0, limit);
      const item = items[0];
      if (!item) {
        throw new GraphExecutionError(
          "RSS trigger found no feed items",
          "GRAPH_RSS_NO_ITEMS"
        );
      }
      return {
        payload: item,
        item,
        title: item.title,
        link: item.link,
        publishedAt: item.publishedAt ?? item.updatedAt,
        items,
        feed: {
          title: feed.title,
          link: feed.link,
          description: feed.description,
        },
      };
    } catch (error) {
      if (error instanceof GraphExecutionError) throw error;
      throw new GraphExecutionError(
        `RSS trigger failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "GRAPH_RSS_TRIGGER_FAILED"
      );
    }
  }

  /** Fallback input: a feed URL or inline XML source. */
  @input({ handle: "value" })
  value?: unknown;

  /** Feed URL to fetch when no inline source is supplied. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.rss.fields.url.label",
    placeholder: "graph.node.trigger.rss.fields.url.placeholder",
    type: "text",
  })
  @input({ handle: "url", userControlled: true })
  url?: string;

  /** Maximum number of items to emit; defaults to 1. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.rss.fields.limit.label",
    type: "number",
  })
  @input({ handle: "limit", userControlled: true })
  limit?: number = 1;

  /** ISO date lower bound; only newer items are considered. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.rss.fields.since.label",
    type: "text",
  })
  @input({ handle: "since", userControlled: true })
  since?: string;

  /** Fetch timeout in milliseconds; defaults to 15000. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.trigger.rss.fields.timeoutMs.label",
    type: "number",
  })
  @input({ handle: "timeoutMs", userControlled: true })
  timeoutMs?: number = 15_000;

  /** The selected feed item. */
  @output({ handle: "payload" })
  payload!: FeedItem;

  /** The selected feed item (alias of `payload`). */
  @output({ handle: "item" })
  item!: FeedItem;

  /** Item title. */
  @output({ handle: "title" })
  title?: string;

  /** Item link. */
  @output({ handle: "link" })
  link?: string;

  /** ISO publication/update timestamp. */
  @output({ handle: "publishedAt" })
  publishedAt?: string;

  /** All items considered, newest first. */
  @output({ handle: "items" })
  items!: FeedItem[];

  /** Feed-level metadata. */
  @output({ handle: "feed" })
  feed!: RssTriggerOutput["feed"];
}
