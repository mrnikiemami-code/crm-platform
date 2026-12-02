import {
  canIssueCustomerLinkForStatus,
  statusesAllowedForCustomerLink,
} from 'src/domain/quotation/customer-link-statuses';
import {
  canEditQuotationLines,
  isQuotationStatusTerminal,
  type QuotationStatus,
} from 'src/domain/quotation/status';
import {
  findTransition,
  QUOTATION_TRANSITIONS,
} from 'src/domain/quotation/transitions';

// One source for the statuses that may expose a customer link. The lifecycle
// panel and the documents register both read this instead of repeating the set.
export const CUSTOMER_LINK_STATUSES: ReadonlySet<string> = new Set(
  statusesAllowedForCustomerLink,
);

// Source copy for Lingui. Renderers wrap it with msg()/useTranslate().
export const QUOTATION_STATUS_MESSAGES: Record<QuotationStatus, string> = {
  DRAFT: 'پیش‌نویس',
  PENDING_INTERNAL_APPROVAL: 'در انتظار تأیید',
  READY_TO_SEND: 'آماده ارسال',
  SENT: 'ارسال ثبت‌شده',
  CUSTOMER_ACCEPTED: 'مورد قبول مشتری',
  CUSTOMER_REJECTED: 'رد شده توسط مشتری',
  EXPIRED: 'منقضی',
  CANCELLED: 'لغو شده',
  CONVERTED: 'تبدیل‌شده',
};

export const quotationStatusMessage = (status: QuotationStatus): string =>
  QUOTATION_STATUS_MESSAGES[status];

export const transitionTargetsFrom = (
  status: QuotationStatus,
): QuotationStatus[] =>
  QUOTATION_TRANSITIONS.filter(
    (transition) => transition.from === status,
  ).map((transition) => transition.to);

export const canTransition = (
  from: QuotationStatus,
  to: QuotationStatus,
): boolean => findTransition(from, to) !== undefined;

export const canEditDocument = (status: QuotationStatus): boolean =>
  canEditQuotationLines(status);

export const canIssueCustomerLink = (status: string): boolean =>
  canIssueCustomerLinkForStatus(status);

export const isTerminalDocumentStatus = (status: QuotationStatus): boolean =>
  isQuotationStatusTerminal(status);
