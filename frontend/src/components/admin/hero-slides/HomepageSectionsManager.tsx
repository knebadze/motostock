"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Toggle } from "@/components/shared/Toggle";
import { Select } from "@/components/shared/Select";
import type { Category } from "@/lib/api/categories";
import type { Collection } from "@/lib/api/collections";
import { useOptimisticToggle } from "@/components/shared/useOptimisticToggle";
import {
  moveHomepageSection,
  updateHomepageSection,
  type HomepageSection,
} from "@/lib/api/homepage-sections";
import { ApiRequestError } from "@/lib/api/client";

const TYPE_LABELS: Record<HomepageSection["type"], string> = {
  DISCOUNTED_PRODUCTS: "ფასდაკლებული პროდუქტები",
  POPULAR_PRODUCTS: "პოპულარული პროდუქტები",
  DISCOUNTED_VEHICLES: "ფასდაკლებული ტრანსპორტი",
  POPULAR_VEHICLES: "პოპულარული ტრანსპორტი",
  DISCOUNTED_MIXED: "ფასდაკლებული პროდუქტები და ტრანსპორტი (შერეული)",
  POPULAR_MIXED: "პოპულარული პროდუქტები და ტრანსპორტი (შერეული)",
  FEATURED_MIXED: "ახალი პროდუქცია და ტრანსპორტი (შერეული)",
  CATEGORIES: "კატეგორიები",
  POPULAR_FOR_VEHICLE: "ჩემი გარაჟი — ვიზიტორის ტექნიკის ნაწილები (ცარიელ გარაჟზე — დამატების ბანერი)",
  RECOMMENDED_FOR_YOU: "რეკომენდებული (პერსონალიზებული)",
  RECENTLY_VIEWED: "ბოლოს ნანახი",
  SEASONAL_PRODUCTS: "სეზონური პროდუქტები (ავტომატური: აპრ–სექ ზაფხულის, ოქტ–მარ ზამთრის)",
  SPECIAL_OFFERS: "სპეციალური შეთავაზებები (ბანერები — მართვა „სპეციალური შეთავაზებების“ ჩანართში)",
  NEEDS: "შეარჩიე საჭიროების მიხედვით (კოლექციების ბარათები)",
};

// RECOMMENDED_FOR_YOU: how products get into the section — keep in sync
// with recommendations.service.ts's computeRecommended.
function RecommendedRulesNote() {
  return (
    <details className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        რა პრინციპით ხვდება პროდუქტები ამ სექციაში
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <div>
          <p className="font-medium text-foreground">რას ვეყრდნობით</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>მომხმარებლის შეძენებს (გაუქმებული შეკვეთები არ ითვლება), wishlist-სა და ნანახ პროდუქტებს.</li>
            <li>
              სიგნალის სიძლიერე: შეძენა &gt; wishlist &gt; ნახვა (წონები — პარამეტრები › ძიება და რეკომენდაციები).
            </li>
            <li>სტუმარს (შესვლის გარეშე) — მისი ნახვები, wishlist და ბრაუზერში შენახული გარაჟი.</li>
            <li>
              თუ არაფერი უნახავს, არ შეუნახავს და არ უყიდია — სექცია არ ჩანს (პოპულარულებს ცალკე სექცია
              აქვს).
            </li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-foreground">რა არასდროს ჩანს</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>უკვე ნაყიდი პროდუქტი.</li>
            <li>ნანახი პროდუქტი (ისინი „ბოლოს ნანახში&rdquo; ჩანს).</li>
            <li>
              ნაყიდის კატეგორიის პროდუქტები — კატეგორიის „განმეორებითი შეთავაზების&rdquo; მიხედვით: ჩაფხუტის
              ყიდვის შემდეგ სხვა ჩაფხუტი აღარ; ზეთი — მხოლოდ მითითებული დღეების გასვლის შემდეგ
              (კატეგორიები › რედაქტირება).
            </li>
            <li>პროდუქტი, რომელსაც აქტიური ვარიანტი არ აქვს.</li>
            <li>
              ნაწილი, რომელიც გარაჟის არცერთ ტექნიკას არ ერგება (ჩაფხუტი, ეკიპირება და სხვა ტექნიკაზე
              დამოუკიდებელი პროდუქტები ყოველთვის გადის).
            </li>
            <li>
              საპირისპირო სეზონის ეკიპირება: საზაფხულოს ყიდვის შემდეგ — არა ზამთრის (თუ „ერთად შეძენით&rdquo;
              არ არის მიბმული).
            </li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-foreground">რა ჩანს — ამ რიგითობით</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            <li>
              wishlist-ის ჯერ არნაყიდი პროდუქტები — სექციის მაქსიმუმ ნახევარი (მეტი მხოლოდ მაშინ, როცა სხვა
              არაფერი ავსებს).
            </li>
            <li>ნაყიდის / შენახულის / ნანახის „ერთად ყიდულობენ&rdquo; წყვილები (პროდუქტის რედაქტირებიდან).</li>
            <li>
              „ერთად შეძენის&rdquo; თეგით დაკავშირებული პროდუქტები სხვა კატეგორიიდან (ჩაფხუტი → ვიზორი, პინლოქი,
              ინტერკომი).
            </li>
            <li>ხარჯვადი პროდუქტები, რომელთა განმეორების ვადაც გავიდა (ზეთი, ფილტრი, საპოხი…).</li>
            <li>
              იმავე სეზონის (ან ყველა სეზონის) ეკიპირება სხვა კატეგორიიდან: საზაფხულო ხელთათმანი → საზაფხულო
              ქურთუკი, შარვალი, ჩექმა.
            </li>
            <li>
              ალტერნატივები კატეგორიებში, რომლებსაც ათვალიერებს / შეინახა, მაგრამ ჯერ არაფერი უყიდია.
            </li>
          </ol>
          <p className="mt-1">
            თითოეულ საფეხურში: ჯერ უფრო ძლიერი სიგნალიდან მოსული, შემდეგ მისთვის ნაცნობი ბრენდის, შემდეგ უფრო
            ახალი პროდუქტი. შედეგი რამდენიმე წუთით ქეშირდება (პარამეტრები › ძიება და რეკომენდაციები).
          </p>
        </div>
      </div>
    </details>
  );
}

const MIXED_TYPES: HomepageSection["type"][] = ["DISCOUNTED_MIXED", "POPULAR_MIXED", "FEATURED_MIXED"];

// "ჩაფხუტები › ღია ჩაფხუტები" — a category's full path, so a deep pick is
// recognizable in the list.
function categoryPaths(categories: Category[]): Map<number, string> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const paths = new Map<number, string>();
  for (const category of categories) {
    const names: string[] = [];
    const seen = new Set<number>();
    let current: Category | undefined = category;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      names.unshift(current.name.ka);
      current = current.parentId != null ? byId.get(current.parentId) : undefined;
    }
    paths.set(category.id, names.join(" › "));
  }
  return paths;
}

// CATEGORIES section: which categories (any depth) the homepage shows, in
// order. Empty = the top-level categories automatically.
function CategoryPicker({
  categories,
  value,
  onChange,
}: {
  categories: Category[];
  value: number[];
  onChange: (value: number[]) => void;
}) {
  const paths = categoryPaths(categories);
  const options = categories
    .filter((category) => !value.includes(category.id))
    .map((category) => ({ value: String(category.id), label: paths.get(category.id) ?? category.name.ka }))
    .sort((a, b) => a.label.localeCompare(b.label, "ka"));
  const move = (index: number, direction: -1 | 1) => {
    const next = [...value];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onChange(next);
  };
  const iconButton =
    "flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30";

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">გამოსაჩენი კატეგორიები</p>
      <p className="text-xs text-muted-foreground">
        აირჩიეთ ნებისმიერი დონის კატეგორია და დაალაგეთ. თუ სია ცარიელია, ავტომატურად მთავარი კატეგორიები
        გამოჩნდება (რაოდენობის მიხედვით).
      </p>
      {value.length > 0 && (
        <ol className="flex flex-col gap-1">
          {value.map((id, index) => (
            <li key={id} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-sm">
              <span className="w-5 text-xs text-muted-foreground">{index + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{paths.get(id) ?? `#${id} (წაშლილია)`}</span>
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="ზემოთ" className={iconButton}>
                ▲
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === value.length - 1}
                aria-label="ქვემოთ"
                className={iconButton}
              >
                ▼
              </button>
              <button
                type="button"
                onClick={() => onChange(value.filter((item) => item !== id))}
                aria-label="ამოღება"
                className={iconButton}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      )}
      <Select
        searchable
        options={options}
        value=""
        onChange={(picked) => picked && onChange([...value, Number(picked)])}
        placeholder="+ კატეგორიის დამატება"
        ariaLabel="კატეგორიის დამატება"
      />
    </div>
  );
}

// NEEDS section: which collections the homepage shows as cards, in order.
// A card shows only while its collection is live (active, within its dates).
function CollectionPicker({
  collections,
  value,
  onChange,
}: {
  collections: Collection[];
  value: number[];
  onChange: (value: number[]) => void;
}) {
  const nameById = new Map(collections.map((collection) => [collection.id, collection.name.ka]));
  const liveById = new Map(collections.map((collection) => [collection.id, collection.isLive]));
  const options = collections
    .filter((collection) => !value.includes(collection.id))
    .map((collection) => ({
      value: String(collection.id),
      label: collection.isLive ? collection.name.ka : `${collection.name.ka} (არ ჩანს)`,
    }));
  const move = (index: number, direction: -1 | 1) => {
    const next = [...value];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onChange(next);
  };
  const iconButton =
    "flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30";

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">გამოსაჩენი კოლექციები</p>
      <p className="text-xs text-muted-foreground">
        თითო კოლექცია მთავარ გვერდზე ბარათად გამოჩნდება (კოლექციის სურათი და სახელი) და გაიხსნება მის
        გვერდზე. კოლექციები იქმნება „კოლექციების“ გვერდზე. ბარათი ჩანს მხოლოდ მაშინ, როცა კოლექცია აქტიურია.
      </p>
      {value.length > 0 && (
        <ol className="flex flex-col gap-1">
          {value.map((id, index) => (
            <li key={id} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-sm">
              <span className="w-5 text-xs text-muted-foreground">{index + 1}.</span>
              <span className="min-w-0 flex-1 truncate">
                {nameById.get(id) ?? `#${id} (წაშლილია)`}
                {nameById.has(id) && !liveById.get(id) && <span className="text-xs text-muted-foreground"> — არ ჩანს</span>}
              </span>
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="ზემოთ" className={iconButton}>
                ▲
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === value.length - 1}
                aria-label="ქვემოთ"
                className={iconButton}
              >
                ▼
              </button>
              <button
                type="button"
                onClick={() => onChange(value.filter((item) => item !== id))}
                aria-label="ამოღება"
                className={iconButton}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      )}
      <Select
        searchable
        options={options}
        value=""
        onChange={(picked) => picked && onChange([...value, Number(picked)])}
        placeholder="+ კოლექციის დამატება"
        ariaLabel="კოლექციის დამატება"
      />
    </div>
  );
}

function SectionRow({
  section,
  isFirst,
  isLast,
  onMove,
  onToggleActive,
  onSaved,
  categories,
  collections,
}: {
  categories: Category[];
  collections: Collection[];
  section: HomepageSection;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: "up" | "down") => void;
  onToggleActive: (isActive: boolean) => void;
  onSaved: (section: HomepageSection) => void;
}) {
  const isMixed = MIXED_TYPES.includes(section.type);

  const [titleKa, setTitleKa] = useState(section.title.ka);
  const [titleEn, setTitleEn] = useState(section.title.en);
  const [titleRu, setTitleRu] = useState(section.title.ru);
  const [itemCount, setItemCount] = useState(String(section.itemCount));
  const [productItemCount, setProductItemCount] = useState(
    String(section.productItemCount ?? 5),
  );
  const [vehicleItemCount, setVehicleItemCount] = useState(
    String(section.vehicleItemCount ?? 5),
  );
  const isCategories = section.type === "CATEGORIES";
  const [categoryIds, setCategoryIds] = useState<number[]>(section.categoryIds);
  const isNeeds = section.type === "NEEDS";
  const [collectionIds, setCollectionIds] = useState<number[]>(section.collectionIds);
  const [saving, setSaving] = useState(false);

  const dirty =
    (isCategories && categoryIds.join(",") !== section.categoryIds.join(",")) ||
    (isNeeds && collectionIds.join(",") !== section.collectionIds.join(",")) ||
    titleKa !== section.title.ka ||
    titleEn !== section.title.en ||
    titleRu !== section.title.ru ||
    (isMixed
      ? productItemCount !== String(section.productItemCount ?? 5) ||
        vehicleItemCount !== String(section.vehicleItemCount ?? 5)
      : itemCount !== String(section.itemCount));

  function parseCount(value: string): number | null {
    const count = Number(value);
    return Number.isInteger(count) && count >= 1 && count <= 50 ? count : null;
  }

  async function handleSave() {
    if (!titleKa.trim() || !titleEn.trim() || !titleRu.trim()) {
      toast.error("სათაური სამივე ენაზეა საჭირო");
      return;
    }

    const title = { ka: titleKa.trim(), en: titleEn.trim(), ru: titleRu.trim() };

    setSaving(true);
    try {
      let updated: HomepageSection;
      if (isMixed) {
        const productCount = parseCount(productItemCount);
        const vehicleCount = parseCount(vehicleItemCount);
        if (productCount == null || vehicleCount == null) {
          toast.error("ერთეულების რაოდენობა 1-დან 50-მდე უნდა იყოს");
          return;
        }
        updated = await updateHomepageSection(section.id, {
          title,
          productItemCount: productCount,
          vehicleItemCount: vehicleCount,
        });
      } else {
        const count = parseCount(itemCount);
        if (count == null) {
          toast.error("ერთეულების რაოდენობა 1-დან 50-მდე უნდა იყოს");
          return;
        }
        updated = await updateHomepageSection(section.id, {
          title,
          itemCount: count,
          ...(isCategories ? { categoryIds } : {}),
          ...(isNeeds ? { collectionIds } : {}),
        });
      }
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
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => onMove("up")}
              disabled={isFirst}
              aria-label="ზემოთ აწევა"
              className="rounded p-0.5 text-muted-foreground transition-colors hover:text-primary-text disabled:opacity-30"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4"
              >
                <path d="m18 15-6-6-6 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => onMove("down")}
              disabled={isLast}
              aria-label="ქვემოთ ჩამოწევა"
              className="rounded p-0.5 text-muted-foreground transition-colors hover:text-primary-text disabled:opacity-30"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {TYPE_LABELS[section.type]}
          </span>
        </div>
        <Toggle
          checked={section.isActive}
          onChange={onToggleActive}
          label={`${section.title.ka} — აქტიურობა`}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={titleKa}
          onChange={(event) => setTitleKa(event.target.value)}
          placeholder="სათაური (ქართულად)"
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <input
          type="text"
          value={titleEn}
          onChange={(event) => setTitleEn(event.target.value)}
          placeholder="სათაური (ინგლისურად)"
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <input
          type="text"
          value={titleRu}
          onChange={(event) => setTitleRu(event.target.value)}
          placeholder="სათაური (რუსულად)"
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </div>

      {isCategories && <CategoryPicker categories={categories} value={categoryIds} onChange={setCategoryIds} />}
      {isNeeds && <CollectionPicker collections={collections} value={collectionIds} onChange={setCollectionIds} />}
      {section.type === "RECOMMENDED_FOR_YOU" && <RecommendedRulesNote />}

      <div className="flex items-end gap-3">
        {isMixed ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">პროდუქტების რაოდენობა</label>
              <input
                type="number"
                min={1}
                max={50}
                value={productItemCount}
                onChange={(event) => setProductItemCount(event.target.value)}
                className="w-28 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">ტრანსპორტის რაოდენობა</label>
              <input
                type="number"
                min={1}
                max={50}
                value={vehicleItemCount}
                onChange={(event) => setVehicleItemCount(event.target.value)}
                className="w-28 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">
              {isCategories ? "რაოდენობა (როცა სია ცარიელია)" : "ერთეულების რაოდენობა"}
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={itemCount}
              onChange={(event) => setItemCount(event.target.value)}
              className="w-28 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </div>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? "ინახება..." : "შენახვა"}
        </button>
      </div>
    </div>
  );
}

export function HomepageSectionsManager({
  initialSections,
  categories,
  collections,
}: {
  initialSections: HomepageSection[];
  categories: Category[];
  collections: Collection[];
}) {
  const [sections, setSections] = useState(
    [...initialSections].sort((a, b) => a.sortOrder - b.sortOrder),
  );

  function updateOne(updated: HomepageSection) {
    setSections((current) =>
      current
        .map((section) => (section.id === updated.id ? updated : section))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    );
  }

  const handleToggleActive = useOptimisticToggle(sections, setSections, updateHomepageSection, updateOne);

  async function handleMove(section: HomepageSection, direction: "up" | "down") {
    const index = sections.findIndex((s) => s.id === section.id);
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;
    const target = sections[targetIndex];

    const previous = sections;
    const reordered = [...sections];
    reordered[index] = { ...target, sortOrder: section.sortOrder };
    reordered[targetIndex] = { ...section, sortOrder: target.sortOrder };
    setSections(reordered.sort((a, b) => a.sortOrder - b.sortOrder));

    try {
      // One request, swapped atomically in one DB transaction on the
      // backend (see moveHomepageSection) — not two independent PATCHes,
      // which had no shared transaction and could leave both rows with the
      // same sortOrder if the second request failed after the first
      // succeeded.
      const updated = await moveHomepageSection(section.id, direction);
      setSections([...updated].sort((a, b) => a.sortOrder - b.sortOrder));
    } catch (error) {
      setSections(previous);
      const message =
        error instanceof ApiRequestError ? error.message : "დალაგების შენახვა ვერ მოხერხდა";
      toast.error(message);
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold tracking-tight">გვერდის სექციები</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        განსაზღვრეთ მთავარ გვერდზე გამოსაჩენი სექციების (პროდუქტის, ტრანსპორტის და შერეული
        სლაიდერები, კატეგორიები) თანმიმდევრობა, სათაური და რამდენი ერთეული ჩაერთოს თითოეულში.
        „ფასდაკლებული” ტიპები ავტომატურად აქტიური ფასდაკლების მქონე ერთეულებს იღებს, „პოპულარული” —
        ყველაზე ხშირად შეკვეთილს, „კატეგორიები” — თქვენ მიერ არჩეულ ნებისმიერი დონის კატეგორიებს
        (ან, თუ არცერთი არ არის არჩეული, მთავარ კატეგორიებს). „შერეული” სლაიდერები ერთ სლაიდერში აერთიანებს პროდუქტებსაც და ტრანსპორტსაც —
        თითოეულის რაოდენობა ცალ-ცალკე რეგულირდება. „პოპულარული მომხმარებლის ტრანსპორტისთვის”,
        „რეკომენდებული” და „ბოლოს ნანახი” სექციები პერსონალიზებულია — თითოეულ ვიზიტორს განსხვავებული
        შედეგი უჩნდება (ან საერთოდ არაფერი, თუ ვიზიტორს ტრანსპორტი არჩეული არ აქვს, საკმარისი
        ისტორია არ არსებობს, ან ჯერ არაფერი უნახავს), ამიტომ ცარიელი გამოჩენა ამ სამი ტიპისთვის
        ხარვეზი არაა.
      </p>

      <div className="mt-6 flex flex-col gap-4">
        {sections.map((section, index) => (
          <SectionRow
            key={section.id}
            section={section}
            isFirst={index === 0}
            isLast={index === sections.length - 1}
            onMove={(direction) => handleMove(section, direction)}
            onToggleActive={(isActive) => handleToggleActive(section, isActive)}
            onSaved={updateOne}
            categories={categories}
            collections={collections}
          />
        ))}
      </div>
    </div>
  );
}
