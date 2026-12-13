"use client";

import {createContext, type ReactNode} from "react";
import type {PortableCardAsset} from "../play/portable-card";
import type {wildzMarketValueBadge} from "./wildz-market-value";
import type {ChartMovement} from "./WildzValueChart";

export const MarketAssetContext = createContext<{
  assetId: string;
  digest: string;
  movement?: ChartMovement;
  badge?: ReturnType<typeof wildzMarketValueBadge>;
  chart(asset?: PortableCardAsset): ReactNode;
  history: ReactNode;
  standalone(asset: PortableCardAsset, href: string): ReactNode;
} | null>(null);
