import { sha256PortableBasis } from "../play/portable-card";
import { styleSlots, type Look } from "./styles";

// Short visual invalidation hint only. A peer cannot supply the items to
// display, equipment preferences, or a claim of ownership through presence.
export function fieldLookHint(look?:Look) {
  if(!look || !styleSlots.some(key=>look[key]))return undefined;
  return sha256PortableBasis(styleSlots.map(key=>look[key]?.id??"").join(".")).slice(7,23);
}
export function validFieldHint(value:unknown):value is string {
  return typeof value==="string" && /^[a-f0-9]{16}$/.test(value);
}
