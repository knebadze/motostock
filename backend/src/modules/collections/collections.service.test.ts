import { describe, expect, it } from "vitest";
import { buildMembershipWhere, isCollectionLive } from "./collections.service.js";

describe("isCollectionLive", () => {
  const now = new Date("2026-12-20T12:00:00Z");

  it("is live when active with no date window", () => {
    expect(isCollectionLive({ isActive: true, startDate: null, endDate: null }, now)).toBe(true);
  });

  it("is not live when switched off", () => {
    expect(isCollectionLive({ isActive: false, startDate: null, endDate: null }, now)).toBe(false);
  });

  it("is not live before its start or after its end", () => {
    const tomorrow = new Date("2026-12-21T00:00:00Z");
    const yesterday = new Date("2026-12-19T00:00:00Z");
    expect(isCollectionLive({ isActive: true, startDate: tomorrow, endDate: null }, now)).toBe(false);
    expect(isCollectionLive({ isActive: true, startDate: null, endDate: yesterday }, now)).toBe(false);
    expect(isCollectionLive({ isActive: true, startDate: yesterday, endDate: tomorrow }, now)).toBe(true);
  });
});

describe("buildMembershipWhere", () => {
  it("matches nothing when no rule and no product is set", async () => {
    await expect(
      buildMembershipWhere({ categoryIds: [], brandIds: [], newSince: null, productIds: [] }),
    ).resolves.toEqual({ id: { in: [] } });
  });

  it("ANDs the rules and ORs in the hand-picked products", async () => {
    const newSince = new Date("2026-12-01T00:00:00+04:00");
    await expect(
      buildMembershipWhere({ categoryIds: [], brandIds: [7], newSince, productIds: [1, 2] }),
    ).resolves.toEqual({
      OR: [
        { AND: [{ productBrandId: { in: [7] } }, { createdAt: { gte: newSince } }] },
        { id: { in: [1, 2] } },
      ],
    });
  });

  it("is manual-only when no rule is set", async () => {
    await expect(
      buildMembershipWhere({ categoryIds: [], brandIds: [], newSince: null, productIds: [5] }),
    ).resolves.toEqual({ OR: [{ id: { in: [5] } }] });
  });
});
