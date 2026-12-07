/**
 * @module as-graph/tests/unit/graph/nodes/ICalTriggerNode.test
 * @summary P4-03 unit coverage for the `core.trigger.ical` node executing a
 * `value` calendar payload: `since` + `lookaheadDays` filtering, ascending
 * ordering, `limit` and the `GRAPH_ICAL_NO_EVENTS` failure.
 */
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";

import { ICalTriggerNode } from "../../../../src/node";
import { executeNode, nodeExecutionRequest } from "../engine-fixtures";
import { buildNodeContext } from "./node-test-utils";

const CALENDAR = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//P4-03//iCal//EN",
  "X-WR-CALNAME:Team calendar",
  "BEGIN:VEVENT",
  "UID:later",
  "SUMMARY:Later",
  "DTSTART:20240320T100000Z",
  "DTEND:20240320T110000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:sooner",
  "SUMMARY:Sooner",
  "DTSTART:20240319T100000Z",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:all-day",
  "SUMMARY:All day",
  "DTSTART;VALUE=DATE:20240321",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:outside",
  "SUMMARY:Outside window",
  "DTSTART:20240501T100000Z",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const EMPTY_CALENDAR = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//P4-03//iCal//EN",
  "END:VCALENDAR",
].join("\r\n");

async function run(
  parameters: Record<string, unknown>,
  value: string
): Promise<Record<string, unknown>> {
  const context = buildNodeContext("core.trigger.ical", { parameters });
  return (await executeNode(
    ICalTriggerNode,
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

describe("core.trigger.ical with a value calendar", () => {
  const base = {
    since: "2024-03-18T00:00:00Z",
    lookaheadDays: 30,
  };

  it("filters by since + lookaheadDays and sorts ascending", async () => {
    const result = await run({ ...base, limit: 10 }, CALENDAR);
    const events = result.events as Array<{ uid: string; start?: string }>;
    expect(events.map((event) => event.uid)).toEqual([
      "sooner",
      "later",
      "all-day",
    ]);
    expect(result.summary).toBe("Sooner");
    expect(result.start).toBe("2024-03-19T10:00:00.000Z");
    expect((result.payload as { uid: string }).uid).toBe("sooner");
    expect(result.calendar).toEqual({
      prodId: "-//P4-03//iCal//EN",
      version: "2.0",
      name: "Team calendar",
      count: 4,
    });
  });

  it("applies `limit` to the ascending window", async () => {
    const result = await run({ ...base, limit: 2 }, CALENDAR);
    const events = result.events as Array<{ uid: string }>;
    expect(events.map((event) => event.uid)).toEqual(["sooner", "later"]);
    expect(result.summary).toBe("Sooner");
  });

  it("excludes events outside the look-ahead window", async () => {
    const result = await run(
      { since: "2024-04-25T00:00:00Z", lookaheadDays: 10, limit: 10 },
      CALENDAR
    );
    const events = result.events as Array<{ uid: string }>;
    expect(events.map((event) => event.uid)).toEqual(["outside"]);
  });

  it("reports GRAPH_ICAL_NO_EVENTS for an empty calendar", async () => {
    await expect(
      graphCodeOf({ ...base, limit: 1 }, EMPTY_CALENDAR)
    ).resolves.toBe("GRAPH_ICAL_NO_EVENTS");
  });

  it("reports GRAPH_ICAL_NO_EVENTS when nothing falls in the window", async () => {
    await expect(
      graphCodeOf(
        { since: "2024-06-01T00:00:00Z", lookaheadDays: 1, limit: 1 },
        CALENDAR
      )
    ).resolves.toBe("GRAPH_ICAL_NO_EVENTS");
  });
});

describe("core.trigger.ical egress guard (SAA-2972 F-2)", () => {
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

  it("blocks literal metadata/loopback/private calendar urls", async () => {
    for (const url of [
      "http://169.254.169.254/latest/meta-data/",
      "http://127.0.0.1:9000/calendar.ics",
      "http://[::1]/calendar.ics",
      "http://10.0.0.1/calendar.ics",
    ]) {
      await expect(graphCodeOf({ url }, "")).resolves.toBe(
        "GRAPH_ICAL_TRIGGER_FAILED"
      );
    }
  });

  it("ignores a tenant-supplied allowPrivateHosts parameter", async () => {
    await expect(
      graphCodeOf(
        { url: "http://127.0.0.1:9000/calendar.ics", allowPrivateHosts: true },
        ""
      )
    ).resolves.toBe("GRAPH_ICAL_TRIGGER_FAILED");
  });
});
