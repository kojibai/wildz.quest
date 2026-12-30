import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { workerDeploymentPlugin } from "./scripts/worker-deployment-plugin.mjs";
import { compactGameScripts, groupGameEntryModules } from "./scripts/game-entry-chunks.mjs";
import {isolateMarketValueWorker} from './scripts/market-value-worker-bundle.mjs';

const root = dirname(fileURLToPath(import.meta.url));

export function contentSecurityPolicy(environment, game = false) {
  const music = game ? " https://m4s3cyatbgcduvfo.public.blob.vercel-storage.com/catalog/v1/" : "";
  const scripts = environment === "development"
    ? "script-src 'self' blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'"
    : "script-src 'self' blob: 'unsafe-inline' 'wasm-unsafe-eval'";
  return `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self' https:; ${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:; worker-src 'self' blob:; manifest-src 'self'; media-src 'self' blob:${music}`;
}

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy(process.env.NODE_ENV === "development" ? "development" : "production")
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()"
  },
  {
    key: "Referrer-Policy",
    value: "no-referrer"
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff"
  },
  {
    key: "X-Frame-Options",
    value: "DENY"
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin"
  },
  {
    key: "Cross-Origin-Embedder-Policy",
    value: "require-corp"
  },
  {
    key: "X-Permitted-Cross-Domain-Policies",
    value: "none"
  }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The application coordinate is public; client secrets and tokens stay server-only.
  env: {
    NEXT_PUBLIC_RECEIZ_NATIVE_APPLICATION_ID: process.env.RECEIZ_CLIENT_ID ?? process.env.RECEIZ_APPLICATION_ID ?? ""
  },
  outputFileTracingRoot: root,
  // The Receiz verifier's Node worker starts itself via __filename.
  // Bundling it starts a Next chunk instead, leaving verification pending.
  serverExternalPackages: ["web-worker"],
  outputFileTracingExcludes: {
    "/*": [
      // Compiler caches are build inputs, never serverless runtime files.
      // Tracing them multiplies gigabytes across Vercel function packages.
      ".next/cache/**/*",
      ".git/**/*",
      ".playwright-cli/**/*",
      ".pnpm-store/**/*",
      ".test-build/**/*",
      ".worktrees/**/*",
      "ai-skills/**/*",
      "docs/**/*",
      "output/**/*",
      "tests/**/*",
      "tmp/**/*",
      "vendor/**/*"
    ]
  },
  reactStrictMode: true,
  webpack(config, { isServer, webpack, buildId, config: nextOptions }) {
    if (config.cache?.type === "filesystem") {
      // Patched packages can change exports while keeping their published version.
      const dependencyDigest = createHash("sha256").update(readFileSync(new URL("./pnpm-lock.yaml", import.meta.url))).digest("hex");
      config.cache.version = `${config.cache.version ?? ""}|${dependencyDigest}`;
    }
    config.plugins.push(new webpack.DefinePlugin({
      "process.env.NEXT_PUBLIC_WILDZ_SHELL_ASSET_MANIFEST": JSON.stringify(`/_next/static/${buildId}/wildz-shell-assets.json`)
    }));
    if (!isServer) {
      if (config.mode === "production") groupGameEntryModules(config.optimization?.splitChunks);
      if (config.mode === "production") config.plugins.push(compactGameScripts());
      isolateMarketValueWorker(config.optimization?.splitChunks);
      config.module.rules.push({
        test: /[\\/]phonemizer[\\/]dist[\\/]phonemizer\.js$/,
        enforce: "pre",
        loader: fileURLToPath(new URL("./scripts/phonemizer-stream-loader.mjs", import.meta.url))
      });
      config.plugins.push(workerDeploymentPlugin(webpack, nextOptions.deploymentId, buildId));
      // SDK v119 exposes its Node-only compilers through @receiz/sdk/compiler.
      // Keep those unused compiler built-ins outside client bundles until the
      // package publishes a dedicated browser export condition.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.slice("node:".length);
        })
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        assert: false,
        "assert/strict": false,
        crypto: false,
        fs: false,
        "fs/promises": false,
        path: false,
        test: false
      };
    }
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders
      },
      ...["/", "/market", "/test-fixtures/wallet"].map(source => ({
        source,
        headers: [
          { key: "Permissions-Policy", value: source === "/" ? "camera=(self), microphone=(self), geolocation=()" : "camera=(self), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy(process.env.NODE_ENV, source === "/")
            + "; frame-src 'self' https://receiz.com" }
        ]
      })),
      {
        source: "/test-fixtures/player-gameplay",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }]
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate"
          },
          {
            key: "Service-Worker-Allowed",
            value: "/"
          }
        ]
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, must-revalidate"
          }
        ]
      }
    ];
  }
};

export default nextConfig;
