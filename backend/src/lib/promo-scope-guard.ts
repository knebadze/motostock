import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/prisma/index.js";
import { ApiError } from "./ApiError.js";

type Tx = Prisma.TransactionClient;

// Deletes a catalog entity a promo code can be scoped to (category, vehicle
// brand/model, attribute, attribute option) — unless a promo code is scoped
// to it. PromoCode's scope columns are ON DELETE SET NULL, and a null scope
// means "everything": deleting the one category a code was meant for would
// silently turn it into a store-wide discount. Same rule product-brands
// .service.ts's deleteProductBrand already applied; this is the shared form
// for the other five.
//
// The row lock (`lockSql`, a SELECT … FOR UPDATE on the entity) makes a
// promo save pointing at this entity wait for — then fail on — the delete,
// instead of racing past the count. FK violations from `remove` propagate
// unchanged, so each caller's existing isForeignKeyViolation handling still
// applies.
export async function deleteUnlessPromoScoped(opts: {
  lockSql: Prisma.Sql;
  promoWhere: Prisma.PromoCodeWhereInput;
  remove: (tx: Tx) => Promise<unknown>;
  // Nominative, e.g. "კატეგორია" — "<label> გამოიყენება N პრომოკოდში".
  entityLabel: string;
}): Promise<void> {
  const promoCodes = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(opts.lockSql);
    const count = await tx.promoCode.count({ where: opts.promoWhere });
    if (count > 0) return count;
    await opts.remove(tx);
    return 0;
  });

  if (promoCodes > 0) {
    throw new ApiError(
      409,
      `${opts.entityLabel} გამოიყენება ${promoCodes} პრომოკოდში. ჯერ შეცვალეთ ან წაშალეთ ისინი — წაშლის შემდეგ ფასდაკლება მთელ კატალოგზე გავრცელდებოდა.`,
      "PROMO_CODE_SCOPE_IN_USE",
    );
  }
}
