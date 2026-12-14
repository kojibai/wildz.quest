import WildzPlayerPage, { generateMetadata as profileMetadata } from "../u/[handle]/page";

// Render the same document directly, without a redirect or a second profile read.
export const revalidate = 60;
export function generateStaticParams() { return []; }
type Props = { params: Promise<{ username: string }> };
const profileParams = ({ params }: Props) => ({ params: params.then(({ username }) => ({ handle: username })) });

export function generateMetadata(props: Props) {
  return profileMetadata(profileParams(props));
}

export default function PublicPlayerPage(props: Props) {
  return WildzPlayerPage(profileParams(props));
}
