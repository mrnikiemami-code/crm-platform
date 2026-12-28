import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import {
  closeSidePanel,
  enqueueSnackbar,
  useFrontComponentExecutionContext,
} from 'twenty-sdk/front-component';

import {
  formatAmountForDisplay,
  formatTomanForDisplay,
  parseAmountInput,
  type AmountProblem,
} from 'src/components/money-amount';
import { ActiveEventCombobox } from 'src/components/active-event-combobox';
import {
  PREPARE_ROUTE,
  SAVE_ROUTE,
  callAppRoute,
} from 'src/components/registration-api';
import { type ActiveEvent } from 'src/data/active-events';

// One form, two entry points. The host opens this component from the record
// page of a lead AND from the record page of a sales interaction; the component
// itself asks the server which lead the selected record resolves to, so the same
// code path serves both and neither object name is hardcoded here.
//
// Layout targets the side panel (400–450px) and stays usable narrower: every
// block is full width with `minWidth: 0`, so long Persian names wrap instead of
// forcing a horizontal scrollbar. Nothing here decides what a registration
// means — the plan and service layers do — and the preview-only source switch
// lives in the harness, not in this file.

type PrepareState =
  | { kind: 'LOADING' }
  | {
      kind: 'READY';
      sourceRecordId: string;
      sourceObjectNameSingular: string;
      leadId: string;
      leadName: string | null;
      personId: string;
      personName: string | null;
      activeEvents: ActiveEvent[];
      performedByName: string | null;
    }
  | { kind: 'UNAVAILABLE'; message: string };

// API values are fixed; only the labels are Persian.
const STATUS_OPTIONS = [
  {
    value: 'PYSHTHBTNM',
    label: 'پیش‌ثبت‌نام',
    hint: 'ثبت‌نام در مرحله اولیه',
  },
  {
    value: 'THBTNM_QTAAY',
    label: 'ثبت‌نام قطعی',
    hint: 'ثبت‌نام نهایی‌شده',
  },
] as const;

const PROBLEM_MESSAGES: Record<string, string> = {
  SOURCE_NOT_FOUND: 'این رکورد پیدا نشد یا از نوع پشتیبانی‌شده نیست.',
  NO_LEAD_FOR_INTERACTION: 'این پیگیری به هیچ سرنخی وصل نیست.',
  NO_PERSON_ON_LEAD: 'سرنخ مرتبط، شخص ندارد. اول شخص را به سرنخ وصل کنید.',
  EVENT_REQUIRED: 'همایش را انتخاب کنید.',
  EVENT_NOT_ACTIVE: 'این همایش دیگر فعال یا قابل دسترسی نیست. همایش دیگری انتخاب کنید.',
  ACTIVE_EVENT_CONFIGURATION_UNAVAILABLE: 'وضعیت فعال همایش‌ها قابل تشخیص نیست. تنظیمات همایش را بررسی کنید.',
  STATUS_NOT_OFFERED: 'وضعیت انتخاب‌شده مجاز نیست.',
  AMOUNT_NOT_A_NUMBER: 'مبلغ وارد‌شده عدد معتبر نیست.',
  AMOUNT_NEGATIVE: 'مبلغ نمی‌تواند منفی باشد.',
  AMOUNT_NOT_INTEGER:
    'مبلغ باید عدد صحیح تومان باشد؛ ممیز مجاز نیست (مثلاً ۱۲۵۰۰۰).',
  PAID_EXCEEDS_AGREED:
    'مبلغ پرداختی نمی‌تواند از مبلغ توافق‌شده بیشتر باشد. اول مبلغ توافق‌شده را اصلاح کنید.',
  OPERATOR_CONTEXT_MISSING:
    'هویت کاربر تأیید نشد، بنابراین ثبت‌نام انجام نشد. دوباره وارد شوید.',
  OPERATOR_MISMATCH:
    'هویت کاربر با این درخواست هم‌خوان نیست، بنابراین ثبت‌نام انجام نشد.',
};

// Why the entry is refused, said next to the field. Nothing is corrected for
// the user: an unreadable amount is reported, never rewritten into a different
// number.
const AMOUNT_PROBLEM_MESSAGES: Record<AmountProblem, string> = {
  NOT_DIGITS: 'فقط رقم مجاز است؛ حروف، فاصله یا علامت را حذف کنید.',
  DECIMAL_NOT_ALLOWED:
    'ممیز مجاز نیست. مبلغ را به تومان کامل وارد کنید (مثلاً ۱۲۵۰۰۰).',
  TOO_LARGE: 'این مبلغ بیش از حد بزرگ است.',
};

const readString = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const readActiveEvents = (value: unknown): ActiveEvent[] => {
  if (!Array.isArray(value)) {
    throw new Error('Unreadable active events');
  }

  const options = new Map<string, ActiveEvent>();
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') {
      throw new Error('Unreadable active event');
    }
    const event = entry as Record<string, unknown>;
    const id = readString(event.id);
    const name = readString(event.name);
    if (!id || !name) {
      throw new Error('Unreadable active event');
    }
    options.set(id, { id, name });
  }

  return [...options.values()];
};

const SummaryRow = ({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) => (
  <div style={styles.summaryRow}>
    <span style={styles.summaryLabel}>{label}</span>
    <span style={emphasis ? styles.summaryValueStrong : styles.summaryValue}>
      {value}
    </span>
  </div>
);

const AmountField = ({
  id,
  label,
  hint,
  value,
  disabled,
  problem,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  disabled: boolean;
  problem: AmountProblem | null;
  onChange: (next: string) => void;
}) => (
  <div style={styles.field}>
    <label style={styles.label} htmlFor={id}>
      {label}
    </label>
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      // Digits are neutral; keeping the field LTR while aligning to the start
      // is what stops the grouped value from reordering around the separator.
      dir="ltr"
      style={
        problem !== null
          ? { ...styles.amountInput, ...styles.inputInvalid }
          : disabled
            ? { ...styles.amountInput, ...styles.inputDisabled }
            : styles.amountInput
      }
      value={value}
      disabled={disabled}
      aria-invalid={problem !== null}
      onChange={(event) => onChange(event.target.value)}
    />
    {problem !== null && (
      <p role="alert" style={styles.problem}>
        {AMOUNT_PROBLEM_MESSAGES[problem]}
      </p>
    )}
    {problem === null && hint !== undefined && <p style={styles.hint}>{hint}</p>}
  </div>
);

// WHY THE SELECTORS ARE NULL-SAFE: the SDK hooks `useSelectedRecordIds` and
// `useObjectNameSingular` run their selector INSIDE `useState`'s lazy
// initializer and dereference the execution context directly. When the side
// panel mounts the component before the host has attached that context, the
// dereference throws from inside `useState`, and React's recovery surfaces it as
// `Cannot read properties of null (reading 'useState')` — a dispatcher error
// that says nothing about the real cause. Selecting through the exported hook
// with an explicit fallback keeps the first render valid and turns a missing
// context into the ordinary "select one record" message below.
const selectSelectedRecordIds = (
  context: { selectedRecordIds?: string[] } | null | undefined,
): string[] => context?.selectedRecordIds ?? [];

const selectObjectNameSingular = (
  context: { objectNameSingular?: string | null } | null | undefined,
): string | null => context?.objectNameSingular ?? null;

export const RegistrationForm = () => {
  const selectedRecordIds = useFrontComponentExecutionContext(
    selectSelectedRecordIds,
  );
  const objectNameSingular = useFrontComponentExecutionContext(
    selectObjectNameSingular,
  );

  const [prepare, setPrepare] = useState<PrepareState>({ kind: 'LOADING' });
  const [selectedEventId, setSelectedEventId] = useState('');
  const [duplicateEventIds, setDuplicateEventIds] = useState<string[]>([]);
  const selectedEvent = prepare.kind === 'READY'
    ? prepare.activeEvents.find((event) => event.id === selectedEventId)
    : undefined;
  const isDuplicateEvent = duplicateEventIds.includes(selectedEventId);
  const [registrationStatus, setRegistrationStatus] = useState<string>(
    STATUS_OPTIONS[0].value,
  );
  // The state holds what the user SEES (grouped); the payload is parsed from it.
  const [agreedAmountText, setAgreedAmountText] = useState<string>('');
  const [paidAmountText, setPaidAmountText] = useState<string>('0');
  const [agreedProblem, setAgreedProblem] = useState<AmountProblem | null>(null);
  const [paidProblem, setPaidProblem] = useState<AmountProblem | null>(null);
  // The exact numbers the user is asked to confirm. The request is built from
  // THIS snapshot, so what was confirmed is what gets written.
  const [review, setReview] = useState<{
    agreed: number | null;
    paid: number | null;
    status: string;
    sellerName: string | null;
    eventId: string;
    eventName: string;
  } | null>(null);
  // A registration whose payment failed is its own durable state: the id stays
  // on screen instead of living in a snackbar that disappears.
  const [partial, setPartial] = useState<{ registrationId: string } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  // A synchronous guard: two clicks cannot both reach the server, and no second
  // registration is attempted while the first is still open.
  const inFlight = useRef(false);

  const sourceRecordId =
    selectedRecordIds.length === 1 ? selectedRecordIds[0] : null;

  useEffect(() => {
    let cancelled = false;
    setPrepare({ kind: 'LOADING' });
    setSelectedEventId('');
    setDuplicateEventIds([]);
    setReview(null);
    setPartial(null);
    setRegistrationStatus(STATUS_OPTIONS[0].value);
    setAgreedAmountText('');
    setPaidAmountText('0');
    setAgreedProblem(null);
    setPaidProblem(null);

    const run = async () => {
      if (sourceRecordId === null || objectNameSingular === null) {
        setPrepare({
          kind: 'UNAVAILABLE',
          message: 'دقیقاً یک رکورد را انتخاب کنید.',
        });

        return;
      }

      try {
        const response = await callAppRoute(PREPARE_ROUTE, {
          sourceObjectNameSingular: objectNameSingular,
          sourceRecordId,
        });

        if (cancelled) {
          return;
        }

        if (response.data.success !== true) {
          const reason = readString(response.data.reason);

          setPrepare({
            kind: 'UNAVAILABLE',
            message:
              PROBLEM_MESSAGES[reason] ??
              'اطلاعات این رکورد خوانده نشد. دوباره تلاش کنید.',
          });

          return;
        }

        const activeEvents = readActiveEvents(response.data.activeEvents);

        setSelectedEventId(activeEvents.length === 1 ? activeEvents[0].id : '');
        setPrepare({
          kind: 'READY',
          sourceRecordId,
          sourceObjectNameSingular: objectNameSingular,
          leadId: readString(response.data.leadId),
          leadName: readString(response.data.leadName) || null,
          personId: readString(response.data.personId),
          personName: readString(response.data.personName) || null,
          activeEvents,
          performedByName: readString(response.data.performedByName) || null,
        });
      } catch {
        if (!cancelled) {
          setPrepare({
            kind: 'UNAVAILABLE',
            message: 'ارتباط با سرور برقرار نشد.',
          });
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [objectNameSingular, sourceRecordId]);

  // Step 1 of the save: read both fields, refuse anything unreadable, and show
  // the exact numbers. Nothing is sent yet.
  const handleReview = useCallback(() => {
    if (
      prepare.kind !== 'READY' ||
      prepare.sourceRecordId !== sourceRecordId ||
      prepare.sourceObjectNameSingular !== objectNameSingular ||
      selectedEvent === undefined ||
      isDuplicateEvent
    ) {
      return;
    }

    const agreed = parseAmountInput(agreedAmountText);
    const paid = parseAmountInput(paidAmountText);

    const nextAgreedProblem =
      agreed.kind === 'INVALID' ? agreed.reason : null;
    const nextPaidProblem = paid.kind === 'INVALID' ? paid.reason : null;

    setAgreedProblem(nextAgreedProblem);
    setPaidProblem(nextPaidProblem);

    if (nextAgreedProblem !== null || nextPaidProblem !== null) {
      enqueueSnackbar({
        message: 'مبلغ وارد‌شده خوانده نشد. مقدار را اصلاح کنید.',
        variant: 'error',
      });

      return;
    }

    setReview({
      agreed: agreed.kind === 'AMOUNT' ? agreed.value : null,
      paid: paid.kind === 'AMOUNT' ? paid.value : null,
      status: registrationStatus,
      sellerName: prepare.performedByName,
      eventId: selectedEvent.id,
      eventName: selectedEvent.name,
    });
  }, [agreedAmountText, paidAmountText, prepare, registrationStatus, selectedEvent, isDuplicateEvent, objectNameSingular, sourceRecordId]);

  // Step 2: the request is built from the CONFIRMED snapshot, so the written
  // numbers are the ones the user just read — not a re-parse of the text.
  const handleConfirm = useCallback(async () => {
    if (
      review === null ||
      prepare.kind !== 'READY' ||
      prepare.sourceRecordId !== sourceRecordId ||
      prepare.sourceObjectNameSingular !== objectNameSingular ||
      sourceRecordId === null
    ) {
      return;
    }

    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSubmitting(true);

    try {
      const response = await callAppRoute(SAVE_ROUTE, {
        sourceObjectNameSingular: objectNameSingular,
        sourceRecordId,
        selectedEventId: review.eventId,
        registrationStatus: review.status,
        agreedAmountToman: review.agreed,
        paidAmountToman: review.paid,
      });

      const outcome = response.data.outcome as
        | Record<string, unknown>
        | null
        | undefined;
      const kind = readString(outcome?.kind);

      if (kind === 'CREATED') {
        const paymentId = readString(outcome?.paymentId);

        enqueueSnackbar({
          message:
            paymentId.length > 0
              ? 'ثبت‌نام و پرداخت ثبت شد.'
              : 'ثبت‌نام بدون پرداخت ثبت شد.',
          variant: 'success',
        });
        closeSidePanel();

        return;
      }

      if (kind === 'ALREADY_REGISTERED') {
        enqueueSnackbar({
          message: 'این مشتری قبلاً در همین همایش ثبت‌نام شده است.',
          variant: 'info',
        });
        setDuplicateEventIds((previous) => [...previous, review.eventId]);
        setReview(null);

        return;
      }

      if (kind === 'REGISTERED_BUT_PAYMENT_FAILED') {
        // Truthful partial result: the registration IS saved. The id stays on
        // screen so the missing payment can be traced and added by hand, and
        // the form never invites a retry that would duplicate the registration.
        const registrationId = readString(outcome?.registrationId);

        enqueueSnackbar({
          message:
            'ثبت‌نام ذخیره شد، ولی پرداخت ثبت نشد. برای پیگیری، شناسه ثبت‌نام در فرم مانده است.',
          variant: 'warning',
        });
        setPartial({ registrationId });
        setReview(null);

        return;
      }

      if (kind === 'REJECTED') {
        if (outcome?.reason === 'EVENT_NOT_ACTIVE') {
          setPrepare((previous) => previous.kind === 'READY'
            ? { ...previous, activeEvents: previous.activeEvents.filter((event) => event.id !== review.eventId) }
            : previous);
          setSelectedEventId('');
        }
        enqueueSnackbar({
          message:
            PROBLEM_MESSAGES[readString(outcome?.reason)] ??
            'اطلاعات کامل نیست.',
          variant: 'error',
        });
        setReview(null);

        return;
      }

      enqueueSnackbar({
        message:
          readString(outcome?.message) || 'ذخیره نشد. دوباره تلاش کنید.',
        variant: 'error',
      });
      setReview(null);
    } catch {
      enqueueSnackbar({
        message: 'ارتباط با سرور قطع شد. وضعیت ذخیره نامشخص است.',
        variant: 'error',
      });
      setReview(null);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }, [
    objectNameSingular,
    prepare,
    review,
    sourceRecordId,
  ]);

  // Editing any value invalidates the confirmation, so a confirmed amount can
  // never drift away from what is on screen.
  const changeAmount = useCallback(
    (
      next: string,
      setText: (value: string) => void,
      setProblem: (value: AmountProblem | null) => void,
    ) => {
      const parsed = parseAmountInput(next);

      // The field keeps EXACTLY what the user typed — nothing is dropped — and
      // an unreadable entry is reported. Dropping the character instead would
      // change the number, which is what the incident was.
      setProblem(parsed.kind === 'INVALID' ? parsed.reason : null);
      setText(
        parsed.kind === 'INVALID' ? next : formatAmountForDisplay(next),
      );
      setReview(null);
    },
    [],
  );

  if (prepare.kind === 'LOADING') {
    return (
      <div dir="rtl" lang="fa" style={styles.shell}>
        <div style={styles.stateCard}>
          <span style={styles.stateTitle}>در حال خواندن اطلاعات…</span>
          <span style={styles.stateBody}>
            اطلاعات مشتری و فهرست همایش‌های فعال خوانده می‌شود.
          </span>
        </div>
      </div>
    );
  }

  if (prepare.kind === 'UNAVAILABLE') {
    return (
      <div dir="rtl" lang="fa" style={styles.shell}>
        <div style={{ ...styles.stateCard, ...styles.stateCardError }}>
          <span style={styles.stateTitle}>امکان ثبت‌نام نیست</span>
          <span style={styles.stateBody}>{prepare.message}</span>
        </div>
      </div>
    );
  }

  // A saved registration whose payment failed stays visible until the operator
  // closes the panel: the id is what makes it traceable afterwards.
  if (partial !== null) {
    return (
      <div dir="rtl" lang="fa" style={styles.shell}>
        <div style={{ ...styles.stateCard, ...styles.stateCardWarning }}>
          <span style={styles.stateTitle}>ثبت‌نام ذخیره شد، پرداخت نه</span>
          <span style={styles.stateBody}>
            ثبت‌نام در سیستم ثبت شده است؛ رکورد پرداخت ساخته نشد. برای پیگیری،
            شناسهٔ ثبت‌نام را نگه دارید و پرداخت را از فهرست «پرداخت‌های
            ثبت‌نام» ثبت کنید.
          </span>
          <SummaryRow label="شناسهٔ ثبت‌نام" value={partial.registrationId} />
          <span style={styles.stateBody}>
            ثبت دوبارهٔ این فرم، ثبت‌نام تکراری می‌سازد؛ انجام نشود.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" lang="fa" style={styles.shell}>
      <header style={styles.header}>
        <h2 style={styles.heading}>ثبت‌نام همایش</h2>
        <p style={styles.subheading}>
          اطلاعات مشتری به‌صورت خودکار از رکورد انتخاب‌شده پر شده است.
        </p>
      </header>

      <section style={styles.summaryCard} aria-label="خلاصه مشتری">
        <SummaryRow
          label="مشتری"
          value={prepare.personName ?? prepare.personId}
          emphasis
        />
        {prepare.performedByName !== null && (
          <SummaryRow label="کارشناس تماس" value={prepare.performedByName} />
        )}
      </section>

      <div style={styles.field}>
        <span style={styles.label}>همایش</span>
        <ActiveEventCombobox
          events={prepare.activeEvents}
          value={selectedEventId}
          disabled={submitting || prepare.activeEvents.length === 0}
          onChange={(eventId) => {
            setSelectedEventId(eventId);
            setReview(null);
          }}
        />
        {prepare.activeEvents.length === 0 && (
          <p role="status" style={styles.hint}>همایش فعال و قابل دسترسی وجود ندارد.</p>
        )}
        {isDuplicateEvent && (
          <p role="alert" style={styles.problem}>
            این مشتری در همایش انتخاب‌شده قبلاً ثبت‌نام شده است. همایش دیگری را انتخاب کنید.
          </p>
        )}
      </div>

      <div style={styles.field}>
        <span style={styles.label} id="registration-status-label">
          وضعیت ثبت‌نام
        </span>
        <div
          role="radiogroup"
          aria-labelledby="registration-status-label"
          style={styles.segmented}
        >
          {STATUS_OPTIONS.map((option) => {
            const isActive = registrationStatus === option.value;

            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isActive}
                disabled={submitting}
                onClick={() => {
                  setRegistrationStatus(option.value);
                  setReview(null);
                }}
                style={isActive ? styles.segmentActive : styles.segment}
              >
                <span style={isActive ? styles.segmentLabelActive : styles.segmentLabel}>
                  {option.label}
                </span>
                <span style={isActive ? styles.segmentHintActive : styles.segmentHint}>
                  {option.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <AmountField
        id="registration-agreed"
        label="مبلغ توافق‌شده (تومان)"
        value={agreedAmountText}
        disabled={submitting}
        problem={agreedProblem}
        onChange={(next) => changeAmount(next, setAgreedAmountText, setAgreedProblem)}
      />

      <AmountField
        id="registration-paid"
        label="مبلغ پرداخت‌شده (تومان)"
        hint="اگر پرداختی دریافت نشده، مبلغ را صفر بگذارید تا رکورد پرداخت ساخته نشود."
        value={paidAmountText}
        disabled={submitting}
        problem={paidProblem}
        onChange={(next) => changeAmount(next, setPaidAmountText, setPaidProblem)}
      />

      {review === null ? (
        /*
          `data-registration-save` is the handle the PREVIEW harness uses to
          disable this control. It is an attribute, not a behaviour: the real
          form keeps its normal enabled state and its normal submit path.
        */
        <button
          type="button"
          data-registration-save="true"
          onClick={handleReview}
          disabled={submitting || selectedEvent === undefined || isDuplicateEvent}
          style={submitting || selectedEvent === undefined || isDuplicateEvent ? styles.submitDisabled : styles.submit}
        >
          ذخیره ثبت‌نام
        </button>
      ) : (
        <section style={styles.reviewCard} aria-label="تأیید مبلغ">
          <span style={styles.reviewTitle}>تأیید مبلغ پیش از ذخیره</span>
          <SummaryRow label="همایش" value={review.eventName} emphasis />
          <SummaryRow
            label="مبلغ توافق‌شده"
            value={
              review.agreed === null
                ? 'ثبت نشده'
                : `${formatTomanForDisplay(review.agreed)} تومان`
            }
            emphasis
          />
          <SummaryRow
            label="مبلغ پرداخت‌شده"
            value={
              review.paid === null || review.paid === 0
                ? 'بدون پرداخت (رکورد پرداخت ساخته نمی‌شود)'
                : `${formatTomanForDisplay(review.paid)} تومان`
            }
            emphasis
          />
          <SummaryRow
            label="وضعیت ثبت‌نام"
            value={
              STATUS_OPTIONS.find((option) => option.value === review.status)
                ?.label ?? review.status
            }
          />
          {review.sellerName !== null && (
            <SummaryRow label="کارشناس فروش" value={review.sellerName} />
          )}
          <div style={styles.reviewActions}>
            <button
              type="button"
              data-registration-save="true"
              onClick={() => {
                void handleConfirm();
              }}
              disabled={submitting}
              style={submitting ? styles.submitDisabled : styles.submitCompact}
            >
              {submitting ? 'در حال ذخیره…' : 'تأیید و ذخیره'}
            </button>
            <button
              type="button"
              onClick={() => setReview(null)}
              disabled={submitting}
              style={styles.secondary}
            >
              اصلاح مبلغ
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  shell: {
    boxSizing: 'border-box',
    color: '#1f2937',
    direction: 'rtl',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: 'inherit',
    gap: 16,
    maxWidth: 460,
    padding: 16,
    width: '100%',
  },
  header: { display: 'flex', flexDirection: 'column', gap: 4 },
  heading: { fontSize: 15, fontWeight: 700, margin: 0 },
  subheading: {
    color: '#6b7280',
    fontSize: 11.5,
    lineHeight: 1.7,
    margin: 0,
  },
  summaryCard: {
    background: '#f7f7f8',
    border: '1px solid #e5e7eb',
    borderRadius: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    padding: 12,
  },
  summaryRow: {
    display: 'grid',
    gap: 6,
    gridTemplateColumns: '72px minmax(0, 1fr)',
    alignItems: 'start',
  },
  summaryLabel: { color: '#6b7280', fontSize: 11.5, lineHeight: 1.7 },
  summaryValue: {
    fontSize: 13,
    lineHeight: 1.6,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  summaryValueStrong: {
    fontSize: 13,
    fontWeight: 600,
    lineHeight: 1.6,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  field: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  label: { color: '#374151', fontSize: 11.5, fontWeight: 600 },
  segmented: {
    border: '1px solid #d1d5db',
    borderRadius: 8,
    display: 'flex',
    overflow: 'hidden',
  },
  segment: {
    background: '#fff',
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 2,
    minWidth: 0,
    padding: '9px 8px',
    textAlign: 'center',
  },
  segmentActive: {
    background: '#31363f',
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    gap: 2,
    minWidth: 0,
    padding: '9px 8px',
    textAlign: 'center',
  },
  segmentLabel: { color: '#1f2937', fontSize: 12.5, fontWeight: 600 },
  segmentLabelActive: { color: '#fff', fontSize: 12.5, fontWeight: 600 },
  segmentHint: { color: '#9ca3af', fontSize: 10.5 },
  segmentHintActive: { color: '#d1d5db', fontSize: 10.5 },
  amountInput: {
    background: '#fff',
    border: '1px solid #d1d5db',
    borderRadius: 8,
    boxSizing: 'border-box',
    fontSize: 14,
    fontVariantNumeric: 'tabular-nums',
    padding: '10px 12px',
    textAlign: 'right',
    width: '100%',
  },
  inputDisabled: { background: '#f3f4f6', color: '#9ca3af' },
  inputInvalid: { borderColor: '#dc2626' },
  problem: {
    color: '#b91c1c',
    fontSize: 10.5,
    lineHeight: 1.7,
    margin: 0,
  },
  reviewCard: {
    background: '#f7f7f8',
    border: '1px solid #d1d5db',
    borderRadius: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    padding: 12,
  },
  reviewTitle: { fontSize: 12.5, fontWeight: 700 },
  reviewActions: { display: 'flex', gap: 8, marginTop: 2, minWidth: 0 },
  submitCompact: {
    background: '#31363f',
    border: 'none',
    borderRadius: 8,
    color: '#fff',
    cursor: 'pointer',
    flex: 1,
    fontSize: 13,
    fontWeight: 600,
    padding: '11px 12px',
  },
  secondary: {
    background: '#fff',
    border: '1px solid #d1d5db',
    borderRadius: 8,
    color: '#374151',
    cursor: 'pointer',
    flex: '0 0 auto',
    fontSize: 12.5,
    fontWeight: 600,
    padding: '11px 12px',
  },
  hint: {
    color: '#6b7280',
    fontSize: 10.5,
    lineHeight: 1.7,
    margin: 0,
  },
  submit: {
    background: '#31363f',
    border: 'none',
    borderRadius: 8,
    color: '#fff',
    cursor: 'pointer',
    fontSize: 13.5,
    fontWeight: 600,
    marginTop: 4,
    padding: '12px 16px',
    width: '100%',
  },
  submitDisabled: {
    background: '#9ca3af',
    border: 'none',
    borderRadius: 8,
    color: '#fff',
    cursor: 'default',
    fontSize: 13.5,
    fontWeight: 600,
    marginTop: 4,
    padding: '12px 16px',
    width: '100%',
  },
  stateCard: {
    background: '#f7f7f8',
    border: '1px solid #e5e7eb',
    borderRadius: 8,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    padding: 12,
  },
  stateCardError: { background: '#fef2f2', borderColor: '#fecaca' },
  stateCardInfo: { background: '#eff6ff', borderColor: '#bfdbfe' },
  stateCardWarning: { background: '#fffbeb', borderColor: '#fcd34d' },
  stateTitle: { fontSize: 13, fontWeight: 600 },
  stateBody: { color: '#4b5563', fontSize: 11.5, lineHeight: 1.8 },
};
