import { prisma } from "../../config/prisma.js";
import { vehicleCatalogInclude } from "../vehicle-catalog/vehicle-catalog.repository.js";

const include = {
  vehicleCatalog: { include: vehicleCatalogInclude },
  // Only the latest — for the garage card's "last service" line.
  serviceRecords: { select: { performedAt: true }, orderBy: { performedAt: "desc" }, take: 1 },
} as const;

type GarageVehicleWriteData = {
  userId: number;
  vehicleCatalogId: number;
  year: number;
  vin?: string | null;
};

export const garageRepository = {
  findByUserId(userId: number) {
    return prisma.garageVehicle.findMany({
      where: { userId },
      include,
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
    });
  },

  findById(id: number) {
    return prisma.garageVehicle.findUnique({ where: { id }, include });
  },

  updateImage(id: number, imageUrl: string) {
    return prisma.garageVehicle.update({ where: { id }, data: { imageUrl }, include });
  },

  // Bundles the GarageVehicle write with the VehicleCatalog.popularity bump
  // in one transaction — same convention as vehicle-catalog.repository.ts's
  // createSubmission. Two separate top-level calls would let a mid-flight
  // crash/connection drop leave popularity permanently out of sync with
  // the real garage-row count, with no reconciliation job to self-heal it.
  createWithPopularityBump(data: GarageVehicleWriteData) {
    return prisma.$transaction(async (tx) => {
      const row = await tx.garageVehicle.create({ data, include });
      await tx.vehicleCatalog.update({
        where: { id: data.vehicleCatalogId },
        data: { popularity: { increment: 1 } },
      });
      return row;
    });
  },

  // `previousVehicleCatalogId` is only passed when the entry is being
  // re-pointed at a different catalog row — the popularity move (decrement
  // old, increment new) only happens then, still inside the same
  // transaction as the GarageVehicle update itself.
  updateWithPopularityBump(
    id: number,
    data: { vehicleCatalogId: number; year: number; vin?: string | null },
    previousVehicleCatalogId?: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const row = await tx.garageVehicle.update({ where: { id }, data, include });
      if (previousVehicleCatalogId !== undefined) {
        await tx.vehicleCatalog.update({
          where: { id: previousVehicleCatalogId },
          data: { popularity: { decrement: 1 } },
        });
        await tx.vehicleCatalog.update({
          where: { id: data.vehicleCatalogId },
          data: { popularity: { increment: 1 } },
        });
      }
      return row;
    });
  },

  // Exactly one primary: this one on, every other of the user's off.
  setPrimary(userId: number, id: number) {
    return prisma.$transaction([
      prisma.garageVehicle.updateMany({ where: { userId, isPrimary: true, NOT: { id } }, data: { isPrimary: false } }),
      prisma.garageVehicle.update({ where: { id }, data: { isPrimary: true } }),
    ]);
  },

  // After the primary was deleted (or none was ever set): the newest
  // remaining vehicle takes over, so a non-empty garage always has one.
  async ensurePrimary(userId: number) {
    const hasPrimary = await prisma.garageVehicle.count({ where: { userId, isPrimary: true } });
    if (hasPrimary > 0) return;
    const newest = await prisma.garageVehicle.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
    if (newest) await prisma.garageVehicle.update({ where: { id: newest.id }, data: { isPrimary: true } });
  },

  deleteWithPopularityBump(id: number, vehicleCatalogId: number) {
    return prisma.$transaction(async (tx) => {
      await tx.garageVehicle.delete({ where: { id } });
      await tx.vehicleCatalog.update({
        where: { id: vehicleCatalogId },
        data: { popularity: { decrement: 1 } },
      });
    });
  },
};
