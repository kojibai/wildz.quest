import Image from "next/image";
import Link from "next/link";

export function WildzHomeLink() {
  return <Link href="/" prefetch={false}>
    <Image src="/brand/wildz-wordmark.svg" alt="Wildz" width={115} height={23}
      unoptimized loading="eager" style={{display: "block", width: "clamp(88px, 28vw, 128px)", height: "auto"}} />
  </Link>;
}
