// Local browser test inputs. Generate after compiling the test target.
import {writeFileSync,mkdirSync} from "node:fs";
import {WildsWorldService} from "../.test-build/src/features/play/wilds-world-service.js";
const service=new WildsWorldService();
mkdirSync("tmp",{recursive:true});
for (let i=0;i<=2;i++) {
  if (i) {
    const pulse=new Date(Date.UTC(2026,7,26,0,i)).toISOString();
    service.execute({type:"construction.project.create",name:i===1?"Home":"Workshop",
      region:{x:i,z:0},commandId:"command:project:"+i},
      {actorId:"builder.receiz.id",canonical:true,pulse,occurredAt:pulse,uPulse:10+i});
  }
  writeFileSync("tmp/village-world-"+i+".json", JSON.stringify({ok:true,mode:"receiz_live",projection:service.snapshot()}));
}
