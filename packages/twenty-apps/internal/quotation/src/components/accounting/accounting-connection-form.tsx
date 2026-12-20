import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  Badge,
  Card,
  Details,
  InlineAlert,
  PrimaryButton,
  SecondaryButton,
  StateBlock,
  SubViewBar,
} from 'src/components/accounting/accounting-business-ui';
import {
  type AdapterDescriptor,
  CapabilityTable,
  CONNECTION_HEALTH_LABELS,
  adapterBadgeTone,
  adapterDisplayLabel,
  type CurrencyCatalogView,
  type FinancialModes,
  type FormState,
  type PanelData,
  SEPIDAR_UNAVAILABLE,
  type TaxCodeContractView,
  type TaxPolicyView,
  connectionHealthState,
  formatHealthCheckAt,
  mappingRowAllowsEdit,
  parseKeyValueLines,
  parseTaxPolicyMappingsText,
  resolveAdapterContractAvailability,
  resolveCurrencyMappingRows,
  resolveTaxPolicyMappingRows,
  setMappingRow,
  sharedStyles as styles,
  toForm,
  type CatalogReferenceStatus,
} from 'src/components/accounting/accounting-shared';
import {
  catalogBlocksMappingEdits,
  type CatalogReadState,
} from 'src/components/accounting/accounting-catalog-read';
import {
  connectionFormFields,
  validateConnectionForm,
} from 'src/components/accounting/accounting-connection-rules';
import { AccountingVisitorMappingSection } from 'src/components/accounting/accounting-visitor-mapping-section';
import { matchTaxPolicyToDestinationCode } from 'src/domain/accounting/tax-code-contract';
import { ASAN_SPECIAL_ITEM_CODES } from 'src/domain/accounting/adapters/asan/asan-capabilities';

// ONE business form for every accounting destination.
//
// The four sections are the same for the mock and for Asan: connection details, currency,
// tax and duty, advanced settings. Only the connection details differ per adapter, and the
// adapter contract decides which of those fields exist. Technical choices (how the payload
// is shaped) stay inside the adapter instead of becoming questions for a merchant.
const MOCK_PROFILE_SHORT_LABELS: Record<string, string> = {
  SIMPLE: 'ساده — نرخ مالیات و عوارض',
  CODED: 'کد مالیات برای هر سیاست',
  AMOUNT: 'مبلغ مالیات و عوارض',
  AGGREGATE: 'فقط جمع مالیات و عوارض',
  TAX_ONLY: 'فقط مالیات',
  NO_TAX: 'بدون مالیات و عوارض',
};

// UX-037 hides money/tax/advanced from the connection form. Tests that still
// assert those contracts can flip this for the duration of a describe block.
export let SHOW_CONNECTION_FINANCIAL_UI = false;

export const setShowConnectionFinancialUiForTests = (visible: boolean): void => {
  SHOW_CONNECTION_FINANCIAL_UI = visible;
};

export const ConnectionEditForm = ({
  data,
  form,
  modes,
  policies,
  currencies,
  taxCatalog,
  currencyCatalog,
  onRetryCatalogs,
  canManage,
  busy,
  testResult,
  focus,
  onBack,
  onChange,
  onSave,
  onTest,
}: {
  data: PanelData;
  form: FormState;
  modes: FinancialModes;
  policies: TaxPolicyView[];
  currencies: CurrencyCatalogView[];
  taxCatalog: CatalogReadState<TaxPolicyView>;
  currencyCatalog: CatalogReadState<CurrencyCatalogView>;
  onRetryCatalogs: () => void;
  canManage: boolean;
  busy: boolean;
  testResult: { healthState: string; message: string; detail: string } | null;
  focus: 'money' | 'tax' | null;
  onBack: () => void;
  onChange: (form: FormState) => void;
  onSave: () => void;
  onTest: () => void;
}) => {
  const [attemptedSave, setAttemptedSave] = useState(false);
  const moneyRef = useRef<HTMLDivElement | null>(null);
  const taxRef = useRef<HTMLDivElement | null>(null);

  const adapterAvailability = resolveAdapterContractAvailability({
    adapterId: form.adapterId,
    adapters: data.adapters,
  });
  const descriptor: AdapterDescriptor | null =
    adapterAvailability.status === 'available'
      ? adapterAvailability.descriptor
      : null;
  const adapterUnavailable = adapterAvailability.status === 'unavailable';
  // isLive is display metadata from the trusted descriptor only — never authorization.
  const adapterIsLive = descriptor?.isLive === true;
  const fields = connectionFormFields(modes);
  const activePolicies = policies.filter((policy) => policy.isActive);
  const savedConnection =
    data.connections.find((entry) => entry.id === form.id) ?? null;
  const savedHealth =
    savedConnection === null ? null : connectionHealthState(savedConnection);
  const lastHealthCheckLabel =
    savedConnection === null
      ? null
      : formatHealthCheckAt(savedConnection.lastHealthCheckAt);

  // A draft that differs from the stored record cannot be the thing a probe checks: the
  // server dials the SAVED address with the SAVED settings. Saying so up front is what stops
  // a green result being read as approval of unsaved edits.
  const draftDiffersFromSaved =
    savedConnection !== null &&
    JSON.stringify(toForm(savedConnection)) !== JSON.stringify(form);
  const canTestSavedRecord = form.id !== null && !adapterUnavailable;
  const effectiveCanManage = canManage && !adapterUnavailable;

  const issues = validateConnectionForm({
    form,
    adapterIsLive,
    modes,
  });

  useEffect(() => {
    if (focus === null) {
      return;
    }

    const target = focus === 'money' ? moneyRef.current : taxRef.current;

    if (target === null) {
      return;
    }

    // The host that renders this panel is not guaranteed to be the browser DOM: a remote
    // one answers querySelector and focus but has no scrollIntoView. Scrolling is a nicety,
    // so it is skipped when absent instead of throwing the whole panel into an error state.
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    const firstControl = target.querySelector?.<HTMLElement>(
      'select, input:not([type="radio"]):not([type="checkbox"]), textarea',
    );

    if (typeof firstControl?.focus === 'function') {
      firstControl.focus();
    }
  }, [focus, form.id]);

  const mockProfiles = descriptor?.testProfiles ?? [];
  // Profile picker is display-only for descriptors that publish profiles (mock). It is not
  // authorization and must not appear when the adapter contract itself is unavailable.
  const hasTestProfiles = !adapterUnavailable && mockProfiles.length > 0;
  const selectedProfile = mockProfiles.find(
    (profile) => profile.id === form.mockProfile,
  );
  const currencyMappings = parseKeyValueLines(form.currencyMappingsText);
  const taxCatalogBlocked = catalogBlocksMappingEdits(taxCatalog);
  const currencyCatalogBlocked = catalogBlocksMappingEdits(currencyCatalog);
  const currencyRows = resolveCurrencyMappingRows({
    currencies: currencyCatalogBlocked ? [] : currencies,
    mappingKeys: Object.keys(currencyMappings),
    catalogVerified: !currencyCatalogBlocked,
  });
  const activeBaseCurrencyCodes = currencyCatalogBlocked
    ? []
    : currencies.filter((row) => row.isActive).map((row) => row.code);
  const savedBaseCurrency = form.baseCurrency.trim();
  const baseCurrencyLegacyStatus: CatalogReferenceStatus | null =
    currencyCatalogBlocked
      ? savedBaseCurrency !== ''
        ? 'unverified'
        : null
      : savedBaseCurrency === ''
        ? null
        : activeBaseCurrencyCodes.includes(savedBaseCurrency)
          ? null
          : currencies.some((row) => row.code === savedBaseCurrency)
            ? 'inactive'
            : 'orphan';
  const baseCurrencyOptions = activeBaseCurrencyCodes;
  const mappingEditable =
    effectiveCanManage && !taxCatalogBlocked && !currencyCatalogBlocked;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      <SubViewBar
        backLabel="بازگشت به فهرست اتصال‌ها"
        label={
          form.id === null
            ? 'اتصال تازه؛ پس از ذخیره، آزمایش کنید.'
            : `در حال ویرایش: ${form.name}`
        }
        onBack={onBack}
      />

      {adapterUnavailable ? (
        <InlineAlert tone="danger" title="آداپتور در دسترس نیست">
          {adapterAvailability.reason === 'missing'
            ? 'نرم‌افزار ذخیره‌شده در فهرست آداپتورهای معتبر سرور نیست. اتصال فقط خواندنی است؛ ذخیره، آزمایش و ارسال مجاز نیست و به‌عنوان آزمایشی فرض نمی‌شود.'
            : 'قرارداد قابلیت این آداپتور از سرور قابل تأیید نیست. اتصال فقط خواندنی است؛ ذخیره، آزمایش و ارسال مجاز نیست.'}
        </InlineAlert>
      ) : null}

      {!canManage ? (
        <InlineAlert tone="warning">
          شما مجوز تغییر تنظیمات حسابداری را ندارید. مقادیر فعلی فقط برای مشاهده نمایش داده
          می‌شوند.
        </InlineAlert>
      ) : null}

      <InlineAlert tone="info">
        کد حسابداری مالیات و ارز در صفحهٔ «مالیات و عوارض» تعریف می‌شود. این فرم فقط نگاشت
        مقصد فروشنده را نگه می‌دارد و هویت CRM را دوباره تعریف نمی‌کند.
      </InlineAlert>

      {taxCatalog.status === 'error' ? (
        <InlineAlert tone="danger" title="کاتالوگ مالیات در دسترس نیست">
          {taxCatalog.errorMessage}
          {taxCatalog.stale
            ? ' آخرین فهرست موفق فقط برای نمایش نگه‌داری شده و قابل اتکا برای ویرایش نیست.'
            : ''}
          <SecondaryButton label="بارگزاری مجدد مالیات" onClick={onRetryCatalogs} />
        </InlineAlert>
      ) : null}

      {currencyCatalog.status === 'error' ? (
        <InlineAlert tone="danger" title="کاتالوگ ارز در دسترس نیست">
          {currencyCatalog.errorMessage}
          {currencyCatalog.stale
            ? ' آخرین فهرست موفق فقط برای نمایش نگه‌داری شده و قابل اتکا برای ویرایش نیست.'
            : ''}
          <SecondaryButton label="بارگزاری مجدد ارز" onClick={onRetryCatalogs} />
        </InlineAlert>
      ) : null}

      {taxCatalog.status === 'loading' || currencyCatalog.status === 'loading' ? (
        <InlineAlert tone="info">
          در حال خواندن کاتالوگ مالیات و ارز از سرور…
        </InlineAlert>
      ) : null}

      <Card>
        <SectionHeading
          index="۱"
          title="مشخصات اتصال"
          aside={
            <Badge tone={adapterBadgeTone(descriptor)}>
              {adapterDisplayLabel(descriptor)}
            </Badge>
          }
        />

        {/* Top-align the pair: «نام اتصال» carries a helper line, and centering the
            row pushed it a line above its sibling so the two labels never lined up. */}
        <div style={{ ...styles.row, alignItems: 'flex-start' }}>
          <Field label="نرم‌افزار حسابداری">
            <select
              style={styles.input}
              value={form.adapterId}
              disabled={!effectiveCanManage}
              onChange={(event) => {
                const nextAdapterId = event.target.value;
                const nextAdapter = data.adapters.find(
                  (adapter) => adapter.id === nextAdapterId,
                );
                const nextName =
                  form.id === null
                    ? `اتصال ${adapterDisplayLabel(nextAdapter)}`
                    : form.name;
                onChange({
                  ...form,
                  adapterId: nextAdapterId,
                  name: nextName,
                });
              }}
            >
              {adapterUnavailable && form.adapterId.trim() !== '' ? (
                <option value={form.adapterId}>
                  {`${form.adapterId} — در دسترس نیست`}
                </option>
              ) : null}
              {data.adapters.map((adapter) => (
                <option key={adapter.id} value={adapter.id}>
                  {adapterDisplayLabel(adapter)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="نام اتصال">
            <input
              style={styles.input}
              value={form.name}
              disabled
              readOnly
              aria-label="نام اتصال سیستمی"
            />
            <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
              نام اتصال را سیستم می‌سازد.
            </span>
          </Field>
        </div>

        {SHOW_CONNECTION_FINANCIAL_UI && hasTestProfiles ? (
          <Field label="حالت آزمایشی">
            <select
              style={styles.input}
              value={form.mockProfile}
              disabled={!effectiveCanManage}
              onChange={(event) =>
                onChange({ ...form, mockProfile: event.target.value })
              }
            >
              {mockProfiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {MOCK_PROFILE_SHORT_LABELS[profile.id] ?? profile.label}
                </option>
              ))}
            </select>
            {selectedProfile === undefined ? null : (
              <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
                {selectedProfile.summary}
              </span>
            )}
          </Field>
        ) : null}

        {adapterUnavailable ? (
          <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
            تا تأیید آداپتور معتبر از سرور، مشخصات اتصال فقط برای مشاهده است.
          </p>
        ) : adapterIsLive ? (
          <Field label="آدرس سرویس">
            <input
              style={{ ...styles.input, direction: 'ltr', textAlign: 'left' }}
              value={form.baseUrl}
              disabled={!effectiveCanManage}
              aria-invalid={attemptedSave && issues.baseUrl !== undefined}
              placeholder="https://accounting.example.ir/api"
              onChange={(event) =>
                onChange({ ...form, baseUrl: event.target.value })
              }
            />
            <FieldError message={attemptedSave ? issues.baseUrl : undefined} />
          </Field>
        ) : (
          <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
            این اتصال به سرور بیرونی وصل نمی‌شود؛ آدرس و ورود لازم نیست.
          </p>
        )}

        {adapterUnavailable ? null : adapterIsLive && descriptor !== null ? (
          <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
            {descriptor.summary?.trim() ||
              'آدرس سرویس را طبق مستند مقصد وارد کنید؛ اطلاعات حساس در گزارش‌ها نمایش داده نمی‌شود.'}
          </p>
        ) : descriptor !== null ? (
          <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
            هیچ تماس واقعی با نرم‌افزار حسابداری انجام نمی‌شود و نتیجهٔ آزمایش، شبیه‌سازی
            است.
          </p>
        ) : null}

        {adapterIsLive && data.metadataVerified === false ? (
          <InlineAlert tone="warning" title="وضعیت امنیت اتصال نامشخص است">
            تنظیمات تونل و مجوز ارتباط از این سرویس قابل تأیید نیست؛
            ذخیره اتصال به معنی اجازه ارسال سند نیست.
          </InlineAlert>
        ) : null}

        {adapterIsLive &&
        data.metadataVerified !== false &&
        !data.credentials.tunnelTokenConfigured &&
        form.baseUrl.trim().toLowerCase().startsWith('http://') ? (
          <InlineAlert title="ارتباط امن تنظیم نشده است">
            آدرس با http شروع می‌شود و توکن تونل امن تنظیم نشده است؛ خواندن انجام می‌شود،
            اما نوشتن نیازمند تأیید صریح در «تنظیمات پیشرفته» است.
          </InlineAlert>
        ) : null}

        <div
          style={{
            ...styles.row,
            gap: 'var(--t-spacing-2)',
            justifyContent: 'space-between',
          }}
        >
          <span style={styles.meta}>وضعیت فعلی</span>
          <Badge
            tone={
              savedHealth === null
                ? 'neutral'
                : savedHealth === 'LIVE_VERIFIED'
                  ? 'success'
                  : savedHealth === 'FAILED'
                    ? 'danger'
                    : savedHealth === 'INCOMPLETE'
                      ? 'warning'
                      : savedHealth === 'MOCK'
                        ? 'info'
                        : 'neutral'
            }
          >
            {savedHealth === null
              ? 'ذخیره‌نشده'
              : CONNECTION_HEALTH_LABELS[savedHealth]}
          </Badge>
          <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
            {savedConnection === null
              ? 'پس از ذخیره و آزمایش، وضعیت واقعی اینجا نمایش داده می‌شود.'
              : lastHealthCheckLabel === null
                ? 'این اتصال هنوز آزمایش نشده است.'
                : `آخرین آزمایش: ${lastHealthCheckLabel}`}
          </span>
        </div>
      </Card>

      {savedConnection !== null ? (
        <Card>
          <SectionHeading
            index=""
            title="تطبیق فروشندگان فضای کاری با VisitorID مقصد"
          />
          <AccountingVisitorMappingSection
            connectionId={savedConnection.id}
            canManage={effectiveCanManage}
          />
        </Card>
      ) : null}

      {SHOW_CONNECTION_FINANCIAL_UI ? (
        <>
      <div ref={moneyRef} data-form-section="money" tabIndex={-1}>
        <Card>
          <SectionHeading index="۲" title="ارز و واحد پول" />

          <div style={styles.row}>
            <Field label="واحد مبلغ مقصد">
              <select
                style={styles.input}
                value={form.moneyUnit}
                disabled={!effectiveCanManage}
                onChange={(event) =>
                  onChange({ ...form, moneyUnit: event.target.value })
                }
              >
                <option value="UNCONFIRMED">انتخاب کنید</option>
                <option value="RIAL">ریال</option>
                <option value="TOMAN">تومان</option>
              </select>
            </Field>

            {fields.baseCurrency ? (
              <Field label="ارز مقصد">
                <select
                  style={styles.input}
                  value={form.baseCurrency}
                  disabled={!mappingEditable}
                  aria-invalid={attemptedSave && issues.baseCurrency !== undefined}
                  onChange={(event) =>
                    onChange({ ...form, baseCurrency: event.target.value })
                  }
                >
                  {baseCurrencyLegacyStatus !== null && savedBaseCurrency !== '' ? (
                    <option value={savedBaseCurrency}>
                      {baseCurrencyLegacyStatus === 'unverified'
                        ? `${savedBaseCurrency} — وضعیت مرجع در دسترس نیست`
                        : baseCurrencyLegacyStatus === 'inactive'
                          ? `${savedBaseCurrency} — غیرفعال (نگاشت قدیمی)`
                          : `${savedBaseCurrency} — مرجع موجود نیست`}
                    </option>
                  ) : null}
                  {baseCurrencyOptions.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                {baseCurrencyLegacyStatus !== null ? (
                  <span role="alert" style={styles.error}>
                    {baseCurrencyLegacyStatus === 'unverified'
                      ? 'وضعیت مرجع در دسترس نیست؛ تا بازخوانی موفق کاتالوگ، ارز مقصد قابل تغییر نیست.'
                      : baseCurrencyLegacyStatus === 'inactive'
                        ? 'ارز ذخیره‌شده غیرفعال است؛ یک ارز فعال معتبر انتخاب کنید. مقدار قبلی پاک نمی‌شود تا اصلاح صریح انجام شود.'
                        : 'ارز ذخیره‌شده در کاتالوگ نیست (نگاشت قدیمی)؛ یک ارز فعال معتبر انتخاب کنید.'}
                  </span>
                ) : null}
                <FieldError message={attemptedSave ? issues.baseCurrency : undefined} />
              </Field>
            ) : null}

            {fields.conversionRate ? (
              <Field label="نرخ تبدیل">
                <input
                  style={{ ...styles.input, direction: 'ltr', textAlign: 'left' }}
                  value={form.conversionRate}
                  disabled={!effectiveCanManage}
                  inputMode="decimal"
                  placeholder="1"
                  aria-invalid={
                    attemptedSave && issues.conversionRate !== undefined
                  }
                  onChange={(event) =>
                    onChange({ ...form, conversionRate: event.target.value })
                  }
                />
                <FieldError
                  message={attemptedSave ? issues.conversionRate : undefined}
                />
              </Field>
            ) : null}
          </div>

          {form.moneyUnit === 'UNCONFIRMED' ? (
            <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
              تا واحد مبلغ (ریال یا تومان) را انتخاب نکنید، مبلغی به حسابداری فرستاده
              نمی‌شود.
            </p>
          ) : null}

          {fields.baseCurrency ? (
            <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
              همهٔ مبالغ این مقصد به یک ارز ثبت می‌شود؛ کد ارز لازم نیست.
            </p>
          ) : fields.currencyUnsupported ? (
            <InlineAlert tone="danger" title="ارسال سند در این وضعیت ممنوع است">
              قرارداد ارزی این مقصد مشخص نیست؛ تا روشن‌شدن آن، سندی ارسال نمی‌شود.
            </InlineAlert>
          ) : (
            <CurrencyMappingTable
              label={
                fields.currencyNameTable ? 'نام ارز در مقصد' : 'کد ارز در مقصد'
              }
              helper={
                currencyCatalogBlocked
                  ? 'وضعیت مرجع در دسترس نیست؛ نگاشت قبلی فقط نمایش داده می‌شود.'
                  : 'فقط ارزهای تعریف‌شده در کاتالوگ CRM نگاشت می‌شوند. کد یا نام مقصد را وارد کنید؛ هویت ارز در CRM اینجا ساخته نمی‌شود.'
              }
              rows={currencyRows}
              text={form.currencyMappingsText}
              canManage={mappingEditable}
              onChange={(next) => onChange({ ...form, currencyMappingsText: next })}
            />
          )}
        </Card>
      </div>

      <div ref={taxRef} data-form-section="tax" tabIndex={-1}>
        <Card>
          <SectionHeading index="۳" title="مالیات و عوارض" />

          {fields.taxUnsupported ? (
            <InlineAlert tone="danger" title="مالیات و عوارض در این مقصد پشتیبانی نمی‌شود">
              سند مشمول مالیات ارسال نمی‌شود؛ حذف بی‌صدای مالیات ممنوع است.
            </InlineAlert>
          ) : (
            <PolicyTaxTable
              allPolicies={policies}
              catalogVerified={!taxCatalogBlocked}
              showCode={fields.taxCodeTable}
              text={form.taxPolicyMappingsText}
              catalog={modes.taxCodeCatalog}
              canManage={mappingEditable && !taxCatalogBlocked}
              onChange={(next) => onChange({ ...form, taxPolicyMappingsText: next })}
            />
          )}

          {!fields.taxUnsupported &&
          fields.dutyUnsupported &&
          activePolicies.some(
            (policy) => !policy.isExempt && policy.dutyRateBasisPoints !== '0',
          ) ? (
            <InlineAlert tone="danger" title="عوارض در این مقصد پشتیبانی نمی‌شود">
              سند دارای عوارض ارسال نمی‌شود؛ عوارض بی‌صدا حذف نمی‌شود.
            </InlineAlert>
          ) : null}

          {fields.dutyAggregate ? (
            <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>
              این مقصد فقط جمع مالیات و عوارض را در یک فیلد می‌گیرد؛ تفکیک دو مؤلفه در سند
              CRM حفظ می‌شود.
            </p>
          ) : null}
        </Card>
      </div>

      <Details summary="۴. تنظیمات پیشرفته (شناسه‌های مقصد، کدهای ردیف، شبکه و امنیت)">
        <div style={styles.row}>
          <Field label="شناسهٔ کاربر مقصد">
            <input
              style={styles.input}
              value={form.remoteUserId}
              disabled={!effectiveCanManage}
              inputMode="numeric"
              onChange={(event) =>
                onChange({ ...form, remoteUserId: event.target.value })
              }
            />
          </Field>
          <Field label="شناسهٔ انبار پیش‌فرض">
            <input
              style={styles.input}
              value={form.defaultStorageId}
              disabled={!effectiveCanManage}
              inputMode="numeric"
              onChange={(event) =>
                onChange({ ...form, defaultStorageId: event.target.value })
              }
            />
          </Field>
        </div>
        <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
          این دو شناسه مربوط به نصب نرم‌افزار حسابداری است و با نام کاربری یا توکن اتصال
          یکی نیست.
        </span>

        {fields.specialRowCodes ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={styles.label}>کدهای ویژهٔ ردیف سند در این نصب</span>
            <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
              کد ردیف مشخص می‌کند مبلغ غیرکالایی (تخفیف، عوارض، مالیات) زیر کدام ردیف موجود
              در نصب ثبت شود؛ با کد سیاست مالیاتی و با نرخ یکی نیست.
            </span>
            <div style={styles.row}>
              <SpecialRowCodeField
                label="تخفیف"
                enabled={form.discount}
                code={form.specialDiscountCode}
                placeholder={ASAN_SPECIAL_ITEM_CODES.discount}
                canManage={effectiveCanManage}
                onToggle={(checked) => onChange({ ...form, discount: checked })}
                onChange={(value) =>
                  onChange({ ...form, specialDiscountCode: value })
                }
              />
              <SpecialRowCodeField
                label="عوارض"
                enabled={form.duty}
                code={form.specialDutyCode}
                placeholder={ASAN_SPECIAL_ITEM_CODES.duty}
                canManage={effectiveCanManage}
                onToggle={(checked) => onChange({ ...form, duty: checked })}
                onChange={(value) => onChange({ ...form, specialDutyCode: value })}
              />
              <SpecialRowCodeField
                label="مالیات"
                enabled={form.tax}
                code={form.specialTaxCode}
                placeholder={ASAN_SPECIAL_ITEM_CODES.tax}
                canManage={effectiveCanManage}
                onToggle={(checked) => onChange({ ...form, tax: checked })}
                onChange={(value) => onChange({ ...form, specialTaxCode: value })}
              />
            </div>
          </div>
        ) : null}

        <div style={styles.checkboxRow}>
          <label>
            <input
              type="checkbox"
              checked={form.transportApproved}
              disabled={!effectiveCanManage}
              onChange={(event) =>
                onChange({ ...form, transportApproved: event.target.checked })
              }
            />{' '}
            انتقال امن (TLS/تونل) تأیید شد
          </label>
        </div>

        <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
          {data.metadataVerified === false
            ? 'وضعیت تنظیمات امنیتی از سرور تأیید نشده است.'
            : `توکن تونل امن: ${
                data.credentials.tunnelTokenConfigured ? 'تنظیم‌شده' : 'تنظیم‌نشده'
              } — تأیید انتقال ناامن: ${
                data.credentials.insecureWritesApproved ? 'دارد' : 'ندارد'
              }`}
        </span>
        <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
          رمزها و توکن‌ها فقط در متغیرهای محرمانهٔ برنامه نگهداری می‌شوند و در این صفحه،
          رکورد یا پاسخ API نمایش داده نمی‌شوند.
        </span>

        {descriptor === null ? null : (
          <>
            <span style={{ fontWeight: 'var(--t-font-weight-semi-bold)' }}>
              قرارداد این نرم‌افزار
            </span>
            <span>{descriptor.summary}</span>
            <ul style={{ margin: 0, paddingInlineStart: '1.1rem' }}>
              {descriptor.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
            {savedConnection === null ? null : (
              <CapabilityTable connection={savedConnection} />
            )}
          </>
        )}

        <span>{`نرم‌افزار سپیدار: ${SEPIDAR_UNAVAILABLE.summary}`}</span>
      </Details>
        </>
      ) : null}

      <Card>
        <SectionHeading index="" title="ذخیره" />
        <div style={{ display: 'flex', gap: 'var(--t-spacing-2)', flexWrap: 'wrap' }}>
          <PrimaryButton
            label="ذخیره"
            onClick={() => {
              setAttemptedSave(true);

              if (Object.keys(issues).length > 0) {
                return;
              }

              onSave();
            }}
            disabled={
              busy ||
              !effectiveCanManage ||
              (SHOW_CONNECTION_FINANCIAL_UI && !mappingEditable)
            }
          />
          <SecondaryButton label="انصراف" onClick={onBack} disabled={busy} />
          <SecondaryButton
            label={busy ? 'در حال اجرا…' : 'آزمایش اتصال'}
            onClick={onTest}
            disabled={busy || !canTestSavedRecord || !effectiveCanManage}
          />
        </div>

        {adapterUnavailable ? (
          <p style={styles.meta}>
            تا تأیید آداپتور معتبر سرور، ذخیره و آزمایش ممکن نیست.
          </p>
        ) : !mappingEditable && canManage ? (
          <p style={styles.meta}>
            تا تأیید کاتالوگ مالیات و ارز، ذخیرهٔ نگاشت‌ها ممکن نیست.
          </p>
        ) : null}

        {adapterUnavailable ? null : !canTestSavedRecord ? (
          <p style={styles.meta}>
            این اتصال هنوز ذخیره نشده است؛ ابتدا ذخیره کنید، سپس آزمایش بزنید.
          </p>
        ) : draftDiffersFromSaved ? (
          <InlineAlert tone="warning" title="تغییرات ذخیره‌نشده آزمایش نمی‌شوند">
            آزمایش دقیقاً همان اتصال ذخیره‌شده را هدف می‌گیرد؛ تغییرات ذخیره‌نشده در نتیجهٔ
            آزمایش لحاظ نمی‌شوند.
          </InlineAlert>
        ) : null}

        {testResult === null ? null : (
          <InlineAlert
            tone={testResult.healthState === 'OK' ? 'success' : 'warning'}
            title={
              testResult.healthState === 'OK'
                ? adapterIsLive
                  ? 'پاسخ سرور دریافت شد (اتصال واقعی تأیید نشده)'
                  : 'آزمایش شبیه‌سازی‌شده موفق بود'
                : 'آزمایش اتصال موفق نبود'
            }
          >
            {testResult.message}
            {testResult.detail ? ` — ${testResult.detail}` : ''}
          </InlineAlert>
        )}

        {savedConnection === null ? null : (
          <p style={styles.meta}>
            {savedConnection.lastHealthMessage === null
              ? 'این اتصال هنوز آزمایش نشده است.'
              : `آخرین نتیجهٔ ذخیره‌شده: ${savedConnection.lastHealthMessage}`}
          </p>
        )}
      </Card>

      {busy ? (
        <StateBlock
          state="loading"
          title="در حال ارتباط با نرم‌افزار حسابداری…"
          description="تا پایان این عملیات دوباره تلاش نکنید."
        />
      ) : null}
    </div>
  );
};

const SectionHeading = ({
  index,
  title,
  aside,
}: {
  index: string;
  title: string;
  aside?: ReactNode;
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      flexWrap: 'wrap',
    }}
  >
    <p style={styles.subtitle}>{index === '' ? title : `${index}. ${title}`}</p>
    {aside}
  </div>
);

const FieldError = ({ message }: { message: string | undefined }) =>
  message === undefined ? null : (
    <span role="alert" style={styles.error}>
      {message}
    </span>
  );

const Field = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <label style={styles.field}>
    <span style={styles.label}>{label}</span>
    {children}
  </label>
);

// A code table is shown only where the destination's contract reads a code. Leaving a
// code empty never blocks the save: it is the document send that is refused, because a
// policy with no code cannot be proven against the destination's own definition.
const currencyReferenceCaption = (
  status: CatalogReferenceStatus,
  name: string,
): string => {
  switch (status) {
    case 'unverified':
      return 'وضعیت مرجع در دسترس نیست';
    case 'orphan':
      return 'مرجع موجود نیست · نگاشت قدیمی';
    case 'inactive':
      return `${name} · غیرفعال`;
    case 'active':
      return name;
  }
};

const CurrencyMappingTable = ({
  label,
  helper,
  rows,
  text,
  canManage,
  onChange,
}: {
  label: string;
  helper: string;
  rows: ReturnType<typeof resolveCurrencyMappingRows>;
  text: string;
  canManage: boolean;
  onChange: (text: string) => void;
}) => {
  const mappings = parseKeyValueLines(text);

  return (
    <>
      <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>{helper}</p>
      <table
        aria-label="نگاشت ارز CRM به ارز مقصد"
        style={{ ...styles.table, minWidth: '420px' }}
      >
        <thead>
          <tr>
            <th style={styles.cell}>ارز CRM</th>
            <th style={styles.cell}>{label}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const rowEditable =
              canManage && mappingRowAllowsEdit(row.referenceStatus);

            return (
              <tr key={row.code}>
                <td style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>
                  <span style={{ display: 'block' }}>{row.code}</span>
                  <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
                    {currencyReferenceCaption(row.referenceStatus, row.name)}
                  </span>
                </td>
                <td style={styles.cell}>
                  <input
                    aria-label={`${label} برای ${row.code}`}
                    style={{ ...styles.input, width: '100%' }}
                    value={mappings[row.code] ?? ''}
                    disabled={!rowEditable}
                    onChange={(event) =>
                      onChange(setMappingRow(text, row.code, event.target.value))
                    }
                  />
                  {row.referenceStatus === 'orphan' ? (
                    <span role="alert" style={styles.error}>
                      مرجع موجود نیست؛ نگاشت قدیمی فقط خواندنی است تا اصلاح صریح مجاز.
                    </span>
                  ) : null}
                  {row.referenceStatus === 'inactive' ? (
                    <span role="alert" style={styles.error}>
                      این ارز غیرفعال است؛ نگاشت قبلی حفظ شده و قابل تغییر نیست.
                    </span>
                  ) : null}
                  {row.referenceStatus === 'unverified' ? (
                    <span role="alert" style={styles.error}>
                      وضعیت مرجع در دسترس نیست؛ مقدار قبلی حفظ شده است.
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
};

const DestinationTaxCodeControl = ({
  label,
  value,
  catalog,
  canManage,
  onChange,
}: {
  label: string;
  value: string;
  catalog: readonly TaxCodeContractView[] | undefined;
  canManage: boolean;
  onChange: (next: string) => void;
}) => {
  const catalogCodes = catalog?.map((entry) => entry.code) ?? [];
  const usePicker = catalogCodes.length > 0;
  const orphanDestination =
    usePicker && value.trim() !== '' && !catalogCodes.includes(value.trim());

  if (!usePicker) {
    return (
      <input
        aria-label={label}
        style={{ ...styles.input, width: '100%' }}
        value={value}
        disabled={!canManage}
        inputMode="numeric"
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  return (
    <>
      <select
        aria-label={label}
        style={{ ...styles.input, width: '100%' }}
        value={orphanDestination ? '__orphan__' : value}
        disabled={!canManage}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === '__orphan__' ? value : next);
        }}
      >
        <option value="">انتخاب کد مقصد…</option>
        {catalog?.map((entry) => (
          <option key={entry.code} value={entry.code}>
            {entry.label ? `${entry.label} (${entry.code})` : entry.code}
          </option>
        ))}
        {orphanDestination ? (
          <option value="__orphan__">{`نگاشت قبلی: ${value}`}</option>
        ) : null}
      </select>
      {orphanDestination ? (
        <span role="alert" style={styles.error}>
          این کد در کاتالوگ مقصد نیست؛ یک کد معتبر انتخاب کنید.
        </span>
      ) : null}
    </>
  );
};

const taxReferenceCaption = (
  status: CatalogReferenceStatus,
  policy: TaxPolicyView | null,
): string => {
  switch (status) {
    case 'unverified':
      return 'وضعیت مرجع در دسترس نیست';
    case 'orphan':
      return 'مرجع موجود نیست · نگاشت قدیمی';
    case 'inactive':
      return policy?.isExempt
        ? 'معاف · غیرفعال'
        : `مالیات ${policy?.ratePercent}٪ + عوارض ${policy?.dutyRatePercent || '0'}٪ · غیرفعال`;
    case 'active':
      return policy?.isExempt
        ? 'معاف'
        : `مالیات ${policy?.ratePercent}٪ + عوارض ${policy?.dutyRatePercent || '0'}٪`;
  }
};

const PolicyTaxTable = ({
  allPolicies,
  catalogVerified,
  showCode,
  text,
  catalog,
  canManage,
  onChange,
}: {
  allPolicies: TaxPolicyView[];
  catalogVerified: boolean;
  showCode: boolean;
  text: string;
  catalog: readonly TaxCodeContractView[] | undefined;
  canManage: boolean;
  onChange: (text: string) => void;
}) => {
  const mappings = parseTaxPolicyMappingsText(text);
  const rows = resolveTaxPolicyMappingRows({
    policies: catalogVerified ? allPolicies : [],
    mappingKeys: Object.keys(mappings),
    catalogVerified,
  });

  if (rows.length === 0) {
    return (
      <>
        <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
          {catalogVerified
            ? 'کاتالوگ مالیات خالی است؛ ابتدا در «پیش‌نیازهای حسابداری» یک سیاست تعریف کنید. هویت سیاست اینجا ساخته نمی‌شود. نگاشت‌های تاریخی در صورت وجود جدا نگه داشته می‌شوند.'
            : 'وضعیت مرجع در دسترس نیست؛ تا بازخوانی موفق، نگاشت مالیات فقط نمایش داده می‌شود.'}
        </p>
      </>
    );
  }

  return (
    <>
      <p style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
        {showCode
          ? 'سیاست از کاتالوگ CRM انتخاب شده است؛ فقط کد متناظر در نرم‌افزار حسابداری را مشخص کنید. نام و نرخ سیاست اینجا قابل تعریف نیست.'
          : 'نرخ مالیات و عوارض از سیاست CRM و نسخهٔ قطعی سند خوانده می‌شود؛ کدی لازم نیست.'}
      </p>
      <table
        aria-label="سیاست‌های مالیات و عوارض این اتصال"
        style={{ ...styles.table, minWidth: showCode ? '520px' : '360px' }}
      >
        <thead>
          <tr>
            <th style={styles.cell}>سیاست مالیاتی</th>
            <th style={styles.cell}>جمع درصد</th>
            {showCode ? <th style={styles.cell}>کد در حسابداری</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const policy = row.policy;
            const destinationCode = mappings[row.code] ?? '';
            const rowEditable =
              canManage && mappingRowAllowsEdit(row.referenceStatus);
            const match =
              policy === null || row.referenceStatus !== 'active'
                ? null
                : matchTaxPolicyToDestinationCode({
                    policy: {
                      taxRateBasisPoints: policy.rateBasisPoints,
                      dutyRateBasisPoints: policy.dutyRateBasisPoints,
                      totalRateBasisPoints: policy.totalRateBasisPoints,
                    },
                    destinationCode,
                    catalog,
                  });

            return (
              <tr key={row.code}>
                <td style={styles.cell}>
                  <span style={{ display: 'block' }}>
                    {policy?.name ?? row.code}
                  </span>
                  <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
                    {taxReferenceCaption(row.referenceStatus, policy)}
                  </span>
                </td>
                <td style={styles.cell}>
                  {row.referenceStatus === 'orphan' ||
                  row.referenceStatus === 'unverified'
                    ? '—'
                    : policy?.isExempt
                      ? 'معاف'
                      : `${policy?.totalRatePercent}٪`}
                </td>
                {showCode ? (
                  <td style={styles.cell}>
                    <DestinationTaxCodeControl
                      label={`کد مالیات برای ${policy?.name ?? row.code}`}
                      value={destinationCode}
                      catalog={catalog}
                      canManage={rowEditable}
                      onChange={(next) =>
                        onChange(setMappingRow(text, row.code, next))
                      }
                    />
                    {row.referenceStatus === 'orphan' ? (
                      <span role="alert" style={styles.error}>
                        مرجع موجود نیست؛ نگاشت قدیمی فقط خواندنی است تا اصلاح صریح مجاز.
                      </span>
                    ) : row.referenceStatus === 'inactive' ? (
                      <span role="alert" style={styles.error}>
                        این سیاست غیرفعال است؛ نگاشت قبلی حفظ شده و قابل تغییر نیست.
                      </span>
                    ) : row.referenceStatus === 'unverified' ? (
                      <span role="alert" style={styles.error}>
                        وضعیت مرجع در دسترس نیست؛ مقدار قبلی حفظ شده است.
                      </span>
                    ) : destinationCode.trim() === '' ? (
                      <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
                        بدون کد، سند این سیاست ارسال نمی‌شود.
                      </span>
                    ) : match?.kind === 'MISMATCH' ? (
                      <span role="alert" style={styles.error}>
                        {match.reason === 'COMPOSITION'
                          ? 'جمع نرخ‌ها برابر است اما ترکیب مالیات و عوارض با تعریف مقصد یکی نیست؛ تا اصلاح این نگاشت، ارسال سند متوقف می‌ماند.'
                          : 'نرخ کل سیاست با نرخ اعلام‌شدهٔ این کد در مقصد یکسان نیست؛ تا اصلاح این نگاشت، ارسال سند متوقف می‌ماند.'}
                      </span>
                    ) : match?.kind === 'UNVERIFIABLE' ? (
                      <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-xs)' }}>
                        تطابق این کد با نرخ سیاست تأیید نشده است (کاتالوگ معتبر مقصد در
                        دسترس نیست).
                      </span>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
};

// The installation's own special-row item codes. A row code is what makes an amount a
// discount/duty/tax row; it is not a policy id and not a rate, which is why it lives in
// advanced settings and not inside the policy table.
const SpecialRowCodeField = ({
  label,
  enabled,
  code,
  placeholder,
  canManage,
  onToggle,
  onChange,
}: {
  label: string;
  enabled: boolean;
  code: string;
  placeholder: string;
  canManage: boolean;
  onToggle: (checked: boolean) => void;
  onChange: (value: string) => void;
}) => (
  <div style={{ ...styles.field, gap: '4px' }}>
    <label style={{ ...styles.label, display: 'flex', gap: '6px', alignItems: 'center' }}>
      <input
        type="checkbox"
        checked={enabled}
        disabled={!canManage}
        onChange={(event) => onToggle(event.target.checked)}
      />
      {label}
    </label>
    <input
      aria-label={`کد ردیف ${label}`}
      style={{ ...styles.input, direction: 'ltr', textAlign: 'left' }}
      value={code}
      placeholder={placeholder}
      disabled={!canManage}
      inputMode="numeric"
      onChange={(event) => onChange(event.target.value)}
    />
  </div>
);
