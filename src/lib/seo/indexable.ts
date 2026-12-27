import { isMakerBrand } from "@/lib/catalog/display";

/**
 * Which generated catalogue pages may be indexed. One rule set for the page's
 * robots meta AND the sitemap, so they can never disagree. A page with no
 * parts stays usable (it offers a quote request) but is `noindex, follow`;
 * it becomes indexable by itself once the first part is listed.
 */
export const indexable = {
  category: (partsCount: number) => partsCount > 0,
  /** Origins and grades stored as a brand ("japan", "original") are not one. */
  partsBrand: (slug: string, partsCount: number) => partsCount > 0 && isMakerBrand(slug),
  machineModel: (partsCount: number) => partsCount > 0,
  /** A brand page without parts is still a useful index of its models. */
  machineBrand: (modelCount: number) => modelCount > 0,
};
