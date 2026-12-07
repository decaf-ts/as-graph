/**
 * @module as-graph/tests/unit/graph/nodes/RssTriggerNode.test
 * @summary P4-03 unit coverage for the `core.trigger.rss` node executing a
 * `value` feed payload (no network): newest-first ordering, `since`, `limit`
 * and the `GRAPH_RSS_NO_ITEMS` failure.
 */
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";

import { RssTriggerNode } from "../../../../src/node";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

const FEED = `<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <title>Release feed</title>
    <link>https://example.test/releases</link>
    <description>Shipped things</description>
    <item>
      <title>Older</title>
      <link>https://example.test/older</link>
      <guid>urn:older</guid>
      <pubDate>Sun, 17 Mar 2024 09:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Newest</title>
      <link>https://example.test/newest</link>
      <guid>urn:newest</guid>
      <pubDate>Mon, 18 Mar 2024 11:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Middle</title>
      <link>https://example.test/middle</link>
      <guid>urn:middle</guid>
      <pubDate>Mon, 18 Mar 2024 09:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const EMPTY_FEED = `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Empty</title><link>https://example.test/empty</link><description>none</description>
</channel></rss>`;

async function run(
  parameters: Record<string, unknown>,
  value: string
): Promise<Record<string, unknown>> {
  const context = buildNodeContext("core.trigger.rss", { parameters });
  return (await executeNode(
    RssTriggerNode,
    nodeExecutionRequest({ value }),
    context
  )) as Record<string, unknown>;
}

async function graphCodeOf(
  parameters: Record<string, unknown>,
  value: string
): Promise<string> {
  try {
    await run(parameters, value);
  } catch (error) {
    return (error as { graphCode?: string }).graphCode ?? "unknown";
  }
  throw new Error("expected the node execution to reject");
}

describe("core.trigger.rss with a value feed", () => {
  it("returns items newest-first and exposes the feed metadata", async () => {
    const result = await run({ limit: 3 }, FEED);
    const items = result.items as Array<{ title: string; publishedAt?: string }>;
    expect(items.map((item) => item.title)).toEqual([
      "Newest",
      "Middle",
      "Older",
    ]);
    const payload = result.payload as { title: string; link: string };
    expect(payload.title).toBe("Newest");
    expect(result.title).toBe("Newest");
    expect(result.link).toBe("https://example.test/newest");
    expect(result.publishedAt).toBe("2024-03-18T11:00:00.000Z");
    expect(result.feed).toEqual({
      title: "Release feed",
      link: "https://example.test/releases",
      description: "Shipped things",
    });
  });

  it("filters by `since` and keeps the newest first", async () => {
    const result = await run(
      { limit: 5, since: "2024-03-18T10:00:00Z" },
      FEED
    );
    const items = result.items as Array<{ title: string }>;
    expect(items.map((item) => item.title)).toEqual(["Newest"]);
    expect(result.title).toBe("Newest");
  });

  it("honours `limit` after filtering and sorting", async () => {
    const result = await run({ limit: 2 }, FEED);
    const items = result.items as Array<{ title: string }>;
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.title)).toEqual(["Newest", "Middle"]);
  });

  it("reports GRAPH_RSS_NO_ITEMS for an empty feed", async () => {
    await expect(graphCodeOf({ limit: 1 }, EMPTY_FEED)).resolves.toBe(
      "GRAPH_RSS_NO_ITEMS"
    );
  });

  it("reports GRAPH_RSS_NO_ITEMS when every item is older than `since`", async () => {
    await expect(
      graphCodeOf({ since: "2030-01-01T00:00:00Z" }, FEED)
    ).resolves.toBe("GRAPH_RSS_NO_ITEMS");
  });
});

describe("core.trigger.rss egress guard (SAA-2972 F-2)", () => {
  const ENV = "DECAF_EGRESS_ALLOW_PRIVATE_HOSTS";
  let original: string | undefined;

  beforeAll(() => {
    original = process.env[ENV];
    delete process.env[ENV];
  });

  afterAll(() => {
    if (original === undefined) delete process.env[ENV];
    else process.env[ENV] = original;
  });

  it("blocks literal metadata/loopback/private feed urls", async () => {
    for (const url of [
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:9000/feed",
      "http://[::1]/feed",
      "http://10.0.0.1/feed",
    ]) {
      await expect(graphCodeOf({ url }, "")).resolves.toBe(
        "GRAPH_RSS_TRIGGER_FAILED"
      );
    }
  });

  it("ignores a tenant-supplied allowPrivateHosts parameter", async () => {
    await expect(
      graphCodeOf(
        { url: "http://127.0.0.1:9000/feed", allowPrivateHosts: true },
        ""
      )
    ).resolves.toBe("GRAPH_RSS_TRIGGER_FAILED");
  });
});
