"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { Modal } from "@/components/shared/Modal";
import { Loader } from "@/components/shared/Loader";
import { Select } from "@/components/shared/Select";
import { ApiRequestError, resolveMediaUrl } from "@/lib/api/client";
import { formatDateTime, formatPrice } from "@/lib/format";
import {
  getAdminOrderInvoiceUrl,
  getAdminOrderPackingSlipUrl,
  getAnyOrder,
  updateOrderStatus,
  updateOrderTracking,
  retryOrderFinaSync,
  type AdminOrder,
} from "@/lib/api/orders";
import { syncOrderStock, type OrderStockSyncItem } from "@/lib/api/fina-sync";
import { listLookupItems, type LookupItem } from "@/lib/api/lookups";
import { FinaSyncBadge } from "./FinaSyncBadge";
import { FinaResolvePanel } from "./FinaResolvePanel";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { StockVerificationPanel } from "./StockVerificationPanel";
import { DELIVERY_SPEED_LABELS, DELIVERY_METHOD_LABELS, PAYMENT_METHOD_LABELS, RISK_FLAG_LABELS } from "./order-labels";


// System statuses in lifecycle order — see the backend's STATUS_RANK
// (orders-admin.service.ts). Custom statuses have no rank.
const STATUS_RANK: Partial<Record<string, number>> = {
  PENDING: 0,
  CONFIRMED: 1,
  SHIPPED: 2,
  READY_FOR_PICKUP: 2,
  DELIVERED: 3,
};
// Each delivery method has its own "step 2" status (backend
// assertStatusMatchesDeliveryMethod) — the other one isn't offered.
const STATUS_ONLY_FOR: Partial<Record<string, "COURIER" | "PICKUP">> = {
  SHIPPED: "COURIER",
  READY_FOR_PICKUP: "PICKUP",
};

export function OrderDetailModal({
  orderId,
  statuses,
  onClose,
  onStatusChanged,
}: {
  orderId: number;
  statuses: LookupItem[];
  onClose: () => void;
  onStatusChanged: () => void;
}) {
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusId, setStatusId] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [syncingStock, setSyncingStock] = useState(false);
  const [retryingFina, setRetryingFina] = useState(false);
  const [stockByVariantId, setStockByVariantId] = useState<Map<number, OrderStockSyncItem>>(new Map());
  const [cancellationReasons, setCancellationReasons] = useState<LookupItem[]>([]);
  const [cancellationReasonId, setCancellationReasonId] = useState("");
  const [cancellationNote, setCancellationNote] = useState("");
  // Entered with the move to SHIPPED, or edited any time on a courier order.
  const [trackingInput, setTrackingInput] = useState("");
  const [savingTracking, setSavingTracking] = useState(false);

  useEffect(() => {
    let cancelled = false;

    Promise.all([getAnyOrder(orderId), listLookupItems("cancellation-reasons")])
      .then(([data, reasons]) => {
        if (!cancelled) {
          setOrder(data);
          setStatusId(String(data.status.id));
          setTrackingInput(data.trackingNumber ?? "");
          setCancellationReasons(reasons);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        const message =
          error instanceof ApiRequestError ? error.message : "შეკვეთის ინფორმაციის ჩატვირთვა ვერ მოხერხდა";
        toast.error(message);
        onClose();
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId, onClose]);

  const targetStatusKey = statuses.find((status) => String(status.id) === statusId)?.key;
  const isCancellingTo = targetStatusKey === "CANCELLED";
  const isShippingTo = targetStatusKey === "SHIPPED";

  async function handleTrackingSave() {
    if (!order) return;
    setSavingTracking(true);
    try {
      const updated = await updateOrderTracking(order.id, trackingInput.trim() || null);
      setOrder(updated);
      setTrackingInput(updated.trackingNumber ?? "");
      toast.success("თრექინგ ნომერი შენახულია");
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა");
    } finally {
      setSavingTracking(false);
    }
  }

  async function handleStatusSave() {
    if (!order || statusId === String(order.status.id)) return;

    if (isCancellingTo && !cancellationReasonId) {
      toast.error("შეკვეთის გაუქმებისას მიზეზის მითითება საჭიროა");
      return;
    }

    setSavingStatus(true);
    try {
      const updated = await updateOrderStatus(
        order.id,
        Number(statusId),
        isCancellingTo ? Number(cancellationReasonId) : undefined,
        isCancellingTo ? cancellationNote.trim() || undefined : undefined,
        isShippingTo ? trackingInput.trim() || undefined : undefined,
      );
      setOrder(updated);
      setCancellationReasonId("");
      setCancellationNote("");
      onStatusChanged();
      toast.success("სტატუსი განახლდა და მომხმარებელს ეცნობა იმეილით");
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "სტატუსის განახლება ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleSyncStock() {
    if (!order) return;

    setSyncingStock(true);
    try {
      const result = await syncOrderStock(order.id);
      setStockByVariantId(new Map(result.items.map((item) => [item.productVariantId, item])));
      if (result.order) {
        // Every linked item was confirmed and the order was still PENDING —
        // the backend auto-confirmed it (see confirmOrderAfterFinaCheck).
        setOrder(result.order);
        setStatusId(String(result.order.status.id));
        onStatusChanged();
        toast.success(`FINA-ში დადასტურდა — შეკვეთა ავტომატურად გადავიდა სტატუსზე „${result.order.status.nameKa}“`);
      } else if (result.checked === 0) {
        toast.info("ამ შეკვეთაში FINA-სთან დაკავშირებული პროდუქტი არ არის");
      } else if (result.items.some((item) => item.shortfall > 0)) {
        // FINA holds fewer units than the web orders it hasn't recorded yet
        // need — the order was NOT confirmed (see the backend's syncOrder).
        const short = result.items.reduce((sum, item) => sum + item.shortfall, 0);
        toast.error(
          `FINA-ში მარაგი არ ჰყოფნის — აკლია ${short} ერთეული. შეკვეთა არ დადასტურდა; გადაამოწმეთ მარაგი ან გააუქმეთ შეკვეთა.`,
        );
      } else {
        toast.success(`შემოწმდა ${result.checked} პროდუქტი, განახლდა ${result.updated}`);
      }
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "მარაგის სინქრონიზაცია ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setSyncingStock(false);
    }
  }

  async function handleRetryFinaSync() {
    if (!order) return;

    setRetryingFina(true);
    try {
      const updated = await retryOrderFinaSync(order.id);
      setOrder(updated);
      onStatusChanged();
      toast.success("FINA-ში წარმატებით გაიგზავნა");
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "FINA-ში გაგზავნა ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setRetryingFina(false);
    }
  }

  // Forward-only, same rule as the backend's assertStatusTransitionAllowed
  // (orders-admin.service.ts): a system status the order already reached
  // (or passed) isn't offered again; custom statuses and cancellation are,
  // until the order is delivered.
  const reachedKeys = new Set(
    order ? [order.status.key, ...order.statusHistory.map((entry) => entry.status.key)] : [],
  );
  const isDelivered = reachedKeys.has("DELIVERED");
  const highestReachedRank = Math.max(-1, ...[...reachedKeys].map((key) => STATUS_RANK[key] ?? -1));
  const statusOptions = statuses
    .filter((status) => {
      if (order && status.id === order.status.id) return true;
      const onlyFor = STATUS_ONLY_FOR[status.key];
      if (order && onlyFor && onlyFor !== order.deliveryMethod) return false;
      const rank = STATUS_RANK[status.key];
      return rank == null || rank > highestReachedRank;
    })
    .map((status) => ({ value: String(status.id), label: status.nameKa }));
  const cancellationReasonOptions = cancellationReasons.map((reason) => ({
    value: String(reason.id),
    label: reason.nameKa,
  }));

  return (
    <Modal open onClose={onClose} title="შეკვეთის დეტალები" size="2xl">
      {loading || !order ? (
        <div className="flex justify-center py-10">
          <Loader size="lg" />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold">{order.orderCode}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(order.createdAt)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href={getAdminOrderInvoiceUrl(order.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text"
                >
                  ინვოისის ბეჭდვა
                </a>
                <a
                  href={getAdminOrderPackingSlipUrl(order.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-text"
                >
                  შეფუთვის ფურცელი
                </a>
              </div>
            </div>
            {order.status.key === "CANCELLED" ? (
              <p className="text-sm text-muted-foreground">
                გაუქმებული შეკვეთის სტატუსის შეცვლა შეუძლებელია — მომხმარებელს შეუძლია იგივე შეკვეთა
                თავიდან გააკეთოს.
              </p>
            ) : isDelivered ? (
              <p className="text-sm text-muted-foreground">
                მიწოდებული შეკვეთის სტატუსი საბოლოოა — საქონლის დაბრუნება FINA-ში აღირიცხება.
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-44">
                  <Select
                    options={statusOptions}
                    value={statusId}
                    onChange={setStatusId}
                    ariaLabel="შეკვეთის სტატუსი"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleStatusSave}
                  disabled={savingStatus || statusId === String(order.status.id)}
                  className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingStatus ? "..." : "შენახვა"}
                </button>
              </div>
            )}
          </div>

          {order.needsStockVerification && order.stockVerifiedAt == null && order.status.key !== "CANCELLED" && (
            <StockVerificationPanel
              order={order}
              statuses={statuses}
              cancellationReasons={cancellationReasons}
              onUpdated={(updated) => {
                setOrder(updated);
                setStatusId(String(updated.status.id));
                onStatusChanged();
              }}
            />
          )}
          {order.items.some((item) => item.missingAtVerification) && (
            <div className="rounded-xl border border-border bg-muted/50 p-4 text-sm">
              <p className="font-semibold text-foreground">გაუქმდა — ნივთი არ აღმოჩნდა მარაგში</p>
              <p className="mt-1 text-muted-foreground">
                საიტზე 0-ზე დარჩა:{" "}
                {order.items
                  .filter((item) => item.missingAtVerification)
                  .map((item) => `${item.itemName.ka} (${item.quantity} ც.)`)
                  .join(", ")}{" "}
                — სანამ FINA-ში არ აისახება (ბუღალტერი ასახავს, სინქრონიზაცია მოიტანს).
              </p>
            </div>
          )}

          {order.finaSyncStatus !== "NOT_APPLICABLE" && (
            <div className="flex flex-col gap-2 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">FINA სინქრონიზაცია:</span>
                  <FinaSyncBadge status={order.finaSyncStatus} />
                </div>
                {/* No blind retry while the outcome is unknown — the panel
                    below resolves it instead (a retry could double it). */}
                {(order.finaSyncStatus === "FAILED" || order.finaSyncStatus === "PENDING") &&
                  !order.finaPushUncertain && (
                  <button
                    type="button"
                    onClick={handleRetryFinaSync}
                    disabled={retryingFina}
                    className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {retryingFina ? "იგზავნება..." : "ხელით გაშვება FINA-ში"}
                  </button>
                )}
              </div>
              {/* Why the last push failed or is waiting — notably when FINA
                  may already have the document (no response), so the admin
                  checks FINA before pressing retry. */}
              {order.finaLastError && order.finaSyncStatus !== "SYNCED" && (
                <p className="text-xs text-muted-foreground">{order.finaLastError}</p>
              )}
              {order.finaPushUncertain && order.finaSyncStatus !== "SYNCED" && (
                <FinaResolvePanel
                  order={order}
                  onResolved={(updated) => {
                    setOrder(updated);
                    onStatusChanged();
                  }}
                />
              )}
            </div>
          )}

          {order.paymentStatus !== "NOT_APPLICABLE" && (
            <div className="flex items-center gap-2 rounded-xl border border-border p-4">
              <span className="text-sm font-medium text-foreground">გადახდა:</span>
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
          )}

          {/* Courier orders: tracking number — typed together with the move
              to "out for delivery" (it goes into that email), and editable
              afterwards. */}
          {order.deliveryMethod === "COURIER" && order.status.key !== "CANCELLED" && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-border p-4">
              <label htmlFor="order-tracking-number" className="text-sm font-medium">
                თრექინგ ნომერი
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="order-tracking-number"
                  value={trackingInput}
                  onChange={(event) => setTrackingInput(event.target.value)}
                  maxLength={100}
                  placeholder="კურიერის გზავნილის ნომერი"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                {!isShippingTo && (
                  <button
                    type="button"
                    onClick={handleTrackingSave}
                    disabled={savingTracking || trackingInput.trim() === (order.trackingNumber ?? "")}
                    className="rounded-full border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingTracking ? "..." : "ნომრის შენახვა"}
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {isShippingTo && statusId !== String(order.status.id)
                  ? "შეინახება სტატუსთან ერთად და მოხვდება მომხმარებლის იმეილში."
                  : "მომხმარებელი ხედავს შეკვეთის გვერდზე."}
              </p>
            </div>
          )}

          {isCancellingTo && statusId !== String(order.status.id) && (
            <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="order-cancellation-reason" className="text-sm font-medium">
                  გაუქმების მიზეზი *
                </label>
                <Select
                  id="order-cancellation-reason"
                  options={cancellationReasonOptions}
                  value={cancellationReasonId}
                  onChange={setCancellationReasonId}
                  placeholder="აირჩიეთ მიზეზი"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium">შენიშვნა (არასავალდებულო)</label>
                <textarea
                  value={cancellationNote}
                  onChange={(event) => setCancellationNote(event.target.value)}
                  rows={2}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>
          )}

          {order.cancellationReason && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-destructive">
                გაუქმების მიზეზი
              </p>
              <p className="mt-1 text-sm text-foreground">{order.cancellationReason.nameKa}</p>
              {order.cancellationNote && (
                <p className="mt-1 text-sm text-muted-foreground">{order.cancellationNote}</p>
              )}
            </div>
          )}

          {order.requests.some((request) => request.status === "OPEN") && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
                მომხმარებლის ღია მოთხოვნა
              </p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {order.requests
                  .filter((request) => request.status === "OPEN")
                  .map((request) => (
                    <li key={request.id} className="text-sm">
                      <span className="font-medium text-foreground">
                        {request.type === "CANCEL" ? "გაუქმება" : "დაბრუნება"}
                      </span>
                      <span className="text-muted-foreground"> · {formatDateTime(request.createdAt)}</span>
                      {request.reason && <p className="whitespace-pre-line text-muted-foreground">{request.reason}</p>}
                    </li>
                  ))}
              </ul>
              <Link href="/admin/order-requests" className="mt-2 inline-block text-sm font-medium text-primary-text hover:underline">
                მოთხოვნების გვერდი →
              </Link>
            </div>
          )}

          {order.statusHistory.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">სტატუსის ისტორია</p>
              <ol className="mt-2 flex flex-col gap-1.5 border-l border-border pl-4">
                {order.statusHistory.map((entry, index) => (
                  <li key={index} className="relative text-sm">
                    <span className="absolute -left-[1.3rem] top-1.5 size-2 rounded-full bg-primary" />
                    <span className="font-medium text-foreground">{entry.status.nameKa}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatDateTime(entry.createdAt)}
                      {entry.changedBy ? ` · ${entry.changedBy.firstName} ${entry.changedBy.lastName}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {order.riskFlags.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
                რისკის სიგნალები
              </p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {order.riskFlags.map((flag, index) => (
                  <li key={index} className="text-sm">
                    <span className="font-medium text-foreground">{RISK_FLAG_LABELS[flag.type]}</span>
                    {flag.detail && <span className="text-muted-foreground"> — {flag.detail}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                მყიდველი
              </p>
              <p className="mt-1 text-sm">
                {order.buyer.firstName} {order.buyer.lastName}
              </p>
              <p className="text-sm text-muted-foreground">{order.buyer.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                მიწოდება
              </p>
              <p className="mt-1 text-sm">{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</p>
              <p className="text-sm text-muted-foreground">{PAYMENT_METHOD_LABELS[order.paymentMethod]}</p>
              {order.deliverySpeed && (
                <p className="text-sm text-muted-foreground">{DELIVERY_SPEED_LABELS[order.deliverySpeed]}</p>
              )}
              {order.bank && (
                <p className="text-sm text-muted-foreground">ბანკი: {order.bank.name.ka}</p>
              )}
              {order.paymentTransactionId && (
                <p className="text-sm text-muted-foreground">
                  ტრანზაქციის ID: {order.paymentTransactionId}
                </p>
              )}
              {order.paymentPlanLabel && (
                <p className="text-sm text-muted-foreground">გეგმა: {order.paymentPlanLabel}</p>
              )}
              {order.shippingSnapshot && (
                <p className="text-sm text-muted-foreground">
                  {order.shippingSnapshot.phone} · {order.shippingSnapshot.city.nameKa},{" "}
                  {order.shippingSnapshot.street}
                  {order.shippingSnapshot.building ? `, ${order.shippingSnapshot.building}` : ""}
                  {order.shippingSnapshot.apartment ? `, ბინა ${order.shippingSnapshot.apartment}` : ""}
                </p>
              )}
            </div>
          </div>

          {order.status.key === "PENDING" && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
              შეკვეთის განთავსებისას მარაგი ვერ დადასტურდა FINA-ში (მაგ. FINA დროებით მიუწვდომელი იყო) —
              შეკვეთა „მუშავდება“ სტატუსშია, სანამ ხელით არ გადაამოწმებთ. დააჭირეთ „FINA მარაგის შემოწმებას“
              ქვემოთ — თუ ყველა ნივთი დადასტურდება, შეკვეთა ავტომატურად გადავა „დადასტურებულია“ სტატუსზე.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold">ნივთები</h4>
              <button
                type="button"
                onClick={handleSyncStock}
                disabled={syncingStock}
                className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                {syncingStock ? "შემოწმდება..." : "FINA მარაგის შემოწმება"}
              </button>
            </div>
            <ul className="mt-2 flex flex-col gap-3">
              {order.items.map((item, index) => {
                const imageUrl = resolveMediaUrl(item.imageUrl);
                const stockResult =
                  item.productVariantId != null ? stockByVariantId.get(item.productVariantId) : undefined;
                return (
                  <li key={item.id ?? index} className="flex items-center gap-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {imageUrl ? (
                        <Image
                          src={imageUrl}
                          alt={item.itemName.ka}
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="size-full border border-dashed border-border" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-foreground">
                        {item.itemName.ka}
                        {item.missingAtVerification ? (
                          <span className="ml-2 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-400">
                            არ აღმოჩნდა
                          </span>
                        ) : item.lastUnitAtOrder ? (
                          <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            ბოლო ცალი
                          </span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {item.quantity} × {formatPrice(item.unitPrice)}
                      </span>
                      {stockResult && (
                        <span
                          className={`mt-0.5 text-xs font-medium ${
                            stockResult.newStock === null
                              ? "text-muted-foreground"
                              : stockResult.newStock > 0
                                ? "text-success"
                                : "text-destructive"
                          }`}
                        >
                          {stockResult.newStock === null
                            ? "FINA-ში ვერ მოიძებნა"
                            : `FINA მარაგშია: ${stockResult.newStock} ცალი`}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-foreground">{formatPrice(item.lineTotal)}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {order.promoCode && (
            <div className="flex items-center justify-between rounded-xl bg-muted px-3 py-2 text-sm">
              <span className="font-medium text-foreground">{order.promoCode.code}</span>
              <span className="text-muted-foreground">−{order.promoCode.discountPercent}%</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>ჯამი ფასდაკლებამდე</span>
              <span>{formatPrice(order.subtotal)}</span>
            </div>
            {order.discountTotal > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>ფასდაკლება</span>
                <span>−{formatPrice(order.discountTotal)}</span>
              </div>
            )}
            {order.deliveryCost > 0 && (
              <div className="flex items-center justify-between text-muted-foreground">
                <span>
                  მიტანის ღირებულება
                  {order.deliveryTimeSnapshot ? ` (${order.deliveryTimeSnapshot})` : ""}
                </span>
                <span>{formatPrice(order.deliveryCost)}</span>
              </div>
            )}
            <div className="mt-1 flex items-center justify-between text-lg font-bold text-foreground">
              <span>სულ</span>
              <span className="text-primary-text">{formatPrice(order.total)}</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
