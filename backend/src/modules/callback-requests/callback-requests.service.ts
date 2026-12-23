import { RESOLVED_REQUESTS_PAGE_SIZE } from "../../lib/pagination.js";
import { ApiError } from "../../lib/ApiError.js";
import { deleteUploadedImage } from "../../lib/storage.js";
import {
  deletePrivateImage,
  isPrivateImageRef,
  resolvePrivateImagePath,
  savePrivateImage,
} from "../../lib/private-uploads.js";
import { logger } from "../../lib/logger.js";
import { sendEmailTemplate } from "../email-templates/email-templates.service.js";
import { getAdminNotificationEmail } from "../settings/settings.service.js";
import { callbackRequestsRepository } from "./callback-requests.repository.js";
import { prisma } from "../../config/prisma.js";
import { resolveCategoryAndAncestorIds } from "../attributes/attributes.service.js";
import type {
  CreateCallbackRequestInput,
  CreateSpecialOrderRequestInput,
  CreateTowTruckRequestInput,
  CreateWorkshopBookingInput,
  ListCallbackRequestsQuery,
} from "./callback-requests.schema.js";

// "Call me back" from a showroom-only listing page (guests too). Lands in
// the admin requests inbox + header badge, and is emailed to the admin
// address (best-effort). Nothing else happens automatically.
// The admin inbox's "what it's about" line for each kind of request.
async function resolveRequestSubject(input: CreateCallbackRequestInput) {
  if (input.workshopVehicle) {
    const catalog = await callbackRequestsRepository.findCatalogForWorkshop(input.workshopVehicle.vehicleCatalogId);
    if (!catalog) {
      throw new ApiError(400, "მითითებული ტექნიკა კატალოგში არ არსებობს", "VEHICLE_CATALOG_ENTRY_NOT_FOUND");
    }
    const vehicle = [catalog.brand.name, catalog.model.name, catalog.variant, String(input.workshopVehicle.year)]
      .filter(Boolean)
      .join(" ");
    return { vehicleListingId: null, itemTitle: `სახელოსნო — ${vehicle}`, kind: "WORKSHOP" as const };
  }
  const listing = await callbackRequestsRepository.findListingForRequest(input.vehicleListingId!);
  if (!listing) {
    throw new ApiError(404, "განცხადება ვერ მოიძებნა", "VEHICLE_LISTING_NOT_FOUND");
  }
  const itemTitle = [
    listing.vehicleCatalog.brand.name,
    listing.vehicleCatalog.model.name,
    listing.vehicleCatalog.variant,
    String(listing.year),
  ]
    .filter(Boolean)
    .join(" ");
  return { vehicleListingId: listing.id, itemTitle, kind: "LISTING_CALLBACK" as const };
}

// Abuse caps for the four anonymous forms, on top of the per-IP limiter
// (callbackRequestRateLimit). The limiter can't stop a flood spread over
// many IPs; these are counted in the DB, so they hold whatever the source:
//  - one phone number can't file more than PER_PHONE_DAILY_LIMIT requests a
//    day (a real customer never needs more),
//  - all anonymous requests together are capped per hour, so a botnet can't
//    fill the inbox/database or bury staff in emails.
const PER_PHONE_DAILY_LIMIT = 5;
const GLOBAL_HOURLY_LIMIT = 60;

async function assertSubmissionAllowed(phone: string) {
  const now = Date.now();
  const [byPhone, lastHour] = await Promise.all([
    prisma.callbackRequest.count({ where: { phone, createdAt: { gte: new Date(now - 24 * 60 * 60 * 1000) } } }),
    prisma.callbackRequest.count({ where: { createdAt: { gte: new Date(now - 60 * 60 * 1000) } } }),
  ]);
  if (byPhone >= PER_PHONE_DAILY_LIMIT) {
    throw new ApiError(429, "ამ ნომრიდან დღეს უკვე ბევრი მოთხოვნა გამოიგზავნა — დაგვირეკეთ პირდაპირ", "CALLBACK_PHONE_LIMIT");
  }
  if (lastHour >= GLOBAL_HOURLY_LIMIT) {
    logger.warn({ lastHour }, "Callback request hourly cap reached");
    throw new ApiError(429, "ამჟამად ძალიან ბევრი მოთხოვნაა — სცადეთ ცოტა ხანში ან დაგვირეკეთ", "CALLBACK_GLOBAL_LIMIT");
  }
}

export async function createCallbackRequest(input: CreateCallbackRequestInput) {
  await assertSubmissionAllowed(input.phone);
  const { vehicleListingId, itemTitle, kind } = await resolveRequestSubject(input);

  const request = await callbackRequestsRepository.create({
    kind,
    vehicleListingId,
    itemTitle,
    name: input.name,
    phone: input.phone,
    preferredTime: input.preferredTime || null,
    note: input.note || null,
  });

  notifyAdmin(request.id, {
    customerName: input.name,
    phone: input.phone,
    itemTitle,
    preferredTime: input.preferredTime || "—",
    note: input.note || "—",
  });

  return { id: request.id };
}

// Best-effort email to the admin address — same template for every kind.
function notifyAdmin(
  requestId: number,
  vars: { customerName: string; phone: string; itemTitle: string; preferredTime: string; note: string },
) {
  void getAdminNotificationEmail()
    .then((adminNotificationEmail) => {
      if (!adminNotificationEmail) return;
      return sendEmailTemplate("CALLBACK_REQUEST_ADMIN", adminNotificationEmail, vars);
    })
    .catch((err: unknown) => logger.error({ err, requestId }, "CALLBACK_REQUEST_ADMIN email failed"));
}

// The /tow-truck page's form: pick-up and drop-off addresses and the vehicle
// type. Lands in the same admin inbox, titled "ევაკუატორი — from → to";
// staff call back to agree price and time.
// A vehicle type picked on a public form must be a category under the
// transport root.
async function findTransportCategory(categoryId: number) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, nameKa: true },
  });
  const ancestorIds = category ? await resolveCategoryAndAncestorIds(category.id) : [];
  const root = ancestorIds.length > 0
    ? await prisma.category.findUnique({ where: { id: ancestorIds[ancestorIds.length - 1] }, select: { slug: true } })
    : null;
  if (!category || root?.slug !== "transport") {
    throw new ApiError(400, "მითითებული ტრანსპორტის ტიპი არ არსებობს");
  }
  return category;
}

export async function createTowTruckRequest(input: CreateTowTruckRequestInput) {
  await assertSubmissionAllowed(input.phone);
  const category = await findTransportCategory(input.vehicleCategoryId);

  const route = `${input.from} → ${input.to}`;
  const itemTitle = `ევაკუატორი — ${route.length > 120 ? `${route.slice(0, 120)}…` : route}`;
  const note = [
    `საიდან: ${input.from}`,
    input.location
      ? `მდებარეობა: https://www.google.com/maps?q=${input.location.lat.toFixed(6)},${input.location.lng.toFixed(6)}`
      : null,
    `სად: ${input.to}`,
    `ტრანსპორტი: ${category.nameKa}`,
    input.note ? `კომენტარი: ${input.note}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const request = await callbackRequestsRepository.create({
    kind: "TOW_TRUCK",
    vehicleListingId: null,
    itemTitle,
    name: input.name,
    phone: input.phone,
    preferredTime: null,
    note,
  });
  notifyAdmin(request.id, { customerName: input.name, phone: input.phone, itemTitle, preferredTime: "—", note });
  return { id: request.id };
}

// The /special-order page's form: something the shop doesn't stock, to be
// ordered in. Lands in the same admin inbox, titled "გამოწერა — …", with the
// product link/code and up to 3 photos (re-encoded like every upload). If
// saving the request fails, the photos already stored are removed again.
export async function createSpecialOrderRequest(
  input: CreateSpecialOrderRequestInput,
  files: Express.Multer.File[],
) {
  await assertSubmissionAllowed(input.phone);
  const imageUrls: string[] = [];
  try {
    for (const file of files) imageUrls.push(await savePrivateImage("special-orders", file));
    const subject = input.productName || input.productLink || input.description || "";
    const itemTitle = `გამოწერა — ${subject.length > 80 ? `${subject.slice(0, 80)}…` : subject}`;
    const vehicle = [input.vehicleBrand, input.vehicleModel, input.vehicleYear].filter(Boolean).join(" ");
    const note =
      [
        input.productName ? `პროდუქტი: ${input.productName}` : null,
        vehicle ? `ტრანსპორტი: ${vehicle}` : null,
        input.description ? `კომენტარი: ${input.description}` : null,
      ]
        .filter(Boolean)
        .join("\n") || null;
    const request = await callbackRequestsRepository.create({
      kind: "SPECIAL_ORDER",
      vehicleListingId: null,
      itemTitle,
      name: input.name,
      phone: input.phone,
      preferredTime: null,
      note,
      productLink: input.productLink || null,
      imageUrls,
    });
    notifyAdmin(request.id, {
      customerName: input.name,
      phone: input.phone,
      itemTitle,
      preferredTime: "—",
      note: [input.productLink, note, imageUrls.length > 0 ? `ფოტო: ${imageUrls.length}` : null]
        .filter(Boolean)
        .join("\n"),
    });
    return { id: request.id };
  } catch (error) {
    for (const ref of imageUrls) deletePrivateImage(ref);
    throw error;
  }
}

// The workshop booking form (/service, also opened from the header's
// "სერვისზე ჩაწერა"): lands in the same admin inbox as the garage page's
// "სახელოსნოში ჩაწერა", titled "სახელოსნო — …", with the wished date/time
// and up to 3 photos. Staff call to confirm the visit.
export async function createWorkshopBooking(input: CreateWorkshopBookingInput, files: Express.Multer.File[]) {
  await assertSubmissionAllowed(input.phone);
  const category = input.vehicleCategoryId != null ? await findTransportCategory(input.vehicleCategoryId) : null;
  const serviceType = input.serviceTypeId != null
    ? await prisma.serviceType.findFirst({ where: { id: input.serviceTypeId, isActive: true }, select: { nameKa: true } })
    : null;
  if (input.serviceTypeId != null && !serviceType) {
    throw new ApiError(400, "მითითებული მომსახურება არ არსებობს");
  }

  const subject = [serviceType?.nameKa ?? "ჩაწერა", input.vehicleModel].filter(Boolean).join(" — ");
  const itemTitle = `სახელოსნო — ${subject.length > 120 ? `${subject.slice(0, 120)}…` : subject}`;
  const preferredTime = [input.preferredDate, input.preferredTime].filter(Boolean).join(" ") || null;
  const note =
    [
      category ? `ტრანსპორტი: ${category.nameKa}` : null,
      input.vehicleModel ? `მარკა და მოდელი: ${input.vehicleModel}` : null,
      serviceType ? `მომსახურება: ${serviceType.nameKa}` : null,
      input.note ? `კომენტარი: ${input.note}` : null,
    ]
      .filter(Boolean)
      .join("\n") || null;

  const imageUrls: string[] = [];
  try {
    for (const file of files) imageUrls.push(await savePrivateImage("workshop-bookings", file));
    const request = await callbackRequestsRepository.create({
      kind: "WORKSHOP",
      vehicleListingId: null,
      itemTitle,
      name: input.name,
      phone: input.phone,
      preferredTime,
      note,
      imageUrls,
    });
    notifyAdmin(request.id, {
      customerName: input.name,
      phone: input.phone,
      itemTitle,
      preferredTime: preferredTime ?? "—",
      note: [note, imageUrls.length > 0 ? `ფოტო: ${imageUrls.length}` : null].filter(Boolean).join("\n"),
    });
    return { id: request.id };
  } catch (error) {
    for (const ref of imageUrls) deletePrivateImage(ref);
    throw error;
  }
}

type AdminRow = NonNullable<Awaited<ReturnType<typeof callbackRequestsRepository.findByIdForAdmin>>>;

function toResponse(row: AdminRow) {
  return {
    id: row.id,
    kind: row.kind,
    itemTitle: row.itemTitle,
    vehicleListing: row.vehicleListing,
    name: row.name,
    phone: row.phone,
    preferredTime: row.preferredTime,
    note: row.note,
    productLink: row.productLink,
    // Private photos are served only through the staff route below — the
    // response carries that route, never a file path. (Requests from before
    // private storage still hold a public /uploads URL; passed through.)
    imageUrls: row.imageUrls.map((url, index) =>
      isPrivateImageRef(url) ? `/api/callback-requests/${row.id}/images/${index}` : url,
    ),
    status: row.status,
    adminNote: row.adminNote,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
    resolvedBy: row.resolvedBy,
  };
}

export async function listCallbackRequests(query: ListCallbackRequestsQuery) {
  const page = query.page ?? 1;
  const { rows, total } = await callbackRequestsRepository.findManyForAdmin(query.status, page, query.kind);
  return { requests: rows.map(toResponse), total, page, pageSize: RESOLVED_REQUESTS_PAGE_SIZE };
}

export function countOpenCallbackRequests() {
  return callbackRequestsRepository.countOpen();
}

export async function resolveCallbackRequest(id: number, adminUserId: number, adminNote: string | undefined) {
  const result = await callbackRequestsRepository.resolve(id, adminUserId, adminNote?.trim() || null);
  if (result.count === 0) {
    const existing = await callbackRequestsRepository.findByIdForAdmin(id);
    if (!existing) throw new ApiError(404, "თხოვნა ვერ მოიძებნა");
    throw new ApiError(409, "თხოვნა უკვე დამუშავებულია");
  }
  return toResponse((await callbackRequestsRepository.findByIdForAdmin(id))!);
}

export async function markCallbackRequestInProgress(id: number, adminNote: string | undefined) {
  const result = await callbackRequestsRepository.markInProgress(id, adminNote?.trim() || null);
  if (result.count === 0) {
    const existing = await callbackRequestsRepository.findByIdForAdmin(id);
    if (!existing) throw new ApiError(404, "თხოვნა ვერ მოიძებნა");
    throw new ApiError(409, "თხოვნა უკვე აღებულია ან დამუშავებულია");
  }
  return toResponse((await callbackRequestsRepository.findByIdForAdmin(id))!);
}

// Staff-only photo download (callback-requests.routes.ts) — the absolute
// path of the request's index-th private photo.
export async function getCallbackRequestImagePath(id: number, index: number): Promise<string> {
  const row = await prisma.callbackRequest.findUnique({ where: { id }, select: { imageUrls: true } });
  const ref = row?.imageUrls[index];
  const filePath = ref ? resolvePrivateImagePath(ref) : null;
  if (!filePath) throw new ApiError(404, "ფოტო ვერ მოიძებნა");
  return filePath;
}

// Prune helper (callback-requests-prune.ts): a deleted request's photos go
// with it — private ones from disk, legacy public ones from storage.
export function deleteRequestImages(imageUrls: string[]) {
  for (const url of imageUrls) {
    if (isPrivateImageRef(url)) deletePrivateImage(url);
    else void deleteUploadedImage(url);
  }
}
