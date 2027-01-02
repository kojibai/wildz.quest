import type { MetadataRoute } from "next";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";

// Published editorial routes only. No identity reads, player scans, or game state.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: WILDZ_PRODUCT.origin, changeFrequency: "weekly", priority: 1 },
    { url: `${WILDZ_PRODUCT.origin}/guide`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${WILDZ_PRODUCT.origin}/guide/wildz-15`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${WILDZ_PRODUCT.origin}/guide/wildz-14`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${WILDZ_PRODUCT.origin}/guide/wildz-13`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${WILDZ_PRODUCT.origin}/guide/wildz-12`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${WILDZ_PRODUCT.origin}/about`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${WILDZ_PRODUCT.origin}/laws`, changeFrequency: "monthly", priority: 0.4 }
  ];
}
