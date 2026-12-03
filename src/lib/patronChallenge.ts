export const PATRON_SITE_TARGET = 7;
export const PATRON_VENDOR_TARGET = 7;

export interface PatronPurchaseProgress {
  vendor_id: string;
  status: string;
}

export function getPatronProgress(
  activeSiteIds: string[],
  visitedLocationIds: string[],
  purchases: PatronPurchaseProgress[],
) {
  const activeSites = new Set(activeSiteIds);
  const visitedSites = new Set(visitedLocationIds.filter((id) => activeSites.has(id)));
  const approvedVendors = new Set(
    purchases.filter((purchase) => purchase.status === "approved").map((purchase) => purchase.vendor_id),
  );

  return {
    sitesConfigured: activeSites.size,
    sitesVisited: visitedSites.size,
    vendorsVerified: approvedVendors.size,
    isEligible:
      activeSites.size === PATRON_SITE_TARGET &&
      visitedSites.size >= PATRON_SITE_TARGET &&
      approvedVendors.size >= PATRON_VENDOR_TARGET,
  };
}