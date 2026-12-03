import { describe, expect, it } from "vitest";
import { getPatronProgress } from "@/lib/patronChallenge";

const sevenSites = Array.from({ length: 7 }, (_, index) => `site-${index + 1}`);
const sevenApprovedVendors = Array.from({ length: 7 }, (_, index) => ({
  vendor_id: `vendor-${index + 1}`,
  status: "approved",
}));

describe("Ga-Mphahlele Patron Challenge eligibility", () => {
  it("requires all seven configured sites to be visited", () => {
    const progress = getPatronProgress(sevenSites, sevenSites.slice(0, 6), sevenApprovedVendors);

    expect(progress.sitesVisited).toBe(6);
    expect(progress.isEligible).toBe(false);
  });

  it("requires seven distinct approved vendor purchases", () => {
    const sixVendors = sevenApprovedVendors.slice(0, 6);
    const progress = getPatronProgress(sevenSites, sevenSites, sixVendors);

    expect(progress.vendorsVerified).toBe(6);
    expect(progress.isEligible).toBe(false);
  });

  it("does not count pending receipts, repeated sites, or repeated vendors twice", () => {
    const purchases = [
      ...sevenApprovedVendors.slice(0, 6),
      { vendor_id: "vendor-1", status: "approved" },
      { vendor_id: "vendor-7", status: "pending" },
    ];
    const progress = getPatronProgress(sevenSites, [...sevenSites, "site-1"], purchases);

    expect(progress.sitesVisited).toBe(7);
    expect(progress.vendorsVerified).toBe(6);
    expect(progress.isEligible).toBe(false);
  });

  it("qualifies with seven distinct site visits and seven approved vendors", () => {
    const progress = getPatronProgress(sevenSites, sevenSites, sevenApprovedVendors);

    expect(progress.sitesVisited).toBe(7);
    expect(progress.vendorsVerified).toBe(7);
    expect(progress.isEligible).toBe(true);
  });
});