type Link = {saveData?:boolean; effectiveType?:string; type?:string};
export function allowMindTransfer(link?: Link) {
  return !link?.saveData && link?.type !== "cellular" && !/2g/.test(link?.effectiveType ?? "");
}

