import { getDriveMenuFromServer } from "@/lib/api/server";
import { DriveMenuManager } from "@/components/admin/drive-menu/DriveMenuManager";

export default async function DriveMenuPage() {
  const items = await getDriveMenuFromServer();
  return <DriveMenuManager initialItems={items} />;
}
