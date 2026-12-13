import { notFound } from "next/navigation";
import { cardPricePreview } from "@/lib/receiz/wildz-card-price-preview";
import { StandaloneValueSeed, WildsCardPage } from "@/features/play/WildsCardPage";
import { parsePublicCardParam } from "@/features/play/public-card-record";
import { resolvePublicWildsCardRecord } from "@/lib/receiz/wildz-public-card-resolver";
import { parseWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";

export const dynamic = "force-dynamic";

export default async function CollectedCardPage({params}: {params: Promise<{handle: string; assetId: string}>}) {
  const {handle, assetId} = await params;
  const owner = parseWildzPlayerCoordinate(handle);
  if (!owner) notFound();
  let id: string;
  try { id = parsePublicCardParam(assetId).assetId; } catch { notFound(); }
  const record = resolvePublicWildsCardRecord(id, WILDZ_PRODUCT.origin, owner.actorId).catch(() => null);
  const preview = record.then(source => source ? cardPricePreview(source.asset) : null).catch(() => null);
  return <StandaloneValueSeed preview={preview}>
    <WildsCardPage assetId={id} profileHandle={owner.actorId} initialRecord={record} />
  </StandaloneValueSeed>;
}
