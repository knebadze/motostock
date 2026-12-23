"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ApiRequestError } from "@/lib/api/client";
import { formatDateTime, telHref } from "@/lib/format";
import { Pagination, type PagedResult } from "@/components/shared/Pagination";
import { resolveMediaUrl } from "@/lib/api/client";
import {
  listCallbackRequests,
  listResolvedCallbackRequests,
  markCallbackRequestInProgress,
  resolveCallbackRequest,
  type CallbackRequest,
  type CallbackRequestKind,
} from "@/lib/api/callback-requests";

const KIND_LABELS: Record<CallbackRequestKind, string> = {
  LISTING_CALLBACK: "დარეკვის თხოვნა",
  WORKSHOP: "სახელოსნო",
  TOW_TRUCK: "ევაკუატორი",
  SPECIAL_ORDER: "გამოწერა",
};
const KIND_BADGE_CLASSES: Record<CallbackRequestKind, string> = {
  LISTING_CALLBACK: "bg-sky-500/10 text-sky-600",
  WORKSHOP: "bg-violet-500/10 text-violet-600",
  TOW_TRUCK: "bg-orange-500/10 text-orange-600",
  SPECIAL_ORDER: "bg-teal-500/10 text-teal-600",
};
const KINDS = Object.keys(KIND_LABELS) as CallbackRequestKind[];

const STATUS_LABELS: Record<CallbackRequest["status"], string> = {
  OPEN: "ახალი",
  IN_PROGRESS: "მუშავდება",
  RESOLVED: "დამუშავებული",
};
const STATUS_BADGE_CLASSES: Record<CallbackRequest["status"], string> = {
  OPEN: "bg-red-500/10 text-destructive",
  IN_PROGRESS: "bg-amber-500/15 text-amber-600",
  RESOLVED: "bg-green-500/15 text-success",
};
import { ORDER_REQUESTS_CHANGED_EVENT } from "@/components/admin/AdminOrderRequestNotifications";

function CallbackCard({
  request,
  onResolved,
  onTaken,
}: {
  request: CallbackRequest;
  onResolved: (request: CallbackRequest) => void;
  onTaken: (request: CallbackRequest) => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const kind = request.kind;

  async function handleTake() {
    setSaving(true);
    try {
      onTaken(await markCallbackRequestInProgress(request.id, note.trim()));
      setNote("");
      toast.success("თხოვნა აღებულია — „მუშავდება“");
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "თხოვნის განახლება ვერ მოხერხდა");
    } finally {
      setSaving(false);
    }
  }

  async function handleResolve() {
    setSaving(true);
    try {
      onResolved(await resolveCallbackRequest(request.id, note.trim()));
      toast.success("თხოვნა დამუშავებულად მოინიშნა");
    } catch (error) {
      toast.error(error instanceof ApiRequestError ? error.message : "თხოვნის განახლება ვერ მოხერხდა");
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND_BADGE_CLASSES[kind]}`}>
            {KIND_LABELS[kind]}
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE_CLASSES[request.status]}`}>
            {STATUS_LABELS[request.status]}
          </span>
          <span className="font-semibold text-foreground">{request.itemTitle}</span>
          {kind === "LISTING_CALLBACK" && !request.vehicleListing && (
            <span className="text-xs text-muted-foreground">(განცხადება წაშლილია)</span>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{formatDateTime(request.createdAt)}</span>
      </div>

      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">მომხმარებელი</p>
          <p className="mt-1 text-foreground">{request.name}</p>
          <a href={telHref(request.phone)} className="block font-medium text-primary-text hover:underline">
            {request.phone}
          </a>
          {request.preferredTime && (
            <p className="text-muted-foreground">სასურველი დრო: {request.preferredTime}</p>
          )}
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">შენიშვნა</p>
          <p className="mt-1 whitespace-pre-line text-foreground">{request.note || "—"}</p>
          {request.productLink && (
            <p className="mt-2 break-all">
              <span className="text-muted-foreground">ბმული/კოდი: </span>
              {/^https?:\/\//i.test(request.productLink) ? (
                <a
                  href={request.productLink}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="font-medium text-primary-text hover:underline"
                >
                  {request.productLink}
                </a>
              ) : (
                <span className="font-medium text-foreground">{request.productLink}</span>
              )}
            </p>
          )}
        </div>
      </div>

      {request.imageUrls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {request.imageUrls.map((url) => {
            const src = resolveMediaUrl(url) ?? url;
            return (
              <a key={url} href={src} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- admin-only thumbnail */}
                <img src={src} alt="" className="size-20 rounded-lg border border-border object-cover" />
              </a>
            );
          })}
        </div>
      )}

      {request.status !== "RESOLVED" ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {request.status === "IN_PROGRESS" && request.adminNote && (
            <p className="whitespace-pre-line text-sm text-foreground">
              <span className="text-muted-foreground">შენიშვნა: </span>
              {request.adminNote}
            </p>
          )}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted-foreground">შენიშვნა (შიდა, არასავალდებულო)</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="მაგ. დავურეკე, ხვალ მოვა შოურუმში"
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>
          {request.status === "OPEN" && (
            <button
              type="button"
              onClick={() => void handleTake()}
              disabled={saving}
              className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              ავიღე — მუშავდება
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleResolve()}
            disabled={saving}
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? "ინახება..." : "დასრულება — დახურვა"}
          </button>
        </div>
        </div>
      ) : (
        <div className="border-t border-border pt-3 text-sm text-muted-foreground">
          დამუშავდა {request.resolvedAt ? formatDateTime(request.resolvedAt) : ""}
          {request.resolvedBy ? ` · ${request.resolvedBy.firstName} ${request.resolvedBy.lastName}` : ""}
          {request.adminNote && <p className="mt-1 whitespace-pre-line text-foreground">{request.adminNote}</p>}
        </div>
      )}
    </li>
  );
}

// "Call me back" requests from showroom-only listing pages — the second
// section of the customer requests inbox.
export function CallbackRequestsPanel({
  initialOpen,
  onOpenCountChange,
}: {
  initialOpen: CallbackRequest[];
  onOpenCountChange: (count: number) => void;
}) {
  const [tab, setTab] = useState<"OPEN" | "RESOLVED">("OPEN");
  const [open, setOpen] = useState(initialOpen);
  // Resolved = paged history (one page in memory), loaded on tab open.
  const [resolved, setResolved] = useState<PagedResult<CallbackRequest> | null>(null);
  const [loading, setLoading] = useState(false);
  // Type filter — client-side on the (unpaged) active list, server-side on
  // the paged history.
  const [kindFilter, setKindFilter] = useState<CallbackRequestKind | null>(null);
  const newCount = (items: CallbackRequest[]) => items.filter((item) => item.status === "OPEN").length;

  async function showTab(next: "OPEN" | "RESOLVED") {
    setTab(next);
    setLoading(true);
    try {
      if (next === "OPEN") {
        const items = await listCallbackRequests("OPEN");
        setOpen(items);
        onOpenCountChange(newCount(items));
      } else {
        setResolved(await listResolvedCallbackRequests(1, kindFilter ?? undefined));
      }
    } catch {
      toast.error("თხოვნების ჩატვირთვა ვერ მოხერხდა");
    } finally {
      setLoading(false);
    }
  }

  function handleTaken(updated: CallbackRequest) {
    const next = open.map((item) => (item.id === updated.id ? updated : item));
    setOpen(next);
    onOpenCountChange(newCount(next));
    window.dispatchEvent(new Event(ORDER_REQUESTS_CHANGED_EVENT));
  }

  function handleResolved(updated: CallbackRequest) {
    const next = open.filter((item) => item.id !== updated.id);
    setOpen(next);
    onOpenCountChange(newCount(next));
    // Only page 1 shows the newest — elsewhere it just bumps the total.
    setResolved((current) =>
      current
        ? {
            ...current,
            items:
              current.page === 1 && (kindFilter == null || kindFilter === updated.kind)
                ? [updated, ...current.items].slice(0, current.pageSize)
                : current.items,
            total: current.total + 1,
          }
        : current,
    );
    window.dispatchEvent(new Event(ORDER_REQUESTS_CHANGED_EVENT));
  }

  const items =
    tab === "OPEN"
      ? open.filter((item) => kindFilter == null || item.kind === kindFilter)
      : (resolved?.items ?? []);

  async function showResolvedPage(page: number, kind: CallbackRequestKind | null = kindFilter) {
    setLoading(true);
    try {
      setResolved(await listResolvedCallbackRequests(page, kind ?? undefined));
    } catch {
      toast.error("თხოვნების ჩატვირთვა ვერ მოხერხდა");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <p className="text-sm text-muted-foreground">
        საიტის ფორმებიდან შემოსული თხოვნები: დარეკვა განცხადებიდან, სახელოსნოში ჩაწერა, ევაკუატორი და
        გამოწერა. აიღეთ („მუშავდება“), დაუკავშირდით მომხმარებელს და დახურეთ.
      </p>
      <div className="mt-4 flex gap-2">
        {(["OPEN", "RESOLVED"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => void showTab(value)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              tab === value
                ? "bg-primary text-primary-foreground"
                : "border border-border text-foreground hover:bg-muted"
            }`}
          >
            {value === "OPEN" ? `აქტიური (${open.length})` : "დამუშავებული"}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="თხოვნის ტიპი">
        {([null, ...KINDS] as (CallbackRequestKind | null)[]).map((value) => {
          const count =
            tab === "OPEN" ? open.filter((item) => value == null || item.kind === value).length : null;
          return (
            <button
              key={value ?? "ALL"}
              type="button"
              aria-pressed={kindFilter === value}
              onClick={() => {
                setKindFilter(value);
                if (tab === "RESOLVED") void showResolvedPage(1, value);
              }}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                kindFilter === value
                  ? "bg-foreground text-background"
                  : "border border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {value == null ? "ყველა" : KIND_LABELS[value]}
              {count != null ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>
      {loading ? (
        <p className="mt-6 text-sm text-muted-foreground">იტვირთება...</p>
      ) : items.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {tab === "OPEN" ? "აქტიური თხოვნა არ არის." : "დამუშავებული თხოვნა ჯერ არ არის."}
        </p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {items.map((request) => (
            <CallbackCard key={request.id} request={request} onResolved={handleResolved} onTaken={handleTaken} />
          ))}
        </ul>
      )}
      {tab === "RESOLVED" && resolved && !loading && (
        <Pagination
          currentPage={resolved.page}
          totalPages={Math.max(1, Math.ceil(resolved.total / resolved.pageSize))}
          onPageChange={(page) => void showResolvedPage(page)}
        />
      )}
    </div>
  );
}
