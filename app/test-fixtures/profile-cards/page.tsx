import { notFound } from "next/navigation";
import { marketFixtureCards } from "@/features/market/market-fixture-cards";
import { startWildBattle } from "@/features/play/battle-engine";
import { renderWildsCardSvg } from "@/features/play/card-export";
import { settleWildBattleCard } from "@/features/play/wild-battle-life";
import { WildzPublicProfilePage } from "@/features/profile/WildzPublicProfilePage";
import { createOwnerPublicWildzProfile } from "@/features/profile/public-profile";
import { createPublicWildzProfileRecord } from "@/lib/receiz/wildz-profile-record";
import { prepareWildzProfilePageSeed } from "@/lib/receiz/wildz-profile-page-seed";

export default async function ProfileCardsFixture() {
  if (process.env.NODE_ENV !== "development") notFound();
  const assets = marketFixtureCards.map((card, index) => {
    const battle = startWildBattle({
      encounterSeed: `profile-battle-${index}`,
      player: { assetId: card.id, name: card.manifest.name, ...card.manifest.stats },
      wild: { formId: "voltray-1", name: "Wild", health: 100, power: 10, guard: 10, speed: 10 }
    });
    return settleWildBattleCard(card, index === 1
      ? { ...battle, phase: "defeated", player: { ...battle.player, hp: 0, hpRatio: 0 } }
      : { ...battle, phase: "captured" }, "2026-10-20T12:00:00.000Z");
  });
  const profile = createOwnerPublicWildzProfile({ username: "@trailkeeper", displayName: "Trail Keeper", assets });
  const record = createPublicWildzProfileRecord(profile, "https://wildz.quest/u/trailkeeper", "2026-10-23T12:00:00.000Z");
  record.vaultCards = assets;
  const seed = await prepareWildzProfilePageSeed(record);
  // These fixture cards have no public image endpoint.
  const artwork = Object.fromEntries(assets.map(asset => [
    asset.id, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderWildsCardSvg(asset))}`
  ]));
  return <WildzPublicProfilePage username={record.handle} initialSeed={{ ...seed, artwork }} />;
}
