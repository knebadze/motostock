import { prisma } from "../../config/prisma.js";
import { RESOLVED_REQUESTS_PAGE_SIZE } from "../../lib/pagination.js";
import type { CallbackRequestKind, CallbackRequestStatus } from "../../generated/prisma/index.js";

const adminInclude = {
  vehicleListing: { select: { id: true } },
  resolvedBy: { select: { firstName: true, lastName: true } },
} as const;

export const callbackRequestsRepository = {
  // Only an active listing can be asked about.
  findListingForRequest(id: number) {
    return prisma.vehicleListing.findFirst({
      where: { id, isActive: true },
      select: {
        id: true,
        year: true,
        vehicleCatalog: { select: { variant: true, brand: { select: { name: true } }, model: { select: { name: true } } } },
      },
    });
  },

  findCatalogForWorkshop(id: number) {
    return prisma.vehicleCatalog.findUnique({
      where: { id },
      select: { variant: true, brand: { select: { name: true } }, model: { select: { name: true } } },
    });
  },

  create(data: {
    kind: CallbackRequestKind;
    vehicleListingId: number | null;
    itemTitle: string;
    name: string;
    phone: string;
    preferredTime: string | null;
    note: string | null;
    productLink?: string | null;
    imageUrls?: string[];
  }) {
    return prisma.callbackRequest.create({ data });
  },

  // Open requests are the staff to-do list — always all of them. Resolved
  // ones are history: paged (RESOLVED_REQUESTS_PAGE_SIZE per page, `total`
  // alongside) instead of the old hard cap of 200, which made anything older
  // simply unreachable.
  // status "OPEN" = the whole active list: new (OPEN) and IN_PROGRESS ones.
  async findManyForAdmin(
    status: Exclude<CallbackRequestStatus, "IN_PROGRESS"> | undefined,
    page: number,
    kind?: CallbackRequestKind,
  ) {
    const where = {
      ...(status === "OPEN"
        ? { status: { in: ["OPEN", "IN_PROGRESS"] as CallbackRequestStatus[] } }
        : status
          ? { status }
          : {}),
      ...(kind ? { kind } : {}),
    };
    if (status === "OPEN") {
      const rows = await prisma.callbackRequest.findMany({ where, include: adminInclude, orderBy: { createdAt: "desc" } });
      return { rows, total: rows.length };
    }
    const [rows, total] = await Promise.all([
      prisma.callbackRequest.findMany({
        where,
        include: adminInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * RESOLVED_REQUESTS_PAGE_SIZE,
        take: RESOLVED_REQUESTS_PAGE_SIZE,
      }),
      prisma.callbackRequest.count({ where }),
    ]);
    return { rows, total };
  },

  findByIdForAdmin(id: number) {
    return prisma.callbackRequest.findUnique({ where: { id }, include: adminInclude });
  },

  countOpen() {
    return prisma.callbackRequest.count({ where: { status: "OPEN" } });
  },

  // Compare-and-set, same as order requests.
  // From OPEN or IN_PROGRESS. A null note keeps the one written when the
  // request was taken.
  resolve(id: number, resolvedByUserId: number, adminNote: string | null) {
    return prisma.callbackRequest.updateMany({
      where: { id, status: { in: ["OPEN", "IN_PROGRESS"] } },
      data: {
        status: "RESOLVED",
        resolvedAt: new Date(),
        resolvedByUserId,
        ...(adminNote != null ? { adminNote } : {}),
      },
    });
  },

  // OPEN → IN_PROGRESS only (compare-and-set like resolve).
  markInProgress(id: number, adminNote: string | null) {
    return prisma.callbackRequest.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "IN_PROGRESS", ...(adminNote != null ? { adminNote } : {}) },
    });
  },
};
