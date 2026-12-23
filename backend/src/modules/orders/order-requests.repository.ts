import { prisma } from "../../config/prisma.js";
import { RESOLVED_REQUESTS_PAGE_SIZE } from "../../lib/pagination.js";
import type { OrderRequestStatus, OrderRequestType } from "../../generated/prisma/index.js";

const adminRequestInclude = {
  order: {
    select: {
      id: true,
      orderCode: true,
      total: true,
      status: true,
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
    },
  },
  resolvedBy: { select: { firstName: true, lastName: true } },
} as const;

// Customer cancel/return requests (see order-requests.service.ts).
export const orderRequestsRepository = {
  create(data: { orderId: number; type: OrderRequestType; reason: string | null }) {
    return prisma.orderRequest.create({ data });
  },

  // Open requests are the staff to-do list — always all of them. Resolved
  // ones are history: paged (RESOLVED_REQUESTS_PAGE_SIZE per page, `total`
  // alongside) instead of the old hard cap of 200, which made anything older
  // simply unreachable.
  async findManyForAdmin(status: OrderRequestStatus | undefined, page: number) {
    const where = status ? { status } : undefined;
    if (status === "OPEN") {
      const rows = await prisma.orderRequest.findMany({ where, include: adminRequestInclude, orderBy: { createdAt: "desc" } });
      return { rows, total: rows.length };
    }
    const [rows, total] = await Promise.all([
      prisma.orderRequest.findMany({
        where,
        include: adminRequestInclude,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * RESOLVED_REQUESTS_PAGE_SIZE,
        take: RESOLVED_REQUESTS_PAGE_SIZE,
      }),
      prisma.orderRequest.count({ where }),
    ]);
    return { rows, total };
  },

  findByIdForAdmin(id: number) {
    return prisma.orderRequest.findUnique({ where: { id }, include: adminRequestInclude });
  },

  countOpen() {
    return prisma.orderRequest.count({ where: { status: "OPEN" } });
  },

  // Compare-and-set on status — a second click / second admin gets count 0.
  resolve(id: number, resolvedByUserId: number, adminNote: string | null) {
    return prisma.orderRequest.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "RESOLVED", resolvedAt: new Date(), resolvedByUserId, adminNote },
    });
  },
};
