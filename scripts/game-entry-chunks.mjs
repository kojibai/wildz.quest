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
