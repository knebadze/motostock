"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Tabs } from "@/components/shared/Tabs";
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { updateEmailTemplate, type EmailTemplate } from "@/lib/api/email-templates";
import { ApiRequestError } from "@/lib/api/client";

const TYPE_LABELS: Record<EmailTemplate["key"], string> = {
  ORDER_PLACED: "შეკვეთის მიღება",
  ORDER_CONFIRMED: "დადასტურება",
  ORDER_SHIPPED: "გზაშია",
  ORDER_DELIVERED: "ჩაბარება",
  ORDER_CANCELLED: "გაუქმება",
  ORDER_READY_FOR_PICKUP: "მზადაა გასატანად",
  NEW_ORDER_ADMIN: "ახალი შეკვეთა (ადმინი)",
  ORDER_REQUEST_ADMIN: "გაუქმების/დაბრუნების მოთხოვნა (ადმინი)",
  CALLBACK_REQUEST_ADMIN: "დარეკვის თხოვნა (ადმინი)",
  BIRTHDAY: "დაბადების დღე",
  BACK_IN_STOCK: "მარაგში დაბრუნდა",
  ORDER_OUT_OF_STOCK: "შეკვეთა — ნივთი არ აღმოჩნდა მარაგში",
  STOCK_VERIFICATION_OVERDUE_ADMIN: "გადაუმოწმებელი შეკვეთა — ვადა გავიდა (ადმინი)",
  LAST_UNIT_ORDER_ADMIN: "ბოლო ცალი გაიყიდა საიტზე — გადადეთ (ადმინი)",
};

// Not every key gets the same variables at send time (see
// email-templates.service.ts's sendEmailTemplate call sites) — BIRTHDAY has
// no order to reference, so showing orderCode/total there would invite an
// admin to type a placeholder that's silently left as literal "{{...}}"
// text in the sent email (see renderText's "leave unmatched tokens as-is"
// behavior).
const AVAILABLE_PLACEHOLDERS: Record<EmailTemplate["key"], string[]> = {
  ORDER_PLACED: ["customerName", "orderCode", "total"],
  ORDER_CONFIRMED: ["customerName", "orderCode", "total"],
  ORDER_SHIPPED: ["customerName", "orderCode", "total", "trackingNumber"],
  ORDER_DELIVERED: ["customerName", "orderCode", "total"],
  ORDER_CANCELLED: ["customerName", "orderCode", "total"],
  ORDER_READY_FOR_PICKUP: ["customerName", "orderCode", "total", "shopAddress"],
  NEW_ORDER_ADMIN: ["customerName", "orderCode", "total"],
  ORDER_REQUEST_ADMIN: ["customerName", "orderCode", "total", "requestType", "reason"],
  CALLBACK_REQUEST_ADMIN: ["customerName", "phone", "itemTitle", "preferredTime", "note"],
  BIRTHDAY: ["customerName"],
  BACK_IN_STOCK: ["productName", "productUrl"],
  ORDER_OUT_OF_STOCK: ["customerName", "orderCode", "total", "missingItems"],
  STOCK_VERIFICATION_OVERDUE_ADMIN: ["orderCode", "customerName", "phone", "total", "items", "hours", "ordersUrl"],
  LAST_UNIT_ORDER_ADMIN: ["orderCode", "customerName", "phone", "total", "items", "delivery", "ordersUrl"],
};

const inputClassName =
  "rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function EmailTemplateForm({
  template,
  onSaved,
}: {
  template: EmailTemplate;
  onSaved: (template: EmailTemplate) => void;
}) {
  const [subjectKa, setSubjectKa] = useState(template.subject.ka);
  const [subjectEn, setSubjectEn] = useState(template.subject.en);
  const [subjectRu, setSubjectRu] = useState(template.subject.ru);
  const [bodyKa, setBodyKa] = useState(template.body.ka);
  const [bodyEn, setBodyEn] = useState(template.body.en);
  const [bodyRu, setBodyRu] = useState(template.body.ru);
  const [saving, setSaving] = useState(false);

  const dirty =
    subjectKa !== template.subject.ka ||
    subjectEn !== template.subject.en ||
    subjectRu !== template.subject.ru ||
    bodyKa !== template.body.ka ||
    bodyEn !== template.body.en ||
    bodyRu !== template.body.ru;

  async function handleSave() {
    if (!subjectKa.trim() || !subjectEn.trim() || !subjectRu.trim()) {
      toast.error("სათაური სამივე ენაზეა საჭირო");
      return;
    }
    if (!bodyKa.trim() || !bodyEn.trim() || !bodyRu.trim()) {
      toast.error("ტექსტი სამივე ენაზეა საჭირო");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateEmailTemplate(template.id, {
        subject: { ka: subjectKa.trim(), en: subjectEn.trim(), ru: subjectRu.trim() },
        body: { ka: bodyKa, en: bodyEn, ru: bodyRu },
      });
      onSaved(updated);
      toast.success("შენახულია");
    } catch (error) {
      const message = error instanceof ApiRequestError ? error.message : "შენახვა ვერ მოხერხდა";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
        ხელმისაწვდომი placeholder-ები:{" "}
        {AVAILABLE_PLACEHOLDERS[template.key].map((name, index) => (
          <span key={name}>
            {index > 0 && ", "}
            <code>{`{{${name}}}`}</code>
          </span>
        ))}{" "}
        — ავტომატურად ჩანაცვლდება რეალური მონაცემით გაგზავნისას.
      </p>
      <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-600">
        ამჟამად მომხმარებელს ყოველთვის ქართული ვერსია ეგზავნება, მიუხედავად მისი ენისა — სისტემას
        ჯერ არ აქვს თითო მომხმარებლის ენის პრეფერენცია დამახსოვრებული. ინგლისური და რუსული ვერსიები
        ინახება მომავალი გამოყენებისთვის, მაგრამ გაგზავნაზე ჯერ არ მოქმედებს.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">სათაური (ქართულად)</label>
          <input value={subjectKa} onChange={(event) => setSubjectKa(event.target.value)} className={inputClassName} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">სათაური (ინგლისურად)</label>
          <input value={subjectEn} onChange={(event) => setSubjectEn(event.target.value)} className={inputClassName} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground">სათაური (რუსულად)</label>
          <input value={subjectRu} onChange={(event) => setSubjectRu(event.target.value)} className={inputClassName} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium">ტექსტი (ქართულად)</label>
        <RichTextEditor value={bodyKa} onChange={setBodyKa} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium">ტექსტი (ინგლისურად)</label>
        <RichTextEditor value={bodyEn} onChange={setBodyEn} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium">ტექსტი (რუსულად)</label>
        <RichTextEditor value={bodyRu} onChange={setBodyRu} />
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={!dirty || saving}
        className="self-start rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "ინახება..." : "შენახვა"}
      </button>
    </div>
  );
}

export function EmailTemplatesManager({
  initialTemplates,
}: {
  initialTemplates: EmailTemplate[];
}) {
  const [templates, setTemplates] = useState(initialTemplates);

  function updateOne(updated: EmailTemplate) {
    setTemplates((current) =>
      current.map((template) => (template.id === updated.id ? updated : template)),
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">იმეილის შაბლონები</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        ეს ტექსტები ავტომატურად ეგზავნება — შეკვეთის გაფორმების, სტატუსის ცვლილებისა და
        მომხმარებლის დაბადების დღის დროს.
      </p>

      <div className="mt-6">
        <Tabs
          tabs={templates.map((template) => ({
            key: template.key,
            label: TYPE_LABELS[template.key],
            content: <EmailTemplateForm template={template} onSaved={updateOne} />,
          }))}
        />
      </div>
    </div>
  );
}
