import WildzPlayerPage, { generateMetadata as profileMetadata, generateStaticParams as knownProfiles } from "../u/[handle]/page";
import { publicWildzProfilePath } from "@/features/profile/public-profile";

// Render the same document directly, without a redirect or a second profile read.
export const revalidate = 60;
export async function generateStaticParams() {
  return (await knownProfiles()).flatMap(({ handle }) =>
    publicWildzProfilePath(handle) === `/${handle}` ? [{ username: handle }] : []);
}
type Props = { params: Promise<{ username: string }> };
const profileParams = ({ params }: Props) => ({ params: params.then(({ username }) => ({ handle: username })) });

export function generateMetadata(props: Props) {
  return profileMetadata(profileParams(props));
}

export default function PublicPlayerPage(props: Props) {
  return WildzPlayerPage(profileParams(props));
}
