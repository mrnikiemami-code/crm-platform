import { useCallback, useEffect, useRef, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import {
  InlineAlert,
  PrimaryButton,
  SecondaryButton,
} from 'src/components/accounting/accounting-business-ui';
import {
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import {
  SearchableCombobox,
  type ComboboxLoader,
} from 'src/components/shared/searchable-combobox';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import {
  normalizeDigitsToAscii,
  parseVisitorMappingDocument,
  parseVendorVisitorIdNumber,
  type VisitorMappingDocument,
  type VisitorMappingEntry,
} from 'src/domain/accounting/visitor-mapping-config';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

type SellerMemberMeta = {
  id: string;
  label: string;
  isActive: boolean;
};

type AccountingVisitorMappingSectionProps = {
  connectionId: string;
  canManage: boolean;
};

const createRowId = (): string => {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }

  return (
    '00000000-0000-4000-8000-' +
    String(Date.now()).padStart(12, '0').slice(-12)
  );
};

const emptyVisitorEntry = (): VisitorMappingEntry => ({
  id: createRowId(),
  workspaceMemberId: '',
  visitorId: '',
  label: null,
});

export const AccountingVisitorMappingSection = ({
  connectionId,
  canManage,
}: AccountingVisitorMappingSectionProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [adapterVersion, setAdapterVersion] = useState<string | null>(null);
  const [datasetBindingId, setDatasetBindingId] = useState<string | null>(null);
  const [mappingRevision, setMappingRevision] = useState<string | null>(null);
  const [mappingStale, setMappingStale] = useState(false);
  const [entries, setEntries] = useState<VisitorMappingEntry[]>([]);
  const [memberMap, setMemberMap] = useState<Record<string, SellerMemberMeta>>(
    {},
  );

  const load = useCallback(async () => {
    setLoading(true);
    setMappingRevision(null);
    setError(null);

    try {
      const response = await callAccountingConnectionNestAction({
        action: 'visitor-mappings-get',
        connectionId,
      });
      const data = asRecord(response.data);

      if (!response.ok || data?.success !== true) {
        setError(
          toPersianUiMessage(
            data?.message,
            'خواندن تنظیمات نگاشت فروشندگان به کد ویزیتور انجام نشد.',
          ),
        );
        return;
      }

      setMappingRevision(
        typeof data.mappingRevision === 'string' ? data.mappingRevision : null,
      );
      setMappingStale(data.mappingStale === true);
      setAdapterVersion(
        typeof data.adapterVersion === 'string' ? data.adapterVersion : null,
      );
      setDatasetBindingId(
        typeof data.datasetBindingId === 'string'
          ? data.datasetBindingId
          : null,
      );

      const resolvedRaw = asRecord(data.resolvedMembers);
      const nextMemberMap: Record<string, SellerMemberMeta> = {};

      if (resolvedRaw !== null) {
        for (const [memberId, metaValue] of Object.entries(resolvedRaw)) {
          const meta = asRecord(metaValue);
          if (meta !== null) {
            nextMemberMap[memberId.toLowerCase()] = {
              id: readString(meta.id) || memberId.toLowerCase(),
              label: readString(meta.label) || memberId,
              isActive: meta.isActive !== false,
            };
          }
        }
      }
      setMemberMap(nextMemberMap);

      const mapping = asRecord(data.mapping);
      const rawEntries = Array.isArray(mapping?.entries)
        ? mapping.entries
        : [];
      setEntries(
        rawEntries.flatMap((rawRow) => {
          const record = asRecord(rawRow);
          const id = readString(record?.id);
          const workspaceMemberId = readString(
            record?.workspaceMemberId,
          ).toLowerCase();
          const visitorId = readString(record?.visitorId);

          if (id === '' || workspaceMemberId === '') {
            return [];
          }

          return [
            {
              id,
              workspaceMemberId,
              visitorId,
              label:
                typeof record?.label === 'string' && record.label.trim() !== ''
                  ? record.label.trim()
                  : null,
            },
          ];
        }),
      );
    } catch {
      setError('ارتباط با سرور برای خواندن نگاشت فروشندگان برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    if (open) {
      void load();
    }
  }, [load, open]);

  const buildDocument = (): VisitorMappingDocument => ({
    connectionId,
    datasetBindingId,
    adapterVersion,
    entries: entries.map((entry) => ({
      ...entry,
      visitorId: normalizeDigitsToAscii(entry.visitorId.trim()),
    })),
    updatedAt: null,
  });

  const save = async () => {
    if (!canManage || !mappingRevision || savingRef.current) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      const response = await callAccountingConnectionNestAction({
        action: 'visitor-mappings-save',
        connectionId,
        expectedAdapterVersion: adapterVersion ?? '',
        expectedDatasetBindingId: datasetBindingId ?? '',
        expectedMappingRevision: mappingRevision,
        mapping: buildDocument(),
      });
      const data = asRecord(response.data);

      if (!response.ok || data?.success !== true) {
        setError(
          toPersianUiMessage(
            data?.message,
            'ذخیره نگاشت فروشندگان به کد ویزیتور ناموفق بود.',
          ),
        );
        return;
      }

      void enqueueSnackbar({
        message: toPersianUiMessage(
          data.message,
          'نگاشت فروشندگان به کد ویزیتور مقصد ذخیره شد.',
        ),
        variant: 'success',
      });
      setOpen(false);
    } catch {
      setError(
        'نتیجه ذخیره نگاشت تأیید نشد؛ پیش از تلاش مجدد صفحه را بازخوانی کنید.',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const loadWorkspaceMembers: ComboboxLoader = async (search, offset) => {
    const response = await callAccountingConnectionNestAction({
      action: 'visitor-mappings-get',
      connectionId,
      includeMemberPage: true,
      search,
      offset,
      limit: 20,
    });
    const data = asRecord(response.data);
    const page = asRecord(data?.memberPage);

    if (!response.ok || data?.success !== true || !Array.isArray(page?.items)) {
      throw new Error('خواندن اعضای فعال فضای کاری انجام نشد.');
    }

    const options = page.items.flatMap((raw) => {
      const row = asRecord(raw);
      const id = readString(row?.id).toLowerCase();

      return id
        ? [
            {
              id,
              label: readString(row?.label) || id,
            },
          ]
        : [];
    });

    return {
      options,
      nextOffset:
        typeof page.nextOffset === 'number' ? page.nextOffset : null,
    };
  };

  const hasInvalidEntries = entries.some(
    (entry) =>
      entry.workspaceMemberId.trim() === '' ||
      parseVendorVisitorIdNumber(entry.visitorId) === null,
  );
  const parsed = parseVisitorMappingDocument(buildDocument());

  const close = () => {
    if (savingRef.current) {
      return;
    }
    setOpen(false);
  };

  const gridColumns = 'minmax(0,1.3fr) 24px minmax(0,0.9fr) 66px';

  return (
    <>
      <button
        type="button"
        data-testid="open-visitor-mapping-dialog"
        style={{
          ...styles.button,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontWeight: 600,
          minHeight: 36,
        }}
        onClick={() => {
          setLoading(true);
          setOpen(true);
        }}
      >
        <span aria-hidden="true">⚙</span>
        تنظیمات تطبیق فروشندگان (VisitorID)
      </button>

      {open ? (
        <SettingsDialog
          title="نگاشت فروشندگان به کد ویزیتور مقصد"
          size="wide"
          testId="accounting-visitor-mapping-dialog"
          busy={saving}
          onClose={close}
          footer={
            <>
              {canManage ? (
                <PrimaryButton
                  label={saving ? 'در حال ذخیره…' : 'ذخیره نگاشت فروشندگان'}
                  disabled={
                    loading ||
                    saving ||
                    !mappingRevision ||
                    !adapterVersion ||
                    hasInvalidEntries ||
                    !parsed.ok
                  }
                  onClick={() => void save()}
                />
              ) : null}
              <SecondaryButton
                label={canManage ? 'انصراف' : 'بستن'}
                disabled={saving}
                onClick={close}
              />
            </>
          }
        >
          <p style={{ ...styles.meta, margin: 0, lineHeight: 1.8 }}>
            هر عضو فعال فضای کاری (فروشنده پیش‌فاکتور) را به کد ویزیتور عددی مثبت همان نرم‌افزار حسابداری متصل کنید. پیش‌فاکتور بدون فروشنده با کد ۰ ارسال می‌شود؛ اما اگر پیش‌فاکتور فروشنده داشته باشد، بدون این نگاشت صریح متوقف می‌شود.
          </p>

          {loading ? (
            <p role="status" style={styles.meta}>
              در حال خواندن نگاشت فروشندگان…
            </p>
          ) : (
            <>
              {mappingStale ? (
                <InlineAlert title="نگاشت نیازمند بازبینی است">
                  نسخه قرارداد یا مجموعه داده این اتصال تغییر کرده است؛ نگاشت‌ها را بازبینی و دوباره ذخیره کنید.
                </InlineAlert>
              ) : null}
              {!canManage ? (
                <InlineAlert tone="info">
                  مشاهده نگاشت فروشندگان فعال است؛ ویرایش آن فقط با مجوز مدیر تنظیمات انجام می‌شود.
                </InlineAlert>
              ) : null}
              {error ? (
                <div role="alert">
                  <InlineAlert tone="danger">{error}</InlineAlert>
                </div>
              ) : null}
              {!hasInvalidEntries && !parsed.ok ? (
                <div role="alert">
                  <InlineAlert tone="danger">
                    هر فروشنده و هر کد ویزیتور در یک مقصد باید یکتا باشند.
                  </InlineAlert>
                </div>
              ) : null}

              <div style={{ display: 'grid', gap: 0 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: gridColumns,
                    gap: 8,
                    padding: '8px 0',
                    borderBottom: '1px solid var(--t-border-color-medium)',
                    fontWeight: 600,
                  }}
                >
                  <span>عضو فعال فضای کاری (فروشنده)</span>
                  <span />
                  <span>کد ویزیتور در مقصد (VisitorID)</span>
                  <span>عملیات</span>
                </div>

                {entries.map((entry, index) => {
                  const memberMeta =
                    memberMap[entry.workspaceMemberId.toLowerCase()];
                  const selectedLabel =
                    memberMeta?.label ??
                    entry.label ??
                    (entry.workspaceMemberId ? entry.workspaceMemberId : undefined);

                  return (
                    <div
                      key={entry.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: gridColumns,
                        gap: 8,
                        alignItems: 'start',
                        padding: '8px 0',
                        borderBottom: '1px solid var(--t-border-color-light)',
                      }}
                    >
                      <div>
                        <SearchableCombobox
                          label={`فروشنده ردیف ${index + 1}`}
                          value={entry.workspaceMemberId}
                          selectedLabel={selectedLabel}
                          disabled={!canManage || saving}
                          loadPage={loadWorkspaceMembers}
                          isOptionDisabled={(option) =>
                            entries.some(
                              (other) =>
                                other.id !== entry.id &&
                                other.workspaceMemberId === option.id,
                            )
                          }
                          onChange={(option) => {
                            setMemberMap((previous) => ({
                              ...previous,
                              [option.id.toLowerCase()]: {
                                id: option.id.toLowerCase(),
                                label: option.label,
                                isActive: true,
                              },
                            }));
                            setEntries((rows) =>
                              rows.map((row) =>
                                row.id === entry.id
                                  ? {
                                      ...row,
                                      workspaceMemberId:
                                        option.id.toLowerCase(),
                                      label: option.label,
                                    }
                                  : row,
                              ),
                            );
                          }}
                        />
                        {memberMeta && !memberMeta.isActive ? (
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--t-color-red10, #c92a2a)',
                            }}
                          >
                            این عضو غیرفعال شده است؛ پیش از ذخیره آن را حذف یا جایگزین کنید.
                          </span>
                        ) : null}
                      </div>

                      <span
                        aria-hidden="true"
                        style={{
                          textAlign: 'center',
                          lineHeight: '36px',
                          color: 'var(--t-font-color-secondary)',
                        }}
                      >
                        ↔
                      </span>

                      <input
                        aria-label={`کد ویزیتور ردیف ${index + 1}`}
                        value={entry.visitorId}
                        disabled={!canManage || saving}
                        dir="ltr"
                        inputMode="numeric"
                        placeholder="مثلاً 101"
                        style={{
                          boxSizing: 'border-box',
                          width: '100%',
                          height: 36,
                          padding: '0 10px',
                          font: 'inherit',
                          border: '1px solid var(--t-color-gray6)',
                          borderRadius: 5,
                          background: 'var(--t-color-gray1)',
                          color: 'var(--t-color-gray12)',
                        }}
                        onChange={(event) => {
                          const value = event.target.value;
                          setEntries((rows) =>
                            rows.map((row) =>
                              row.id === entry.id
                                ? { ...row, visitorId: value }
                                : row,
                            ),
                          );
                        }}
                      />

                      {canManage ? (
                        <SecondaryButton
                          label="حذف"
                          disabled={saving}
                          onClick={() =>
                            setEntries((rows) =>
                              rows.filter((row) => row.id !== entry.id),
                            )
                          }
                        />
                      ) : null}
                    </div>
                  );
                })}

                {entries.length === 0 ? (
                  <p style={styles.meta}>
                    هنوز هیچ فروشنده‌ای به کد ویزیتور این مقصد نگاشت نشده است.
                  </p>
                ) : null}
              </div>

              {canManage ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <SecondaryButton
                    label="+ افزودن نگاشت فروشنده"
                    disabled={saving || entries.length >= 200}
                    onClick={() =>
                      setEntries((rows) => [...rows, emptyVisitorEntry()])
                    }
                  />
                </div>
              ) : null}
            </>
          )}
        </SettingsDialog>
      ) : null}
    </>
  );
};
