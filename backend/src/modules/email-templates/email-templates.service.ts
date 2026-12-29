import { ApiError } from "../../lib/ApiError.js";
import { isMailerConfigured, sendTemplatedEmail } from "../../lib/mailer.js";
import { escapeHtml } from "../../lib/email-shell.js";
import { logger } from "../../lib/logger.js";
import { isUniqueConstraintViolation } from "../../lib/prismaErrors.js";
import { emailTemplatesRepository } from "./email-templates.repository.js";
import type { UpdateEmailTemplateInput } from "./email-templates.schema.js";
import type { EmailTemplateKey } from "../../generated/prisma/index.js";

type EmailTemplateRow = {
  id: number;
  key: EmailTemplateKey;
  subjectKa: string;
  subjectEn: string;
  subjectRu: string;
  bodyKa: string;
  bodyEn: string;
  bodyRu: string;
  createdAt: Date;
  updatedAt: Date;
};

// Defaults used only the first time each row is bootstrapped — after that,
// whatever the admin has saved always wins. {{placeholder}} tokens get
// substituted at send time (see renderEmailTemplate below); the set
// available to every one of these keys today is customerName/orderCode/
// total.
const DEFAULTS: Record<
  EmailTemplateKey,
  { subjectKa: string; subjectEn: string; subjectRu: string; bodyKa: string; bodyEn: string; bodyRu: string }
> = {
  ORDER_PLACED: {
    subjectKa: "თქვენი შეკვეთა მიღებულია — {{orderCode}}",
    subjectEn: "Your order has been received — {{orderCode}}",
    subjectRu: "Ваш заказ принят — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} მიღებულია და მუშავდება. ჯამური თანხა: {{total}} ₾.</p><p>მადლობას გიხდით შეძენისთვის!</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} has been received and is being processed. Total: {{total}} GEL.</p><p>Thank you for your purchase!</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} принят и обрабатывается. Сумма: {{total}} GEL.</p><p>Спасибо за покупку!</p>",
  },
  ORDER_CONFIRMED: {
    subjectKa: "შეკვეთა დადასტურებულია — {{orderCode}}",
    subjectEn: "Order confirmed — {{orderCode}}",
    subjectRu: "Заказ подтверждён — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} დადასტურებულია.</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} has been confirmed.</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} подтверждён.</p>",
  },
  ORDER_SHIPPED: {
    subjectKa: "შეკვეთა გზაშია — {{orderCode}}",
    subjectEn: "Order out for delivery — {{orderCode}}",
    subjectRu: "Заказ у курьера — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} კურიერთანაა და მალე მიგეწოდებათ.</p><p>თრექინგ ნომერი: {{trackingNumber}}</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} is out for delivery.</p><p>Tracking number: {{trackingNumber}}</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} передан курьеру.</p><p>Трек-номер: {{trackingNumber}}</p>",
  },
  // PICKUP orders' counterpart of ORDER_SHIPPED — vars add shopAddress.
  ORDER_READY_FOR_PICKUP: {
    subjectKa: "შეკვეთა მზადაა გასატანად — {{orderCode}}",
    subjectEn: "Your order is ready for pickup — {{orderCode}}",
    subjectRu: "Заказ готов к выдаче — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} მზადაა — შეგიძლიათ გაიტანოთ მაღაზიიდან.</p><p>მისამართი: {{shopAddress}}</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} is ready — you can pick it up at the shop.</p><p>Address: {{shopAddress}}</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} готов — его можно забрать в магазине.</p><p>Адрес: {{shopAddress}}</p>",
  },
  ORDER_DELIVERED: {
    subjectKa: "შეკვეთა ჩაბარებულია — {{orderCode}}",
    subjectEn: "Order delivered — {{orderCode}}",
    subjectRu: "Заказ доставлен — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} ჩაბარებულია. მადლობას გიხდით!</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} has been delivered. Thank you!</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} доставлен. Спасибо!</p>",
  },
  ORDER_CANCELLED: {
    subjectKa: "შეკვეთა გაუქმებულია — {{orderCode}}",
    subjectEn: "Order cancelled — {{orderCode}}",
    subjectRu: "Заказ отменён — {{orderCode}}",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>თქვენი შეკვეთა #{{orderCode}} გაუქმებულია. კითხვების შემთხვევაში დაგვიკავშირდით.</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>Your order #{{orderCode}} has been cancelled. Contact us if you have any questions.</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Ваш заказ №{{orderCode}} отменён. Свяжитесь с нами, если у вас есть вопросы.</p>",
  },
  // Last-unit check failed: staff didn't find the item on the shelf, the
  // order is cancelled (orders-admin.service.ts's notifyOutOfStock). Extra
  // var missingItems (comma-separated names). The customer is also signed
  // up for the BACK_IN_STOCK email for those items.
  ORDER_OUT_OF_STOCK: {
    subjectKa: "ბოდიშს გიხდით — შეკვეთა {{orderCode}} ვერ შესრულდება",
    subjectEn: "We're sorry — order {{orderCode}} can't be fulfilled",
    subjectRu: "Приносим извинения — заказ {{orderCode}} не может быть выполнен",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>შეკვეთის #{{orderCode}} გადამოწმებისას აღმოჩნდა, რომ მარაგში აღარ გვაქვს: <strong>{{missingItems}}</strong>. ამიტომ შეკვეთა გაუქმდა.</p><p>თუ შეკვეთა ბარათით გადაიხადეთ, თანხა არ ჩამოგეჭრებათ — დაბლოკილი ან გადახდილი თანხა სრულად დაგიბრუნდებათ.</p><p>როგორც კი ნივთი ისევ მარაგში იქნება, ელფოსტით შეგატყობინებთ. ბოდიშს გიხდით შეფერხებისთვის.</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>While checking order #{{orderCode}} we found that this is no longer in stock: <strong>{{missingItems}}</strong>, so the order has been cancelled.</p><p>If you paid by card, you won't be charged — any held or paid amount will be returned to you in full.</p><p>We'll email you as soon as it's back in stock. We apologise for the inconvenience.</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>При проверке заказа №{{orderCode}} выяснилось, что этого товара больше нет в наличии: <strong>{{missingItems}}</strong>, поэтому заказ отменён.</p><p>Если вы оплатили картой, деньги не будут списаны — заблокированная или оплаченная сумма будет полностью возвращена.</p><p>Мы сообщим вам по электронной почте, как только товар снова появится. Приносим извинения за неудобства.</p>",
  },
  // Admin address: a last-unit order was just placed — set the unit aside
  // before it sells in the shop (orders/stock-verification.service.ts's
  // alertLastUnitOrderPlaced) — vars orderCode, customerName, phone, total,
  // items, delivery, ordersUrl.
  LAST_UNIT_ORDER_ADMIN: {
    subjectKa: "🛒 ბოლო ცალი გაიყიდა საიტზე — გადადეთ თაროდან ({{orderCode}})",
    subjectEn: "🛒 Last unit sold online — set it aside ({{orderCode}})",
    subjectRu: "🛒 Последняя единица продана на сайте — отложите её ({{orderCode}})",
    bodyKa: "<p>საიტზე გაიყიდა მარაგის ბოლო ცალი: <strong>{{items}}</strong></p><p>გადადეთ თაროდან, რომ მაღაზიაში არ გაიყიდოს.</p><p>შეკვეთა #{{orderCode}} — {{delivery}}, {{total}} ₾</p><p>მომხმარებელი: {{customerName}} ({{phone}})</p><p>შემდეგ დაადასტურეთ ადმინ პანელში: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
    bodyEn: "<p>The last unit in stock was just sold online: <strong>{{items}}</strong></p><p>Set it aside so it isn't sold in the shop.</p><p>Order #{{orderCode}} — {{delivery}}, {{total}} GEL</p><p>Customer: {{customerName}} ({{phone}})</p><p>Then confirm it in the admin panel: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
    bodyRu: "<p>На сайте продана последняя единица товара: <strong>{{items}}</strong></p><p>Отложите её, чтобы её не продали в магазине.</p><p>Заказ №{{orderCode}} — {{delivery}}, {{total}} GEL</p><p>Клиент: {{customerName}} ({{phone}})</p><p>Затем подтвердите заказ в админ-панели: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
  },
  // Admin address: a last-unit order is past its verification deadline
  // (orders/stock-verification.service.ts) — vars orderCode, customerName,
  // phone, total, items, hours, ordersUrl.
  STOCK_VERIFICATION_OVERDUE_ADMIN: {
    subjectKa: "⚠️ გადაუმოწმებელი შეკვეთა — {{orderCode}}",
    subjectEn: "⚠️ Unverified order — {{orderCode}}",
    subjectRu: "⚠️ Непроверенный заказ — {{orderCode}}",
    bodyKa: "<p>შეკვეთა #{{orderCode}} უკვე {{hours}} საათია მარაგის გადამოწმებას ელოდება.</p><p>შესამოწმებელი ნივთი: <strong>{{items}}</strong></p><p>მომხმარებელი: {{customerName}} ({{phone}}), თანხა: {{total}} ₾</p><p>შეამოწმეთ თარო და ადმინ პანელში დაადასტურეთ ან მონიშნეთ „არ არის მარაგში“: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
    bodyEn: "<p>Order #{{orderCode}} has been waiting {{hours}} hours for a stock check.</p><p>Item to check: <strong>{{items}}</strong></p><p>Customer: {{customerName}} ({{phone}}), total: {{total}} GEL</p><p>Check the shelf and confirm it or mark it out of stock in the admin panel: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
    bodyRu: "<p>Заказ №{{orderCode}} уже {{hours}} ч. ждёт проверки наличия.</p><p>Товар для проверки: <strong>{{items}}</strong></p><p>Клиент: {{customerName}} ({{phone}}), сумма: {{total}} GEL</p><p>Проверьте полку и подтвердите заказ или отметьте «нет в наличии» в админ-панели: <a href=\"{{ordersUrl}}\">{{ordersUrl}}</a></p>",
  },
  // Sent to the admin-configurable address, not a customer — vars are the
  // same customerName/orderCode/total set, phrased for the admin reader.
  NEW_ORDER_ADMIN: {
    subjectKa: "ახალი შეკვეთა მიღებულია — {{orderCode}}",
    subjectEn: "New order received — {{orderCode}}",
    subjectRu: "Получен новый заказ — {{orderCode}}",
    bodyKa: "<p>მიღებულია ახალი შეკვეთა #{{orderCode}}.</p><p>მომხმარებელი: {{customerName}}</p><p>ჯამური თანხა: {{total}} ₾</p>",
    bodyEn: "<p>A new order has been received — #{{orderCode}}.</p><p>Customer: {{customerName}}</p><p>Total: {{total}} GEL</p>",
    bodyRu: "<p>Получен новый заказ №{{orderCode}}.</p><p>Клиент: {{customerName}}</p><p>Сумма: {{total}} GEL</p>",
  },
  // Customer asked to cancel/return an order (see order-requests.service.ts)
  // — admin address again; extra vars requestType ("გაუქმება"/"დაბრუნება")
  // and reason ("—" when the customer left none).
  ORDER_REQUEST_ADMIN: {
    subjectKa: "მომხმარებლის მოთხოვნა: {{requestType}} — {{orderCode}}",
    subjectEn: "Customer request: {{requestType}} — {{orderCode}}",
    subjectRu: "Запрос клиента: {{requestType}} — {{orderCode}}",
    bodyKa: "<p>მომხმარებელმა გამოგზავნა მოთხოვნა: <strong>{{requestType}}</strong></p><p>შეკვეთა: #{{orderCode}} ({{total}} ₾)</p><p>მომხმარებელი: {{customerName}}</p><p>მიზეზი: {{reason}}</p><p>დაუკავშირდით მომხმარებელს და მოთხოვნა ადმინ პანელში დაამუშავეთ.</p>",
    bodyEn: "<p>A customer sent a request: <strong>{{requestType}}</strong></p><p>Order: #{{orderCode}} ({{total}} GEL)</p><p>Customer: {{customerName}}</p><p>Reason: {{reason}}</p><p>Contact the customer and handle the request in the admin panel.</p>",
    bodyRu: "<p>Клиент отправил запрос: <strong>{{requestType}}</strong></p><p>Заказ: №{{orderCode}} ({{total}} GEL)</p><p>Клиент: {{customerName}}</p><p>Причина: {{reason}}</p><p>Свяжитесь с клиентом и обработайте запрос в админ-панели.</p>",
  },
  // "Call me back" from a listing page (callback-requests.service.ts) — vars
  // customerName, phone, itemTitle, preferredTime, note ("—" when empty).
  CALLBACK_REQUEST_ADMIN: {
    subjectKa: "დარეკვის თხოვნა: {{itemTitle}}",
    subjectEn: "Callback request: {{itemTitle}}",
    subjectRu: "Просьба перезвонить: {{itemTitle}}",
    bodyKa: "<p>მომხმარებელი ითხოვს დარეკვას.</p><p>სახელი: {{customerName}}</p><p>ტელეფონი: {{phone}}</p><p>რაზე: {{itemTitle}}</p><p>სასურველი დრო: {{preferredTime}}</p><p>შენიშვნა: {{note}}</p>",
    bodyEn: "<p>A customer asked to be called back.</p><p>Name: {{customerName}}</p><p>Phone: {{phone}}</p><p>About: {{itemTitle}}</p><p>Preferred time: {{preferredTime}}</p><p>Note: {{note}}</p>",
    bodyRu: "<p>Клиент просит перезвонить.</p><p>Имя: {{customerName}}</p><p>Телефон: {{phone}}</p><p>По поводу: {{itemTitle}}</p><p>Удобное время: {{preferredTime}}</p><p>Комментарий: {{note}}</p>",
  },
  // Sent once a year by the BIRTHDAY_EMAIL scheduled job (see
  // birthday-email.service.ts) — only vars available here are customerName.
  BIRTHDAY: {
    subjectKa: "გილოცავთ დაბადების დღეს, {{customerName}}!",
    subjectEn: "Happy Birthday, {{customerName}}!",
    subjectRu: "С днём рождения, {{customerName}}!",
    bodyKa: "<p>გამარჯობა, {{customerName}}!</p><p>Motostock-ის გუნდი გულითადად გილოცავთ დაბადების დღეს! გისურვებთ ჯანმრთელობას და უსაფრთხო გზებს.</p>",
    bodyEn: "<p>Hi {{customerName}},</p><p>The Motostock team wishes you a very happy birthday! Stay healthy and ride safe.</p>",
    bodyRu: "<p>Здравствуйте, {{customerName}}!</p><p>Команда Motostock от всей души поздравляет вас с днём рождения! Желаем здоровья и безопасных дорог.</p>",
  },
  // Stock alert (stock-notifications.service.ts) — vars productName,
  // productUrl. Sent in the subscriber's language (sendEmailTemplate locale).
  BACK_IN_STOCK: {
    subjectKa: "მარაგში დაბრუნდა: {{productName}}",
    subjectEn: "Back in stock: {{productName}}",
    subjectRu: "Снова в наличии: {{productName}}",
    bodyKa: "<p>გამარჯობა!</p><p>პროდუქტი, რომელსაც ელოდებოდით — <strong>{{productName}}</strong> — ისევ მარაგშია.</p><p><a href=\"{{productUrl}}\">ნახეთ პროდუქტი</a></p><p>მარაგი შეზღუდულია, ამიტომ არ დააყოვნოთ.</p>",
    bodyEn: "<p>Hello!</p><p>The product you were waiting for — <strong>{{productName}}</strong> — is back in stock.</p><p><a href=\"{{productUrl}}\">View the product</a></p><p>Stock is limited, so don't wait too long.</p>",
    bodyRu: "<p>Здравствуйте!</p><p>Товар, который вы ждали, — <strong>{{productName}}</strong> — снова в наличии.</p><p><a href=\"{{productUrl}}\">Посмотреть товар</a></p><p>Количество ограничено, не откладывайте.</p>",
  },
};

// Derived from DEFAULTS' own keys, not a separate hand-typed list — a key
// added to DEFAULTS but forgotten here would silently never get bootstrapped
// (same drift risk settings.service.ts's old hand-maintained
// ALL_SETTING_KEYS had, before that got fixed the same way).
const ALL_KEYS = Object.keys(DEFAULTS) as EmailTemplateKey[];

function toResponse(row: EmailTemplateRow) {
  return {
    id: row.id,
    key: row.key,
    subject: { ka: row.subjectKa, en: row.subjectEn, ru: row.subjectRu },
    body: { ka: row.bodyKa, en: row.bodyEn, ru: row.bodyRu },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Singleton-per-key bootstrap — creates the fixed rows (one per
// EmailTemplateKey) on first access instead of a seed script, same pattern
// as HomepageSection/CompanyInfo. Admin never creates/deletes these rows
// directly.
async function ensureBootstrapped(): Promise<void> {
  for (const key of ALL_KEYS) {
    const existing = await emailTemplatesRepository.findByKey(key);
    if (existing) continue;

    const defaults = DEFAULTS[key];
    try {
      await emailTemplatesRepository.create({ key, ...defaults });
    } catch (error) {
      // Two concurrent calls (e.g. two orders placed at nearly the same
      // moment right after a fresh deploy, before any EmailTemplate row
      // exists yet — sendEmailTemplate below calls this on every send, not
      // just admin-panel loads) can both pass the findByKey check above
      // before either commits. EmailTemplateKey is @unique, so the loser
      // used to hit a raw, uncaught P2002 here — worse than the same race
      // elsewhere, since sendEmailTemplate's outer try/catch would swallow
      // it and just log, silently never sending that customer's email with
      // no retry. A unique-violation here just means the row now exists
      // (created by the winner), so it's a safe no-op.
      if (!isUniqueConstraintViolation(error, "key")) {
        throw error;
      }
    }
  }
}

export async function listEmailTemplates() {
  await ensureBootstrapped();
  const rows = await emailTemplatesRepository.findMany();
  return rows.map(toResponse);
}

export async function updateEmailTemplate(id: number, input: UpdateEmailTemplateInput) {
  const existing = await emailTemplatesRepository.findById(id);
  if (!existing) {
    throw new ApiError(404, "შაბლონი ვერ მოიძებნა");
  }

  const row = await emailTemplatesRepository.update(id, {
    subjectKa: input.subject.ka,
    subjectEn: input.subject.en,
    subjectRu: input.subject.ru,
    bodyKa: input.body.ka,
    bodyEn: input.body.en,
    bodyRu: input.body.ru,
  });
  return toResponse(row);
}

// `escape` must be true for the HTML body — vars can include user-controlled
// text (customerName, taken straight from the order's firstName/lastName,
// which has no character restriction beyond a length range — see
// auth.schema.ts) substituted directly into an HTML template, so an
// unescaped value would let a customer inject markup into their own
// order-status emails. The subject is a plain-text mail header, never
// HTML-rendered, so it's left as-is (escaping it would show literal
// "&amp;" etc. to the recipient for no security benefit).
function renderText(text: string, vars: Record<string, string>, escape: boolean): string {
  return text.replace(/\{\{(\w+)\}\}/g, (match, name: string) => {
    const value = vars[name];
    if (value === undefined) return match;
    return escape ? escapeHtml(value) : value;
  });
}

// Sends one of the fixed EmailTemplate rows to `to`, with {{placeholder}}
// substitution — the single entry point orders.service.ts uses for both
// the order-placed confirmation and the per-status-change notifications.
// Silently no-ops (logs, doesn't throw) when the mailer isn't configured or
// the send fails, so a missing SMTP setup or a transient email error never
// blocks placing/updating an order.
//
// Always sent in Georgian — no per-user language preference exists
// anywhere in this codebase yet (see the User model), same as the
// pre-existing password-reset email, until that changes.
// `locale` picks the subject/body language (default Georgian — what every
// other caller has always sent). `throwOnError` is for callers that must
// know whether the mail went out (the stock-alert sweep only deletes a
// subscription after a successful send); everyone else stays best-effort.
export async function sendEmailTemplate(
  key: EmailTemplateKey,
  to: string,
  vars: Record<string, string>,
  options: { locale?: string; throwOnError?: boolean } = {},
): Promise<void> {
  if (!isMailerConfigured()) {
    if (options.throwOnError) throw new Error("Mailer is not configured");
    return;
  }

  try {
    await ensureBootstrapped();
    const row = await emailTemplatesRepository.findByKey(key);
    if (!row) return;

    const subject = options.locale === "en" ? row.subjectEn : options.locale === "ru" ? row.subjectRu : row.subjectKa;
    const body = options.locale === "en" ? row.bodyEn : options.locale === "ru" ? row.bodyRu : row.bodyKa;
    await sendTemplatedEmail(to, renderText(subject, vars, false), renderText(body, vars, true));
  } catch (err) {
    logger.error({ err, key }, "Failed to send templated email");
    if (options.throwOnError) throw err;
  }
}
