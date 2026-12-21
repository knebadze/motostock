import type { HomepageSection } from "@/lib/api/homepage-sections";

// How each homepage section picks what it shows — the admin-facing summary
// of the storefront/backend logic (keep in sync when that logic changes:
// HomepageSectionsContent.tsx, products/vehicle-listing services,
// recommendations.service.ts's computeRecommended, special-offers,
// collections).
type RuleGroup = { title: string; items: string[]; ordered?: boolean };
type SectionRules = { groups: RuleGroup[]; footer?: string };

const HIDDEN_WHEN_EMPTY = "თუ შესაფერისი არაფერია — სექცია საიტზე არ ჩანს.";
const CACHED = "სია რამდენიმე წუთით ქეშირდება — ცვლილება მაშინვე შეიძლება არ გამოჩნდეს (პარამეტრები › ქეში).";
const ACTIVE_ONLY = "ჩანს მხოლოდ აქტიური პროდუქტი (აქტიური ვარიანტით).";

const POPULAR_PRODUCTS: RuleGroup = {
  title: "პროდუქტები",
  items: [
    "ყველაზე მეტად გაყიდული — ყველა შეკვეთაში გაყიდული რაოდენობის ჯამით (ყველა ვარიანტი ერთად).",
    "გაუქმებული შეკვეთები არ ითვლება. დროის ლიმიტი არ აქვს — მთელი ისტორია.",
    "ყველაზე მეტად გაყიდული პირველია.",
  ],
};
const POPULAR_VEHICLES: RuleGroup = {
  title: "ტრანსპორტი",
  items: [
    "ყველაზე მეტად გაყიდული განცხადებები — შეკვეთებში გაყიდული რაოდენობით.",
    "გაუქმებული შეკვეთები არ ითვლება; ჩანს მხოლოდ აქტიური განცხადება.",
  ],
};
const DISCOUNTED_PRODUCTS: RuleGroup = {
  title: "პროდუქტები",
  items: [
    "პროდუქტი, რომლის რომელიმე აქტიურ ვარიანტს ახლა მოქმედი ფასდაკლება აქვს (დაწყების და დასრულების თარიღს შორის).",
    "დაგეგმილი (ჯერ დაუწყებელი) და ვადაგასული ფასდაკლება არ ითვლება.",
    "უახლესი პროდუქტი პირველია.",
  ],
};
const DISCOUNTED_VEHICLES: RuleGroup = {
  title: "ტრანსპორტი",
  items: [
    "აქტიური განცხადება, რომელსაც ახლა მოქმედი ფასდაკლება აქვს.",
    "უახლესი განცხადება პირველია.",
  ],
};
const FEATURED_PRODUCTS: RuleGroup = {
  title: "პროდუქტები",
  items: [
    "ხელით მონიშნული: პროდუქტის რედაქტირებაში „ახალი პროდუქცია სლაიდერში“.",
    "უახლესი პროდუქტი პირველია.",
  ],
};
const FEATURED_VEHICLES: RuleGroup = {
  title: "ტრანსპორტი",
  items: [
    "ხელით მონიშნული: განცხადების რედაქტირებაში „ახალი პროდუქცია სლაიდერში“.",
    "უახლესი განცხადება პირველია.",
  ],
};
const MIXED_NOTE: RuleGroup = {
  title: "შერეული სლაიდერი",
  items: [
    "ჯერ პროდუქტები, შემდეგ ტრანსპორტი — თითოეულის რაოდენობა ცალკე ყენდება ქვემოთ.",
    HIDDEN_WHEN_EMPTY,
  ],
};

const SECTION_RULES: Record<HomepageSection["type"], SectionRules> = {
  DISCOUNTED_PRODUCTS: {
    groups: [{ ...DISCOUNTED_PRODUCTS, items: [...DISCOUNTED_PRODUCTS.items, ACTIVE_ONLY, HIDDEN_WHEN_EMPTY] }],
    footer: CACHED,
  },
  POPULAR_PRODUCTS: {
    groups: [
      {
        ...POPULAR_PRODUCTS,
        items: [...POPULAR_PRODUCTS.items, "ერთხელაც არ გაყიდულა არაფერი — სექცია არ ჩანს."],
      },
    ],
    footer: CACHED,
  },
  DISCOUNTED_VEHICLES: {
    groups: [{ ...DISCOUNTED_VEHICLES, items: [...DISCOUNTED_VEHICLES.items, HIDDEN_WHEN_EMPTY] }],
    footer: CACHED,
  },
  POPULAR_VEHICLES: {
    groups: [{ ...POPULAR_VEHICLES, items: [...POPULAR_VEHICLES.items, HIDDEN_WHEN_EMPTY] }],
    footer: CACHED,
  },
  DISCOUNTED_MIXED: { groups: [DISCOUNTED_PRODUCTS, DISCOUNTED_VEHICLES, MIXED_NOTE], footer: CACHED },
  POPULAR_MIXED: { groups: [POPULAR_PRODUCTS, POPULAR_VEHICLES, MIXED_NOTE], footer: CACHED },
  FEATURED_MIXED: { groups: [FEATURED_PRODUCTS, FEATURED_VEHICLES, MIXED_NOTE], footer: CACHED },
  CATEGORIES: {
    groups: [
      {
        title: "რა ჩანს",
        items: [
          "თუ ქვემოთ კატეგორიები არჩეულია — ზუსტად ისინი (ნებისმიერი დონის), თქვენ მიერ მითითებული რიგით.",
          "თუ არაფერია არჩეული — მთავარი (ზედა დონის) კატეგორიები, კატეგორიების გვერდის რიგით, „რაოდენობის“ ველის მიხედვით.",
          "ბარათზე კატეგორიის სურათი და მასში (ქვეკატეგორიების ჩათვლით) პროდუქციის რაოდენობა.",
          "წაშლილი კატეგორია სიიდან თავისით ქრება.",
        ],
      },
    ],
  },
  POPULAR_FOR_VEHICLE: {
    groups: [
      {
        title: "ვის რა უჩანს",
        items: [
          "ვიზიტორის გარაჟიდან (ანგარიში ან სტუმრის შემთხვევაში ბრაუზერი) — აქტიური ტექნიკისთვის.",
          "ამ ტექნიკაზე თავსებადი ყველაზე გაყიდვადი ნაწილები (გაუქმებული შეკვეთების გარეშე).",
          "თუ ჯერ არაფერი გაყიდულა — ამ ტექნიკაზე თავსებადი უახლესი პროდუქტები.",
          "რამდენიმე ტექნიკისას ვიზიტორს შეუძლია გადართოს, რომელზე ნახოს.",
          "ცარიელი გარაჟი — „დაამატე შენი ტექნიკა“ ბანერი.",
        ],
      },
    ],
    footer: CACHED,
  },
  RECOMMENDED_FOR_YOU: {
    groups: [
      {
        title: "რას ვეყრდნობით",
        items: [
          "მომხმარებლის შეძენებს (გაუქმებული შეკვეთები არ ითვლება), wishlist-სა და ნანახ პროდუქტებს.",
          "სიგნალის სიძლიერე: შეძენა > wishlist > ნახვა (წონები — პარამეტრები › ძიება და რეკომენდაციები).",
          "სტუმარს (შესვლის გარეშე) — მისი ნახვები, wishlist და ბრაუზერში შენახული გარაჟი.",
          "თუ არაფერი უნახავს, არ შეუნახავს და არ უყიდია — სექცია არ ჩანს (პოპულარულებს ცალკე სექცია აქვს).",
        ],
      },
      {
        title: "რა არასდროს ჩანს",
        items: [
          "უკვე ნაყიდი პროდუქტი.",
          "ნანახი პროდუქტი (ისინი „ბოლოს ნანახში“ ჩანს).",
          "ნაყიდის კატეგორიის პროდუქტები — კატეგორიის „განმეორებითი შეთავაზების“ მიხედვით: ჩაფხუტის ყიდვის შემდეგ სხვა ჩაფხუტი აღარ; ზეთი — მხოლოდ მითითებული დღეების გასვლის შემდეგ (კატეგორიები › რედაქტირება).",
          "პროდუქტი, რომელსაც აქტიური ვარიანტი არ აქვს.",
          "ნაწილი, რომელიც გარაჟის არცერთ ტექნიკას არ ერგება (ჩაფხუტი, ეკიპირება და სხვა ტექნიკაზე დამოუკიდებელი პროდუქტები ყოველთვის გადის).",
          "საპირისპირო სეზონის ეკიპირება: საზაფხულოს ყიდვის შემდეგ — არა ზამთრის (თუ „ერთად შეძენით“ არ არის მიბმული).",
        ],
      },
      {
        title: "რა ჩანს — ამ რიგითობით",
        ordered: true,
        items: [
          "wishlist-ის ჯერ არნაყიდი პროდუქტები — სექციის მაქსიმუმ ნახევარი (მეტი მხოლოდ მაშინ, როცა სხვა არაფერი ავსებს).",
          "ნაყიდის / შენახულის / ნანახის „ერთად ყიდულობენ“ წყვილები (პროდუქტის რედაქტირებიდან).",
          "„ერთად შეძენის“ თეგით დაკავშირებული პროდუქტები სხვა კატეგორიიდან (ჩაფხუტი → ვიზორი, პინლოქი, ინტერკომი).",
          "ხარჯვადი პროდუქტები, რომელთა განმეორების ვადაც გავიდა (ზეთი, ფილტრი, საპოხი…).",
          "იმავე სეზონის (ან ყველა სეზონის) ეკიპირება სხვა კატეგორიიდან: საზაფხულო ხელთათმანი → საზაფხულო ქურთუკი, შარვალი, ჩექმა.",
          "ალტერნატივები კატეგორიებში, რომლებსაც ათვალიერებს / შეინახა, მაგრამ ჯერ არაფერი უყიდია.",
        ],
      },
    ],
    footer:
      "თითოეულ საფეხურში: ჯერ უფრო ძლიერი სიგნალიდან მოსული, შემდეგ მისთვის ნაცნობი ბრენდის, შემდეგ უფრო ახალი პროდუქტი. შედეგი რამდენიმე წუთით ქეშირდება (პარამეტრები › ძიება და რეკომენდაციები).",
  },
  RECENTLY_VIEWED: {
    groups: [
      {
        title: "რა ჩანს",
        items: [
          "ვიზიტორის მიერ ნანახი პროდუქტები — ბოლოს ნანახი პირველია.",
          "ერთი პროდუქტი ერთხელ ჩანს, რამდენჯერაც არ უნდა ენახა.",
          "სტუმრის ნახვები ბრაუზერის cookie-ზეა მიბმული; ანგარიშში შესვლისას ანგარიშს გადაეცემა.",
          "ჯერ არაფერი უნახავს — სექცია არ ჩანს.",
        ],
      },
    ],
  },
  SEASONAL_PRODUCTS: {
    groups: [
      {
        title: "რა ჩანს",
        items: [
          "ავტომატურად თარიღით: აპრილი–სექტემბერი — საზაფხულო, ოქტომბერი–მარტი — ზამთრის.",
          "პროდუქტი, რომლის „სეზონი“ მახასიათებელი ამ სეზონს ემთხვევა (პროდუქტის მახასიათებლებში).",
          "„ყველა სეზონის“ პროდუქტი აქ არ ხვდება.",
          "უახლესი პროდუქტი პირველია.",
          ACTIVE_ONLY,
          HIDDEN_WHEN_EMPTY,
        ],
      },
    ],
  },
  SPECIAL_OFFERS: {
    groups: [
      {
        title: "რა ჩანს",
        items: [
          "„სპეციალური შეთავაზებების“ ჩანართის ბანერები, რომლებიც ჩართულია და თარიღებს შორისაა.",
          "ბანერი ჩანს მხოლოდ მაშინ, თუ მისი ბმული ცოცხალია: კოლექცია აქტიური და ვადაში, ფასდაკლების აქცია მიმდინარე, პრომოკოდი აქტიური და ვადაში.",
          "რიგი — შეთავაზებების ჩანართში მითითებული რიგითობით.",
          HIDDEN_WHEN_EMPTY,
        ],
      },
    ],
  },
  NEEDS: {
    groups: [
      {
        title: "რა ჩანს",
        items: [
          "ქვემოთ არჩეული კოლექციები ბარათებად, თქვენ მიერ მითითებული რიგით.",
          "ბარათი ჩანს მხოლოდ აქტიური და ვადაში მყოფი კოლექციისთვის; წაშლილი ან გამორთული თავისით ქრება.",
          "ბარათზე დაჭერით — კოლექციის გვერდი მისი პროდუქტებით და YouTube ვიდეოთი (თუ კოლექციას აქვს).",
          "არცერთი კოლექცია არ არის არჩეული ან ცოცხალი — სექცია არ ჩანს.",
        ],
      },
    ],
  },
};

export function HomepageSectionRules({ type }: { type: HomepageSection["type"] }) {
  const rules = SECTION_RULES[type];
  return (
    <details className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        რა პრინციპით ხვდება ამ სექციაში
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {rules.groups.map((group) => {
          const ListTag = group.ordered ? "ol" : "ul";
          return (
            <div key={group.title}>
              <p className="font-medium text-foreground">{group.title}</p>
              <ListTag className={`mt-1 space-y-0.5 pl-5 ${group.ordered ? "list-decimal" : "list-disc"}`}>
                {group.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ListTag>
            </div>
          );
        })}
        {rules.footer && <p>{rules.footer}</p>}
      </div>
    </details>
  );
}
