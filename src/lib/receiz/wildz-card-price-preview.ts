import { availableWildzKai } from "./wildz-kai";
import { calculateWildzMarketLocalValueV129 } from "../../features/market/wildz-market-value-local-v129";
import type { WildzMarketValueRead } from "../../features/market/wildz-market-value";
import type { PortableCardAsset } from "../../features/play/portable-card";

// Only the public chart points cross the page boundary. The full calculation
// and downloadable replay are reproduced locally from the verified revision.
export async function cardPricePreview(asset: PortableCardAsset, at = availableWildzKai()?.uPulse.toString()): Promise<WildzMarketValueRead> {
  if (!at) return { status: "unavailable", message: "The current Kai coordinate is unavailable." };
  const result = await calculateWildzMarketLocalValueV129(asset, {valuationKaiUPulse:at});
  if (result.status !== "ready") return result;
  const {localModel: _model, sdkProjection: _sdk, replay: _replay, ...display} = result.value;
  return {status:"ready",value:{...display,calculation:[],detailsDeferred:true}};
}
