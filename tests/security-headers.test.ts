import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

type HeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

const EXPECTED_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https:",
  "script-src 'self' blob: 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:"
].join("; ");

test("Next emits the complete global security-header contract", async () => {
  const moduleUrl = pathToFileURL(resolve("next.config.mjs")).href;
  const nextConfig = (await import(moduleUrl)).default as { headers(): Promise<HeaderRule[]> };
  const rules = await nextConfig.headers();
  const globalRule = rules.find((rule) => rule.source === "/:path*");

  assert.ok(globalRule, "a catch-all response-header rule exists");
  const headers = new Map(globalRule.headers.map((header) => [header.key.toLowerCase(), header.value]));
  assert.equal(headers.get("content-security-policy"), EXPECTED_CSP);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("referrer-policy"), "no-referrer");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  assert.equal(headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(headers.get("cross-origin-embedder-policy"), "require-corp");
  assert.ok(!headers.has("strict-transport-security"), "the deployment layer owns HSTS");
  assert.ok(!headers.has("access-control-allow-origin"), "there is no blanket CORS policy");
});

test("only wallet pages allow their same-origin receiving QR camera", async () => {
  const config = (await import(pathToFileURL(resolve("next.config.mjs")).href)).default;
  const rules: HeaderRule[] = await config.headers();
  const cameraRules = rules.filter(rule => rule.headers.some(header =>
    header.key.toLowerCase() === "permissions-policy" && header.value.startsWith("camera=(self),")));
  assert.deepEqual(cameraRules.map(rule => rule.source), ["/", "/market", "/test-fixtures/wallet"]);
  assert.ok(cameraRules.every(rule => rules.indexOf(rule) > rules.findIndex(global => global.source === "/:path*")));
});

test("only the playable world and its fixture enable same-origin dictation", async () => {
  const config = (await import(pathToFileURL(resolve("next.config.mjs")).href)).default;
  const rules: HeaderRule[] = await config.headers();
  assert.deepEqual(rules.flatMap(rule => rule.headers.filter(header =>
    header.key.toLowerCase() === "permissions-policy"
  ).map(header => [rule.source, header.value])), [
    ["/:path*", "camera=(), microphone=(), geolocation=()"],
    ["/", "camera=(self), microphone=(self), geolocation=()"],
    ["/market", "camera=(self), microphone=(), geolocation=()"],
    ["/test-fixtures/wallet", "camera=(self), microphone=(), geolocation=()"],
    ["/test-fixtures/player-gameplay", "camera=(), microphone=(self), geolocation=()"]
  ]);
});

test("service-worker delivery is revalidated while inheriting the global header rule", async () => {
  const moduleUrl = pathToFileURL(resolve("next.config.mjs")).href;
  const nextConfig = (await import(moduleUrl)).default as { headers(): Promise<HeaderRule[]> };
  const rules = await nextConfig.headers();
  const workerRule = rules.find((rule) => rule.source === "/sw.js");

  assert.ok(rules.some((rule) => rule.source === "/:path*"), "global headers cover /sw.js");
  assert.ok(workerRule, "the worker has a delivery-specific header rule");
  const headers = new Map(workerRule.headers.map((header) => [header.key.toLowerCase(), header.value]));
  assert.equal(headers.get("cache-control"), "no-cache, no-store, must-revalidate");
  assert.equal(headers.get("service-worker-allowed"), "/");
});

test("development permits the framework evaluator without weakening production", async () => {
  const moduleUrl = pathToFileURL(resolve("next.config.mjs")).href;
  const configModule = await import(moduleUrl) as { contentSecurityPolicy(environment: "development" | "production"): string };

  assert.match(configModule.contentSecurityPolicy("development"), /script-src 'self' blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'/);
  assert.doesNotMatch(configModule.contentSecurityPolicy("production"), /(?:^|\s)'unsafe-eval'(?:\s|;|$)/);
  assert.match(configModule.contentSecurityPolicy("production"), /'wasm-unsafe-eval'/);
  assert.match(configModule.contentSecurityPolicy("production"), /object-src 'none'/);
  assert.match(configModule.contentSecurityPolicy("production"), /frame-ancestors 'none'/);
});
