// Playwright run-code with the development server on 3193. No live services.
async host=>{
  const origin="http://127.0.0.1:3193";
  const context=await host.context().browser().newContext({serviceWorkers:"block",isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  const page=await context.newPage(), errors=[], samples=[];
  try{
    page.on("pageerror",error=>errors.push(error.message));
    await context.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname.startsWith("/api/"))return route.fulfill({status:503,json:{ok:false}});
      return route.continue();
    });
    const url=origin+"/test-fixtures/player-gameplay?route=showcase&building=alderspan-manor&checkpoint=porch";
    await page.goto(url,{waitUntil:"domcontentloaded",timeout:120000});
    await page.addStyleTag({content:'nav[aria-label="Gameplay fixture modes"],nextjs-portal{visibility:hidden;pointer-events:none}'});
    const pad=page.getByRole("button",{name:/^Movement trackpad/}).first();
    await pad.waitFor({timeout:60000});
    const sample=async(name,inside)=>{
      await page.waitForFunction(inside=>{
        const info=window.__THREE_GAME_DIAGNOSTICS__;
        return info?.renderer.render.calls>0 && (inside?info.camera?.fov===43:info.camera?.fov===40);
      },inside,{timeout:15000});
      const data=await page.evaluate(()=>{
        const {renderer,camera,canvas,siteRuntime}=window.__THREE_GAME_DIAGNOSTICS__;
        return {calls:renderer.render.calls,triangles:renderer.render.triangles,memory:renderer.memory,
          fov:camera.fov,canvas,space:siteRuntime.playerSpace.spaceId,floor:siteRuntime.playerSpace.surfaceId};
      });
      if(data.space!=="wildz.space.outer.v1"||page.url()!==url||!!data.floor?.endsWith(":hall-floor")!==inside)throw Error(JSON.stringify(data));
      samples.push(data);
      await page.screenshot({path:"output/playwright/room-"+name+".png"});
    };
    const walk=async z=>pad.evaluate(async(element,z)=>{
      const box=element.getBoundingClientRect(), end=performance.now()+25000;
      const angle=Math.atan2(4.2,6.6),c=Math.cos(angle),s=Math.sin(angle);
      function drag(type,dx=0,dz=0){
        element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:"touch",pointerId:9,buttons:type==="pointerup"?0:1,
          clientX:box.x+box.width/2+dx*c-dz*s,clientY:box.y+box.height/2+dx*s+dz*c}));
      }
      drag("pointerdown");
      try{
        while(true){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const {position}=JSON.parse(document.querySelector('[data-testid=gameplay-state]').textContent).siteSpace;
          const dx=22-position.x,dz=z-position.z,d=Math.hypot(dx,dz);
          if(d<.55)return;
          if(performance.now()>end)throw Error("Blocked "+JSON.stringify(position));
          const scale=38/Math.max(2,d);
          drag("pointermove",dx*scale,dz*scale);
        }
      }finally{drag("pointerup")}
    },z);
    await sample("porch",false);
    await walk(-2);
    await sample("inside",true);
    await walk(5.56);
    await sample("return",false);
    if(errors.length)throw Error(JSON.stringify(errors));
    return samples;
  }finally{await context.close()}
}
