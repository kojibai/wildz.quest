import type { StyleOriginal } from "../../lib/receiz/wildz-wardrobe";
import type { FaceFit } from "./face-fit";
import type { Selection } from "./styles";

// Only the private, identity-bound player export carries these originals.
// The public profile still carries cosmetic recipes, never bearer bytes.
export type WildzSavedAppearance = {
  keyId: string;
  characterDigest: string;
  avatar?: string | null;
  selection?: Selection;
  portrait?: FaceFit | null;
  originals: StyleOriginal[];
  pass?: StyleOriginal;
};

export const avatarKey = (keyId: string) => "wildz:profile-avatar:" + keyId;
export const portraitKey = (scope: string) => "wildz:studio:portrait:" + scope;
export const wardrobeHandle = (handle: string) => handle.replace(/\.receiz\.id$/, "") + ".receiz.id";
