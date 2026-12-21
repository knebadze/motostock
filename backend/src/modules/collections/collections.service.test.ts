import { describe, expect, it, vi } from "vitest";

// A tiny category tree for the rule rows: 1 helmets › 11 full-face, 2 rain gear.
vi.mock("../categories/category-tree-cache.js", () => ({
  getCategoryTree: async () => [
    { id: 1, parentId: null },
    { id: 11, parentId: 1 },
    { id: 2, parentId: null },
  ],
}));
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
      buildMembershipWhere({ categories: [], brandIds: [], newSince: null, productIds: [] }),
    ).resolves.toEqual({ id: { in: [] } });
  });

  it("ANDs the rules and ORs in the hand-picked products", async () => {
    const newSince = new Date("2026-12-01T00:00:00+04:00");
    await expect(
      buildMembershipWhere({ categories: [], brandIds: [7], newSince, productIds: [1, 2] }),
    ).resolves.toEqual({
      OR: [
        { AND: [{ productBrandId: { in: [7] } }, { createdAt: { gte: newSince } }] },
        { id: { in: [1, 2] } },
      ],
    });
  });

  it("is manual-only when no rule is set", async () => {
    await expect(
      buildMembershipWhere({ categories: [], brandIds: [], newSince: null, productIds: [5] }),
    ).resolves.toEqual({ OR: [{ id: { in: [5] } }] });
  });

  it("ORs category rows, each narrowed to its own brands, plus brand-only picks", async () => {
    await expect(
      buildMembershipWhere({
        categories: [
          { categoryId: 1, brandIds: [7, 8] },
          { categoryId: 2, brandIds: [] },
        ],
        brandIds: [9],
        newSince: null,
        productIds: [],
      }),
    ).resolves.toEqual({
      OR: [
        {
          AND: [
            {
              OR: [
                { categoryId: { in: [1, 11] }, productBrandId: { in: [7, 8] } },
                { categoryId: { in: [2] } },
                { productBrandId: { in: [9] } },
              ],
            },
          ],
        },
      ],
    });
  });
});
