import { createHash } from "node:crypto";

// Test fixture entry points import different pieces of the world. Without
// grouping, each combination becomes a separate script on the real game.
// Only coalesce modules already required together by the same public pages.
// Leave workers, dynamic imports, framework modules and CSS to Next.
export function groupGameEntryModules(splitChunks) {
  if (!splitChunks?.cacheGroups) return;
  const groups = new WeakMap();
  splitChunks.cacheGroups.wildzGame = {
    priority: 20,
    test(module, { chunkGraph }) {
      if (!module.type?.startsWith("javascript/") ||
          !/[/\\]src[/\\](features|lib)[/\\]/.test(module.nameForCondition?.() ?? "")) return false;
      const pages = [];
      for (const chunk of chunkGraph.getModuleChunksIterable(module)) {
        if (!chunk.canBeInitial() || !chunk.name?.startsWith("app/")) return false;
        if (!chunk.name.startsWith("app/test-fixtures/")) pages.push(chunk.name);
      }
      const game = pages.includes("app/page") && pages.includes("app/market/page");
      const profile = pages.includes("app/[username]/page") && pages.includes("app/u/[handle]/page");
      if (!game && !profile) return false;
      groups.set(module, createHash("sha256").update(pages.sort().join("|")).digest("hex").slice(0, 16));
      return true;
    },
    name(module) {
      return "wildz-game-" + groups.get(module);
    }
  };
}

// Inspect the final graph after Next's vendor and shared chunk splitting.
// Only combine JavaScript already requested together by the public pages.
// Keep runtimes, entry points, CSS and asynchronous consumers separate.
export function compactGameScripts() {
  const name = "WildzGameScripts";
  return { apply(compiler) {
    compiler.hooks.thisCompilation.tap(name, compilation => {
      compilation.hooks.optimizeChunks.tap({ name, stage: 30 }, chunks => {
        const graph = compilation.chunkGraph;
        const buckets = new Map();
        const groupIds = new Map();
        for (const chunk of chunks) {
          if (!chunk.canBeInitial() || chunk.hasRuntime() || graph.getNumberOfEntryModules(chunk)) continue;
          const groups = [...chunk.groupsIterable];
          const pages = groups.filter(group => group.isInitial()).map(group => group.name);
          if (!pages.includes("app/page") || !pages.includes("app/market/page")) continue;
          if (![...graph.getChunkModulesIterable(chunk)].every(module => module.type.startsWith("javascript/") || module.type === "json")) continue;
          const consumers = pages.filter(page => !page?.startsWith("app/test-fixtures/")).sort();
          if (consumers.includes(undefined)) continue;
          // A shared module may serve a lazy route or a worker. Only join
          // scripts with the exact same additional consumers, by identity.
          const lazy = [];
          for (const group of groups) {
            if (group.isInitial()) continue;
            if (!groupIds.has(group)) groupIds.set(group, groupIds.size);
            lazy.push(groupIds.get(group));
          }
          const runtimes = typeof chunk.runtime === "string" ? [chunk.runtime] : [...chunk.runtime].sort();
          const key = JSON.stringify([consumers, lazy.sort((a, b) => a - b), runtimes]);
          const target = buckets.get(key);
          if (!target) buckets.set(key, chunk);
          else if (graph.canChunksBeIntegrated(target, chunk)) {
            graph.integrateChunks(target, chunk);
            chunks.delete(chunk);
            if (chunk.name) compilation.namedChunks.delete(chunk.name);
          }
        }
      });
    });
  }};
}
