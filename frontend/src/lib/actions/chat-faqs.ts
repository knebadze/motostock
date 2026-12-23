"use server";

import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getFaqListFromServer } from "@/lib/api/server";
import { sanitizeRichText } from "@/lib/sanitize-html";
import type { ChatFaq } from "@/components/shared/ChatWidget";

// The chat widget's FAQ list, fetched only when a visitor actually opens the
// widget. It used to be fetched by the (guest) layout and serialized into
// every page's payload for a panel most visitors never open. Backed by the
// same cross-request cached list as the /faq page (no extra backend load);
// answers are sanitized here, on the server, so DOMPurify never ships to
// the browser.
export async function loadChatFaqs(locale: string): Promise<ChatFaq[]> {
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const faqs = await getFaqListFromServer();
  return faqs.map((faq) => ({
    id: faq.id,
    question: faq.question[lang],
    answerHtml: sanitizeRichText(faq.answer[lang]),
  }));
}
