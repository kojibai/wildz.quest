import { receizKaiNow } from "@receiz/sdk";
import { calculateWildzMarketLocalValueV129 } from "../../features/market/wildz-market-value-local-v129";
import type { WildzMarketValueRead } from "../../features/market/wildz-market-value";
import type { PortableCardAsset } from "../../features/play/portable-card";

// Only the public chart points cross the page boundary. The full calculation
// and downloadable replay are reproduced locally from the verified revision.
export async function cardPricePreview(asset: PortableCardAsset, at = String(receizKaiNow().uPulse)): Promise<WildzMarketValueRead> {
  const result = await calculateWildzMarketLocalValueV129(asset, {valuationKaiUPulse:at});
  if (result.status !== "ready") return result;
  const {localModel: _model, sdkProjection: _sdk, replay: _replay, ...display} = result.value;
  return {status:"ready",value:{...display,calculation:[],detailsDeferred:true}};
}
