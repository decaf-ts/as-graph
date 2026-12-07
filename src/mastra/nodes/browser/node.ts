/**
 * @module as-graph/mastra/nodes/browser
 * @summary First-class browser automation node (P2-05 / report 05 §2.5).
 * @description Authors a browser profile on the canvas and drives a reusable
 * browser service: launch/close, navigate, snapshot, screenshot, click, fill,
 * press, select, wait, evaluate, tabs, and cookies. The node carries a JSON-safe
 * browser configuration only and delegates execution to the reusable
 * {@link BrowserService} from `@decaf-ts/integrations`; a host may inject a
 * run-scoped browser runtime/service instead. An unbound provider fails closed
 * with a typed error — a page or result is never fabricated.
 */
import { model, option } from "@decaf-ts/decorator-validation";
import { uielement } from "@decaf-ts/ui-decorators";
import {
  BrowserService,
  BrowserValidationError,
  BROWSER_ACTIONS,
  BROWSER_PROVIDERS,
  BROWSER_SCOPES,
  BROWSER_WAIT_STATES,
  browserConfigFromParameters,
  browserResourceDescriptorOf,
  normalizeBrowserConfig,
  type BrowserAction,
  type BrowserConfig,
  type BrowserCookie,
  type BrowserDriver,
  type BrowserProviderId,
  type BrowserResourceDescriptor,
  type BrowserScope,
  type BrowserScreenshot,
  type BrowserSnapshot,
  type BrowserTabState,
  type BrowserWaitState,
} from "@decaf-ts/integrations/browser";
import { input, node, output } from "../../../shared/graph";
import { GraphNode } from "../../../node/base";
import type { GraphWorkflowDocument } from "../../../shared/graph/document/GraphWorkflowDocument";
import type {
  GraphExecutionValues,
  GraphNodeExecutionRequest,
} from "../../../engine/types";
import { mastraNodeRuntimeOf } from "../MastraNodeExecutionServices";
import {
  MASTRA_IO_BROWSER_CATEGORY,
  MASTRA_IO_BROWSER_KIND,
} from "./constants";

/** Inputs accepted by the browser node. */
export type BrowserNodeInput = Record<string, unknown>;

/** Outputs produced by the browser node. */
export interface BrowserNodeOutput {
  /** JSON-safe descriptor of the resolved browser profile. */
  resource: BrowserResourceDescriptor;
  /** The action that ran (`launched`, `navigated`, `snapshot`, …). */
  status?: string;
  /** Current page url. */
  url?: string;
  /** Current page title. */
  title?: string;
  /** Open tabs. */
  tabs?: BrowserTabState[];
  /** Page snapshot (text/html/screenshot). */
  snapshot?: BrowserSnapshot;
  /** Screenshot payload. */
  screenshot?: BrowserScreenshot;
  /** Raw evaluate result or selected values. */
  result?: unknown;
  /** Browser cookies. */
  cookies?: BrowserCookie[];
}

/**
 * Optional run-scoped browser runtime injected by a host. When present, the
 * node delegates the whole action to it (the host owns the live browser); the
 * node's built-in service then runs only its default in-process path.
 */
export interface MastraBrowserNodeRuntime {
  execute(
    nodeId: string,
    config: BrowserConfig,
    inputs: Record<string, unknown>,
    document?: GraphWorkflowDocument,
    signal?: AbortSignal
  ): Promise<GraphExecutionValues>;
}

interface BrowserNodeServices {
  browser?: MastraBrowserNodeRuntime;
  browserService?: BrowserService;
  browserDriver?: BrowserDriver;
}

function browserServicesOf(
  request: GraphNodeExecutionRequest<BrowserNodeInput>
): BrowserNodeServices | undefined {
  return mastraNodeRuntimeOf(request)?.services as
    | BrowserNodeServices
    | undefined;
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    const text = textOf(value);
    if (text !== undefined) return text;
  }
  return undefined;
}

function stringListOf(value: unknown): string[] | undefined {
  if (typeof value === "string" && value.trim() !== "") return [value.trim()];
  if (!Array.isArray(value)) return undefined;
  const list = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return list.length ? list : undefined;
}

function cookieListOf(value: unknown): BrowserCookie[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value as BrowserCookie[];
}

/**
 * Browser node (`core.io.browser`): drives a browser profile through a
 * reusable browser service.
 */
@node(MASTRA_IO_BROWSER_KIND, {
  kind: MASTRA_IO_BROWSER_KIND,
  category: MASTRA_IO_BROWSER_CATEGORY,
  color: "#0ea5e9",
  icon: "ti-world",
  width: 168,
  height: 132,
  labels: ["io", "browser", "automation", "web", "agent"],
  metadata: {
    title: "graph.node.io.browser.name",
    description: "graph.node.io.browser.description",
  },
})
@model()
export class BrowserNode extends GraphNode<BrowserNodeInput, BrowserNodeOutput> {
  /**
   * Executes the configured browser action through the injected runtime or the
   * reusable {@link BrowserService}.
   *
   * @param request - The execution request carrying the action inputs.
   * @returns The action output (status, url, snapshot, screenshot, …).
   */
  override async execute(
    request: GraphNodeExecutionRequest<BrowserNodeInput>
  ): Promise<GraphExecutionValues> {
    const parameters = { ...this.browserParameters() };
    delete parameters["allowPrivateHosts"];
    const config = normalizeBrowserConfig(
      browserConfigFromParameters(parameters, request.nodeId),
      { allowPrivateHosts: false }
    );
    const services = browserServicesOf(request);
    const mastra = mastraNodeRuntimeOf(request);
    if (services?.browser) {
      return services.browser.execute(
        request.nodeId,
        config,
        request.inputs ?? {},
        mastra?.document,
        mastra?.signal
      );
    }

    const service =
      services?.browserService ??
      new BrowserService({
        ...(services?.browserDriver
          ? { driver: services.browserDriver }
          : {}),
      });
    const ownsService =
      !services?.browserService && !services?.browserDriver;
    const action = (this.action ?? "snapshot") as BrowserAction;
    const keepsBrowser = this.keepAlive === true ||
      action === "launch" ||
      action === "close";

    try {
      return await this.runAction(
        service,
        config,
        action,
        request.inputs ?? {},
        mastra?.signal
      );
    } finally {
      if (ownsService && !keepsBrowser) {
        try {
          await service.close();
        } catch {
          // The per-run browser is best-effort closing after the action.
        }
      }
    }
  }

  private async runAction(
    service: BrowserService,
    config: BrowserConfig,
    action: BrowserAction,
    inputs: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<GraphExecutionValues> {
    const options = signal ? { signal } : {};
    const resource = browserResourceDescriptorOf(config);
    const url = firstText(this.urlInput, inputs["url"]);
    const selector = firstText(this.selectorInput, inputs["selector"]);
    const value = firstText(this.valueInput, inputs["value"]);
    const key = firstText(this.keyInput, inputs["key"]);
    const expression = firstText(this.expressionInput, inputs["expression"]);
    const values =
      stringListOf(this.valuesInput) ?? stringListOf(inputs["values"]);
    const cookies =
      cookieListOf(this.cookiesInput) ?? cookieListOf(inputs["cookies"]);

    switch (action) {
      case "launch":
        return this.project(await service.launch(config), resource);
      case "close":
        return this.project(await service.close(), resource);
      case "navigate":
        return this.project(
          await service.navigate(
            config,
            this.requireUrl(url, "navigate"),
            undefined,
            options
          ),
          resource
        );
      case "snapshot":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.snapshot(config, undefined, {
            ...options,
            includeText: this.includeText !== false,
            includeHtml: this.includeHtml === true,
          }),
          resource
        );
      case "screenshot":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.screenshot(config, undefined, {
            ...options,
            fullPage: this.fullPage === true,
          }),
          resource
        );
      case "click":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.click(
            config,
            this.requireSelector(selector, "click"),
            undefined,
            options
          ),
          resource
        );
      case "fill":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.fill(
            config,
            this.requireSelector(selector, "fill"),
            value ?? "",
            undefined,
            options
          ),
          resource
        );
      case "press":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.press(
            config,
            this.requireText(key, "key", "press"),
            undefined,
            { ...options, ...(selector ? { selector } : {}) }
          ),
          resource
        );
      case "select":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.selectOption(
            config,
            this.requireSelector(selector, "select"),
            values,
            undefined,
            options
          ),
          resource
        );
      case "waitFor":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.waitFor(
            config,
            this.requireSelector(selector, "waitFor"),
            undefined,
            {
              ...options,
              ...(this.waitState ? { state: this.waitState } : {}),
            }
          ),
          resource
        );
      case "evaluate":
        if (url) await service.navigate(config, url, undefined, options);
        return this.project(
          await service.evaluate(
            config,
            this.requireText(expression, "expression", "evaluate"),
            undefined,
            options
          ),
          resource
        );
      case "tabs":
        return this.project(await service.tabs(config), resource);
      case "cookies":
        return this.project(await service.cookies(config), resource);
      case "setCookies":
        return this.project(
          await service.setCookies(
            config,
            this.requireCookies(cookies)
          ),
          resource
        );
      default:
        throw new BrowserValidationError(
          `Browser action '${String(action)}' is not supported`
        );
    }
  }

  private project(
    result: Awaited<ReturnType<BrowserService["snapshot"]>>,
    resource: BrowserResourceDescriptor
  ): GraphExecutionValues {
    return { ...result, resource };
  }

  private requireUrl(url: string | undefined, action: string): string {
    if (!url) {
      throw new BrowserValidationError(
        `Browser action '${action}' requires a non-empty url`
      );
    }
    return url;
  }

  private requireSelector(
    selector: string | undefined,
    action: string
  ): string {
    if (!selector) {
      throw new BrowserValidationError(
        `Browser action '${action}' requires a non-empty selector`
      );
    }
    return selector;
  }

  private requireText(
    value: string | undefined,
    field: string,
    action: string
  ): string {
    if (!value) {
      throw new BrowserValidationError(
        `Browser action '${action}' requires a non-empty ${field}`
      );
    }
    return value;
  }

  private requireCookies(
    cookies: BrowserCookie[] | undefined
  ): BrowserCookie[] {
    if (!cookies || cookies.length === 0) {
      throw new BrowserValidationError(
        "Browser action 'setCookies' requires a cookies array"
      );
    }
    return cookies;
  }

  /**
   * Returns the node's own fields as the browser parameter record.
   *
   * @returns A shallow view of the node's configurable properties.
   */
  browserParameters(): Record<string, unknown> {
    return this as unknown as Record<string, unknown>;
  }

  /** Stable id of the browser profile. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.browserId.label",
    type: "text",
  })
  @input({ handle: "browserId", userControlled: true })
  browserId?: string;

  /** Human-readable profile name. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.name.label",
    type: "text",
  })
  @input({ handle: "name", userControlled: true })
  name?: string;

  /** Human-readable profile description. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.description.label",
    type: "textarea",
  })
  @input({ handle: "description", userControlled: true })
  description?: string;

  /** Browser provider to launch. */
  @option([...BROWSER_PROVIDERS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.provider.label",
    type: "select",
  })
  @input({ handle: "provider", userControlled: true })
  provider?: BrowserProviderId;

  /** Whether to launch headless. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.headless.label",
    type: "boolean",
  })
  @input({ handle: "headless", userControlled: true })
  headless?: boolean;

  /** Viewport width in pixels. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.viewportWidth.label",
    type: "number",
  })
  @input({ handle: "viewportWidth", userControlled: true })
  viewportWidth?: number;

  /** Viewport height in pixels. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.viewportHeight.label",
    type: "number",
  })
  @input({ handle: "viewportHeight", userControlled: true })
  viewportHeight?: number;

  /** Whether the viewport matches the window size. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.viewportWindow.label",
    type: "boolean",
  })
  @input({ handle: "viewportWindow", userControlled: true })
  viewportWindow?: boolean;

  /** Default action timeout in milliseconds. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.timeout.label",
    type: "number",
  })
  @input({ handle: "timeout", userControlled: true })
  timeout?: number;

  /** Browser lifecycle scope (`shared` or `run`). */
  @option([...BROWSER_SCOPES])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.scope.label",
    type: "select",
  })
  @input({ handle: "scope", userControlled: true })
  scope?: BrowserScope;

  /** CDP endpoint URL for an already-running browser. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.cdpUrl.label",
    type: "text",
  })
  @input({ handle: "cdpUrl", userControlled: true })
  cdpUrl?: string;

  /** Path to the browser executable. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.executablePath.label",
    type: "text",
  })
  @input({ handle: "executablePath", userControlled: true })
  executablePath?: string;

  /** Path to a persistent browser profile. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.profilePath.label",
    type: "text",
  })
  @input({ handle: "profilePath", userControlled: true })
  profilePath?: string;

  /** Browser locale. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.locale.label",
    type: "text",
  })
  @input({ handle: "locale", userControlled: true })
  locale?: string;

  /** Browser timezone. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.timezone.label",
    type: "text",
  })
  @input({ handle: "timezone", userControlled: true })
  timezone?: string;

  /** Browser user agent override. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.userAgent.label",
    type: "text",
  })
  @input({ handle: "userAgent", userControlled: true })
  userAgent?: string;

  /** Whether private network hosts are permitted (forced off in execution). */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.allowPrivateHosts.label",
    type: "boolean",
  })
  @input({ handle: "allowPrivateHosts", userControlled: true })
  allowPrivateHosts?: boolean;

  /** Opaque browser metadata forwarded to the service. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.metadata.label",
    type: "object",
  })
  @input({ handle: "metadata", userControlled: true, type: "object" })
  metadata?: Record<string, unknown>;

  /** Action to perform; defaults to `snapshot`. */
  @option([...BROWSER_ACTIONS])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.action.label",
    type: "select",
  })
  @input({ handle: "action", userControlled: true })
  action: BrowserAction = "snapshot";

  /** Whether snapshots include page text; defaults to `true`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.includeText.label",
    type: "boolean",
  })
  @input({ handle: "includeText", userControlled: true })
  includeText?: boolean = true;

  /** Whether snapshots include page HTML; defaults to `false`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.includeHtml.label",
    type: "boolean",
  })
  @input({ handle: "includeHtml", userControlled: true })
  includeHtml?: boolean = false;

  /** Whether screenshots capture the full page; defaults to `false`. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.fullPage.label",
    type: "boolean",
  })
  @input({ handle: "fullPage", userControlled: true })
  fullPage?: boolean = false;

  /** Load state to wait for before acting. */
  @option([...BROWSER_WAIT_STATES])
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.waitState.label",
    type: "select",
  })
  @input({ handle: "waitState", userControlled: true })
  waitState?: BrowserWaitState;

  /** Whether the browser stays open after the action. */
  @uielement("ngx-decaf-crud-field", {
    label: "graph.node.io.browser.fields.keepAlive.label",
    type: "boolean",
  })
  @input({ handle: "keepAlive", userControlled: true })
  keepAlive?: boolean;

  /** Runtime URL input. */
  @input({ handle: "url" })
  urlInput?: unknown;

  /** Runtime selector input. */
  @input({ handle: "selector" })
  selectorInput?: unknown;

  /** Runtime value input. */
  @input({ handle: "value" })
  valueInput?: unknown;

  /** Runtime key input. */
  @input({ handle: "key" })
  keyInput?: unknown;

  /** Runtime values input. */
  @input({ handle: "values" })
  valuesInput?: unknown;

  /** Runtime evaluate expression input. */
  @input({ handle: "expression" })
  expressionInput?: unknown;

  /** Runtime cookies input. */
  @input({ handle: "cookies" })
  cookiesInput?: unknown;

  /** JSON-safe descriptor of the resolved browser profile. */
  @output({ handle: "resource" })
  resource?: BrowserResourceDescriptor;

  /** The action that ran. */
  @output({ handle: "status" })
  statusOut?: string;

  /** Current page url. */
  @output({ handle: "url" })
  urlOut?: string;

  /** Current page title. */
  @output({ handle: "title" })
  titleOut?: string;

  /** Open tabs. */
  @output({ handle: "tabs" })
  tabsOut?: BrowserTabState[];

  /** Page snapshot. */
  @output({ handle: "snapshot" })
  snapshotOut?: BrowserSnapshot;

  /** Screenshot payload. */
  @output({ handle: "screenshot" })
  screenshotOut?: BrowserScreenshot;

  /** Raw evaluate result or selected values. */
  @output({ handle: "result" })
  resultOut?: unknown;

  /** Browser cookies. */
  @output({ handle: "cookies" })
  cookiesOut?: BrowserCookie[];
}

/** Built-in browser node registrations. */
export const GRAPH_IO_BROWSER_NODES = [BrowserNode] as const;
