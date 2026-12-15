/**
 * Jest configuration for the long-running performance suite.
 *
 * The base config excludes `tests/performance/` so the functional `test:*`
 * suites stay fast; this config lifts that exclusion and targets only the
 * `@decaf-ts/for-testing` performance scenarios. Run with
 * `npm run test:performance`.
 *
 * @module as-graph/jest.performance.config
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports,no-undef
const base = require("./jest.config.cjs");

const config = {
  ...base,
  testPathIgnorePatterns: ["/node_modules/", "/n8n/"],
  testRegex: "/tests/performance/.*\\.test\\.ts$",
};

// eslint-disable-next-line no-undef
module.exports = config;
