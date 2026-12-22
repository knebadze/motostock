import { getSpecialOrderItemsFromServer } from "@/lib/api/server";
import { SpecialOrderItemsManager } from "@/components/admin/special-order-items/SpecialOrderItemsManager";

export default async function SpecialOrderItemsPage() {
  const items = await getSpecialOrderItemsFromServer();
  return <SpecialOrderItemsManager initialItems={items} />;
}
