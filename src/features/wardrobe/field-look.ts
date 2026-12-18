import { canonicalPortableCardJson, sha256PortableBasis } from "../play/portable-card";
import { styleSlots, type Look } from "./styles";

// Short visual invalidation hint only. A peer cannot supply the items to
// display, equipment preferences, or a claim of ownership through presence.
export function fieldLookHint(look?:Look) {
  // An explicit empty selection is a published original outfit. An absent
  // selection is unknown. Keep the existing hint for outfits without a fit.
  if (!look) return undefined;
  const slots = styleSlots.map(key => look[key]?.id ?? "").join(".");
  const basis = look.portrait ? slots + "." + canonicalPortableCardJson(look.portrait) : slots;
  return sha256PortableBasis(basis).slice(7,23);
}
export function validFieldHint(value:unknown):value is string {
  return typeof value==="string" && /^[a-f0-9]{16}$/.test(value);
}
