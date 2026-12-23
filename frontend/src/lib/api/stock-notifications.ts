import { apiClient } from "./client";

// "Notify me when it's back in stock" — public, guests included.
export async function subscribeToStockNotification(input: {
  productVariantId: number;
  email: string;
  locale: string;
  // Honeypot (HoneypotField) — "" for a real visitor.
  website?: string;
}): Promise<void> {
  await apiClient.post("/stock-notifications", input);
}
