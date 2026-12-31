import { Vector3, type Camera, type Object3D } from "three";

type Screen = {width:number;height:number};

// Reserve in projection order. No element reads, resize observers or second
// frame loop. The anchor stays over its actor, with room for short stacks.
export function fieldNameplates() {
  const point=new Vector3();
  const boxes:{x:number;y:number;half:number;height:number}[]=[];
  let used=0;
  function project(half:number,h:number) {
    return (anchor:Object3D,camera:Camera,{width,height}:Screen) => {
      point.setFromMatrixPosition(anchor.matrixWorld).project(camera);
      if(Math.abs(point.x)>1 || Math.abs(point.y)>1 || Math.abs(point.z)>1)return [-10000,-10000];
      const compact=height<=520;
      const top=compact?78:152;
      const x=Math.max(half+6,Math.min(width-half-6,(point.x+1)*width/2));
      const at=(1-point.y)*height/2;
      const base=Math.min(height*(compact?.70:.71),Math.max(top+h,at));
      for(let lift=0;lift<=112;lift+=28){
        const y=base-lift;
        if(y-h<top || at-y>131)break;
        let overlaps=false;
        for(let i=0;i<used;i++){
          const b=boxes[i]!;
          if(Math.abs(x-b.x)<b.half+half+6 && y>b.y-b.height-5 && y-h<b.y+5){overlaps=true;break;}
        }
        if(overlaps)continue;
        const slot=boxes[used] ??= {x,y,half,height:h};
        slot.x=x;slot.y=y;slot.half=half;slot.height=h;
        used++;
        return [x,y];
      }
      // Do not put a distant name on top of someone else's head or controls.
      return [-10000,-10000];
    };
  }
  return {reset(){used=0;},trainer:project(82,48),visitor:project(74,21),creature:project(55,26)};
}
