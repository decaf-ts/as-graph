/* global require, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node config/script */

const config = {
  verbose: true,
   
  rootDir: __dirname,
  transform: {
    "^.+\\.ts$": "ts-jest",
    // `@decaf-ts/crypto` (pulled in transitively via
    // `@decaf-ts/integrations/nest`) requires the ESM-only `jose` package.
    // Compile jose's JS with ts-jest so it loads under the CommonJS jest
    // runtime (mirrors the crypto package's own jest config).
    "node_modules/jose/.+\\.js$": "ts-jest",
    // `@mastra/core` (the `./mastra` backend under test) is published as
    // CJS that `require`s ESM-only dependencies (`@ai-sdk/*`, `@workflow/*`).
    // Compile those JS sources with ts-jest so the Mastra driver tests load
    // under the CommonJS jest runtime.
    "node_modules/@mastra/.+\\.js$": "ts-jest",
    // The mastra `.cjs` chunks (DatasetsManager/agent/tools/workspace) call
    // dynamic `import()` (e.g. `await import("p-map")` in the datasets
    // manager). Node refuses dynamic import inside jest's VM
    // (`ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG`), so the chunks are
    // compiled through ts-jest, which rewrites the dynamic `import()` to
    // `require` under the CommonJS module target. Scoped to `node_modules/@mastra/`
    // only; mirrors the row already present in `jest.eval.config.cjs`.
    "node_modules/@mastra/.+\\.cjs$": "ts-jest",
    "node_modules/@ai-sdk/.+\\.js$": "ts-jest",
    "node_modules/@workflow/.+\\.js$": "ts-jest",
    // NestJS 12 is published as ES modules only (and reads import.meta.url).
    "node_modules/@nestjs/.+\\.js$": [
      "babel-jest",
      {
        configFile: false,
        babelrc: false,
        plugins: [
          "@babel/plugin-transform-modules-commonjs",
          require("node:path").join(__dirname, "tests/support/babel-import-meta.cjs"),
        ],
      },
    ],
    // `@decaf-ts/integrations`'s Azure/GCS blob chain resolves through the
    // concurrent umbrella workspace's own `integrations/node_modules`, where
    // `@typespec/ts-http-runtime` requires ESM-only `https-proxy-agent@9` (and
    // `agent-base`/`proxy-agent-negotiate`). Compile that chain to CommonJS so
    // suites that transitively import `@decaf-ts/integrations` can start under
    // the CommonJS jest runtime. Validated in the SAA-2539 audit (08 §8.2).
    "node_modules/.*(proxy|agent|negotiate).*\\.js$": "ts-jest",
    "node_modules/@typespec/.+\\.(js|ts)$": "ts-jest",
    "node_modules/@azure/.+\\.(js|ts)$": "ts-jest",
    "node_modules/@google-cloud/.+\\.(js|ts)$": "ts-jest",
  },
  testEnvironment: "node",
  // Live integration suites boot mastra and real services; the 5s default
  // is not enough under the coverage run's worker parallelism.
  testTimeout: 30000,
  // `npm run prepare-it-tests` writes the verified live-service endpoints to a
  // git-ignored file; load them before any suite resolves its live gate.
  setupFiles: ["<rootDir>/tests/integration/it-env.setup.cjs"],
  testRegex: "/tests/.*\\.(test|spec|e2e)\\.(ts|tsx)$",
  testPathIgnorePatterns: [
    "/node_modules/",
    "/n8n/",
    // `pdfjs-dist` (via `pdf-parse`) needs the Node VM-modules runtime for its
    // fake-worker dynamic import. Run ReadPDFNode.test.ts through
    // `jest.pdf.config.cjs` with `npm run test:unit:pdf` instead.
    "/tests/unit/graph/nodes/ReadPDFNode.test.ts",
    "/tests/integration/graph/nodes/io/ReadPDFLive.test.ts",
  ],
  transformIgnorePatterns: [
    "node_modules/(?!(jose|@mastra|@ai-sdk|@workflow|@nestjs|@typespec|@azure|@google-cloud|.*proxy.*|.*agent.*|.*negotiate.*)/)",
  ],
  // as-graph is developed inside the decaf-ts umbrella repo, where `@decaf-ts/*`
  // dependencies exist both in this package's node_modules and in the transitive
  // packages' node_modules (e.g. `@decaf-ts/integrations`). Without pinning,
  // jest loads a second copy of the stateful `@decaf-ts/decoration` Metadata
  // registry, so `@namespace(...)` writes to one copy while as-graph reads the
  // other. Pin every bare `@decaf-ts/*` import to this package's own copy so the
  // whole test graph shares one instance of each package.
  moduleNameMapper: {
    // for-nest ships its own nested `@nestjs/*` install. If `@nestjs/core` (and
    // `@nestjs/testing`) resolve there while the test boots from this package's
    // copy, the DI container holds one `Reflector` token identity and
    // `AuthInterceptor` asks for another, so module compilation fails with
    // "Nest can't resolve dependencies ... Reflector". Pin the Nest runtime to
    // this package's copy so the whole graph shares one instance.
    "^@nestjs/common$": "<rootDir>/node_modules/@nestjs/common",
    "^@nestjs/core$": "<rootDir>/node_modules/@nestjs/core",
    "^@nestjs/testing$": "<rootDir>/node_modules/@nestjs/testing",
    "^@decaf-ts/([^/]+)$": "<rootDir>/node_modules/@decaf-ts/$1",
    // The sibling `@decaf-ts/integrations` build resolves its own
    // `@google-cloud/storage` (a 8.x devDependency), whose gaxios/node-fetch
    // and simple-upload paths are incompatible with jest's CommonJS VM. The
    // package's peer range is 7.x, and this package already installs 7.x, so
    // pin the GCS client to this package's copy for the whole test graph.
    "^@google-cloud/storage$": "<rootDir>/node_modules/@google-cloud/storage",
    // `@mastra/core`'s datasets manager loads `p-map` through a dynamic
    // `import()`. After the ts-jest CommonJS rewrite above it becomes
    // `require("p-map")`, which hits p-map's ESM-only package
    // (`ERR_REQUIRE_ESM`). Map it to the shared CommonJS shim (same one the eval
    // config uses) so the eval-run integration suite can start experiments.
    "^p-map$": "<rootDir>/tests/evals/p-map.cjs",
  },
  // `TEST_TARGET=lib` retargets the source-relative imports to `lib/cjs`;
  // unset (and `dist`) keep the source-mode graph. See the resolver module.
  resolver: "<rootDir>/scripts/jest-target-resolver.cjs",
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "cjs", "json", "node"],
  collectCoverage: false,
  coverageDirectory: "./workdocs/reports/coverage",
  collectCoverageFrom: ["src/**/*.{js,jsx,ts,tsx}", "!src/bin"],
  reporters: ["default"],
  watchman: false,
  // The full suite boots real adapters/services (Redis, Postgres, Mastra,
  // Dagster) and some leave handles open, so a plain `test:all` run prints
  // "Jest did not exit" and hangs after the results are written. The release
  // gate (`coverage` / `test:dist`) must terminate once the run completes.
  forceExit: true,
};

// eslint-disable-next-line no-undef
module.exports = config;
