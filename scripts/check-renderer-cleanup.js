// playwright-cli run-code --filename scripts/check-renderer-cleanup.js
// Use the same browser ESM build as Wildz. All requests stay inside the fixture.
async page => {
  const context = await page.context().browser().newContext({ serviceWorkers: "block" });
  try {
    await context.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (path !== "/three.module.js" && path !== "/three.core.js") return route.abort();
      return route.fulfill({ contentType: "text/javascript", path: "node_modules/three/build" + path });
    });
    const tab = await context.newPage();
    await tab.goto("http://127.0.0.1:3197/");
    return await tab.evaluate(async () => {
      const THREE = await import("/three.module.js");
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10);
      camera.position.z = 2;
      const geometry = new THREE.PlaneGeometry(2, 2);
      const texture = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1);
      texture.needsUpdate = true;
      const material = new THREE.MeshStandardMaterial({ map: texture });
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      scene.add(mesh, new THREE.AmbientLight(0xffffff, Math.PI));
      const world = new THREE.WebGLRenderer();
      const preview = new THREE.WebGLRenderer();
      const resources = [geometry, texture, material, mesh];
      const draw = renderer => {
        renderer.setSize(32, 32);
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const pixel = new Uint8Array(4);
        gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (pixel[1] < 180 || pixel[0] > 30 || pixel[2] > 30) throw Error("Shared artwork stopped drawing");
      };
      const expectListeners = (expected, lookupCount = expected) => {
        for (const resource of [lookup, ...resources]) {
          const want = resource === lookup ? lookupCount : expected;
          const count = resource._listeners?.dispose?.length ?? 0;
          if (count !== want) throw Error((resource.name || resource.type) + " retained " + count + " listeners, expected " + want);
        }
      };
      const waitFor = type => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error(type + " timed out")), 5000);
        preview.domElement.addEventListener(type, () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
      });
      draw(world);
      draw(preview);
      draw(preview);
      // Three owns this lookup texture across all physically lit scenes.
      const lookup = world.properties.get(material).uniforms.dfgLUT.value;
      if (!lookup || preview.properties.get(material).uniforms.dfgLUT.value !== lookup) throw Error("Missing shared lighting texture");
      expectListeners(2);
      const lost = waitFor("webglcontextlost");
      preview.forceContextLoss();
      await lost;
      expectListeners(1);
      draw(world);
      await new Promise(resolve => setTimeout(resolve, 200));
      const restored = waitFor("webglcontextrestored");
      preview.forceContextRestore();
      await restored;
      draw(preview);
      expectListeners(2);
      preview.dispose();
      expectListeners(1);
      draw(world);
      for (const resource of resources) resource.dispose();
      expectListeners(0, 1);
      draw(world);
      expectListeners(1);
      world.dispose();
      expectListeners(0);
      return { revision: THREE.REVISION, restored: true, released: true };
    });
  } finally { await context.close(); }
}
