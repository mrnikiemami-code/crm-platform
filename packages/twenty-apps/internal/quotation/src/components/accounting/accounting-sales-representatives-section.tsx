import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import {
  Badge,
  EmptyState,
  InlineAlert,
  Pager,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  StateBlock,
} from 'src/components/accounting/accounting-business-ui';
import {
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import {
  NativeSettingsBody,
  NativeSettingsCell,
  NativeSettingsHead,
  NativeSettingsHeader,
  NativeSettingsRow,
  NativeSettingsTable,
} from 'src/components/shared/native-settings-table';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import {
  SpreadsheetFileField,
  type SpreadsheetFilePayload,
} from 'src/components/shared/spreadsheet-file-field';
import {
  IMPORT_STATUS_LABELS,
  REPRESENTATIVE_DRAFT_ERRORS,
  SALES_REPRESENTATIVE_LIMIT,
  appendImportedRepresentatives,
  buildSalesRepresentativeImportPreview,
  newRepresentativeId,
  validateRepresentativeDraft,
  type SalesRepresentative,
  type SalesRepresentativeImportRow,
} from 'src/domain/accounting/sales-representative-directory';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

type AccountingSalesRepresentativesSectionProps = {
  connectionId: string | null;
  canManage: boolean;
  onGoToConnections: () => void;
};

type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

const STATUS_FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'ALL', label: 'همه' },
  { id: 'ACTIVE', label: 'فعال' },
  { id: 'INACTIVE', label: 'غیرفعال' },
];

const SINGLE_LINE: CSSProperties = {
  display: 'block',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const readEntries = (value: unknown): SalesRepresentative[] =>
  Array.isArray(value)
    ? value.flatMap((raw) => {
        const row = asRecord(raw);
        const id = readString(row?.id);
        const name = readString(row?.name);
        const code = readString(row?.code);
        return id && name && code
          ? [{ id, name, code, isActive: row?.isActive !== false }]
          : [];
      })
    : [];

const toPersianDigits = (value: string): string =>
  value.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

export const AccountingSalesRepresentativesSection = ({
  connectionId,
  canManage,
  onGoToConnections,
}: AccountingSalesRepresentativesSectionProps) => {
  const [entries, setEntries] = useState<SalesRepresentative[]>([]);
  const [revision, setRevision] = useState<string | null>(null);
  const [allowedToManage, setAllowedToManage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [editor, setEditor] = useState<{
    id: string | null;
    name: string;
    codeText: string;
    error: string | null;
  } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    rows: SalesRepresentativeImportRow[];
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (connectionId === null) return;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await callAccountingConnectionNestAction({
        action: 'sales-representatives-get',
        connectionId,
      });
      if (!response.ok || response.data.success !== true) {
        setLoadError(
          toPersianUiMessage(
            readString(response.data.message),
            'خواندن فهرست مسئولان فروش انجام نشد.',
          ),
        );
        return;
      }
      setEntries(readEntries(response.data.entries));
      setRevision(readString(response.data.revision) || null);
      setAllowedToManage(response.data.canManage === true);
    } catch {
      setLoadError('ارتباط با سرور برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const manage = canManage && allowedToManage;

  const persist = async (next: SalesRepresentative[], successMessage: string) => {
    if (connectionId === null || revision === null) return false;
    setSaving(true);
    try {
      const response = await callAccountingConnectionNestAction({
        action: 'sales-representatives-save',
        connectionId,
        entries: next,
        expectedRevision: revision,
      });
      if (!response.ok || response.data.success !== true) {
        enqueueSnackbar({
          message: toPersianUiMessage(
            readString(response.data.message),
            'ذخیرهٔ مسئولان فروش انجام نشد.',
          ),
          variant: 'error',
        });
        if (response.data.code === 'SALES_REP_DIRECTORY_CHANGED') void load();
        return false;
      }
      setEntries(readEntries(response.data.entries));
      setRevision(readString(response.data.revision) || null);
      enqueueSnackbar({ message: successMessage, variant: 'success' });
      return true;
    } catch {
      enqueueSnackbar({ message: 'ارتباط با سرور برقرار نشد.', variant: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveEditor = async () => {
    if (editor === null) return;
    const checked = validateRepresentativeDraft(editor, entries);
    if (!checked.ok) {
      setEditor({ ...editor, error: REPRESENTATIVE_DRAFT_ERRORS[checked.error] });
      return;
    }
    if (editor.id === null && entries.length >= SALES_REPRESENTATIVE_LIMIT) {
      setEditor({ ...editor, error: 'سقف ۲۰۰۰ مسئول فروش پر شده است.' });
      return;
    }
    const next =
      editor.id === null
        ? [...entries, { id: newRepresentativeId(), name: checked.name, code: checked.code, isActive: true }]
        : entries.map((entry) =>
            entry.id === editor.id ? { ...entry, name: checked.name, code: checked.code } : entry,
          );
    if (await persist(next, editor.id === null ? 'مسئول فروش افزوده شد.' : 'تغییرات ذخیره شد.')) {
      setEditor(null);
    }
  };

  const toggleActive = (entry: SalesRepresentative) =>
    void persist(
      entries.map((row) => (row.id === entry.id ? { ...row, isActive: !row.isActive } : row)),
      entry.isActive ? `«${entry.name}» غیرفعال شد.` : `«${entry.name}» فعال شد.`,
    );

  const deleteRepresentative = async (entry: SalesRepresentative) => {
    if (!manage || saving) return;
    if (!await confirmAccountingAction(`مسئول فروش «${entry.name}» حذف شود؟ در صورت استفاده در پیش‌فاکتور، حذف امکان‌پذیر نیست.`)) return;
    await persist(entries.filter(row => row.id !== entry.id), 'مسئول فروش حذف شد.');
  };

  const onImportFile = (payload: SpreadsheetFilePayload) => {
    if (!payload.ok) {
      setImportPreview(null);
      setImportError(
        payload.error === 'FILE_TOO_LARGE'
          ? 'حجم فایل بیش از ۲ مگابایت است.'
          : 'فایل خوانده نشد؛ یک فایل Excel یا CSV معتبر انتخاب کنید.',
      );
      return;
    }
    const rows = buildSalesRepresentativeImportPreview(payload.rows, entries);
    setImportError(rows.length === 0 ? 'در فایل ردیفی با نام و کد پیدا نشد.' : null);
    setImportPreview({ fileName: payload.fileName, rows });
  };

  const importable = importPreview?.rows.filter((row) => row.status === 'NEW').length ?? 0;
  const confirmImport = async () => {
    if (importPreview === null || importable === 0) return;
    if (entries.length + importable > SALES_REPRESENTATIVE_LIMIT) {
      setImportError('با این فایل از سقف ۲۰۰۰ مسئول فروش عبور می‌شود.');
      return;
    }
    const next = appendImportedRepresentatives(entries, importPreview.rows);
    if (await persist(next, `${toPersianDigits(String(importable))} مسئول فروش افزوده شد.`)) {
      setImportOpen(false);
      setImportPreview(null);
    }
  };

  const visibleEntries = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return entries.filter(
      (entry) =>
        (statusFilter === 'ALL' || (statusFilter === 'ACTIVE') === entry.isActive) &&
        (needle === '' || `${entry.name} ${entry.code}`.toLocaleLowerCase().includes(needle)),
    );
  }, [entries, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(visibleEntries.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedEntries = visibleEntries.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  if (connectionId === null) {
    return (
      <InlineAlert tone="warning" title="اتصال حسابداری پیش‌فرض تعیین نشده است">
        فهرست مسئولان فروش برای هر اتصال جداگانه نگهداری می‌شود.{' '}
        <button type="button" style={styles.button} onClick={onGoToConnections}>
          رفتن به اتصال‌ها
        </button>
      </InlineAlert>
    );
  }

  return (
    <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--t-spacing-2)', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <SearchField label="جست‌وجو" value={search} placeholder="نام یا کد حسابداری" onChange={value => { setSearch(value); setPage(1); }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={statusFilter === filter.id ? 'true' : 'false'}
              style={{ ...styles.button, ...(statusFilter === filter.id ? styles.buttonPrimary : {}) }}
              onClick={() => { setStatusFilter(filter.id); setPage(1); }}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <SecondaryButton
          label="ورود از Excel"
          disabled={!manage || saving || loading}
          onClick={() => {
            setImportPreview(null);
            setImportError(null);
            setImportOpen(true);
          }}
        />
        <PrimaryButton
          label="افزودن مسئول فروش"
          disabled={!manage || saving || loading}
          onClick={() => setEditor({ id: null, name: '', codeText: '', error: null })}
        />
      </div>

      {loadError !== null ? (
        <InlineAlert tone="danger" title="خواندن فهرست انجام نشد">{loadError}</InlineAlert>
      ) : null}
      {loading && entries.length === 0 ? (
        <StateBlock state="loading" title="در حال خواندن مسئولان فروش…" description="" />
      ) : null}

      <div className="acct-table-scroll acct-catalog-grid">
        <NativeSettingsTable
          columns="minmax(180px, 2fr) minmax(110px, 1fr) 96px 240px"
          aria-label="مسئولان فروش"
          style={{ ...styles.table, minWidth: '600px' }}
        >
          <NativeSettingsHead>
            <NativeSettingsRow>
              <NativeSettingsHeader style={styles.cell}>نام مسئول فروش</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>کد حسابداری</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
            </NativeSettingsRow>
          </NativeSettingsHead>
          <NativeSettingsBody>
            {pagedEntries.map((entry) => (
              <NativeSettingsRow key={entry.id}>
                <NativeSettingsCell style={styles.cell}>
                  <span title={entry.name} style={{ ...SINGLE_LINE, fontWeight: 500 }}>{entry.name}</span>
                </NativeSettingsCell>
                <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>
                  {entry.code}
                </NativeSettingsCell>
                <NativeSettingsCell style={styles.cell}>
                  <Badge tone={entry.isActive ? 'success' : 'neutral'}>
                    {entry.isActive ? 'فعال' : 'غیرفعال'}
                  </Badge>
                </NativeSettingsCell>
                <NativeSettingsCell style={styles.cell}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, width: '100%' }}>
                    <SecondaryButton
                      size="compact"
                      label="ویرایش"
                      disabled={!manage || saving}
                      onClick={() => setEditor({ id: entry.id, name: entry.name, codeText: entry.code, error: null })}
                    />
                    <SecondaryButton
                      size="compact"
                      label={entry.isActive ? 'غیرفعال' : 'فعال'}
                      disabled={!manage || saving}
                      onClick={() => toggleActive(entry)}
                    />
                    <button type="button" style={{ ...styles.button, color: 'var(--t-color-red9, #c53030)', borderColor: 'var(--t-color-red7, #e53e3e)', padding: '2px 6px', minHeight: 24 }} disabled={!manage || saving} onClick={() => void deleteRepresentative(entry)}>حذف</button>
                  </div>
                </NativeSettingsCell>
              </NativeSettingsRow>
            ))}
          </NativeSettingsBody>
        </NativeSettingsTable>
      </div>
      {!loading && visibleEntries.length === 0 ? (
        <EmptyState
          title={entries.length === 0 ? 'هنوز مسئول فروشی ثبت نشده است' : 'موردی با این جست‌وجو پیدا نشد'}
          description={entries.length === 0 ? 'مسئولان فروش را دستی اضافه کنید یا از فایل Excel وارد کنید.' : ''}
        />
      ) : null}
      <Pager pageNumber={currentPage} totalKnown={visibleEntries.length} rowCount={pagedEntries.length}
        pageSize={pageSize} hasNextPage={currentPage < pageCount} hasPreviousPage={currentPage > 1}
        busy={saving || loading} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }}
        onNext={() => setPage(currentPage + 1)} onPrevious={() => setPage(currentPage - 1)} />

      {editor !== null ? (
        <SettingsDialog
          title={editor.id === null ? 'افزودن مسئول فروش' : 'ویرایش مسئول فروش'}
          busy={saving}
          onClose={() => setEditor(null)}
          testId="sales-representative-editor"
          footer={
            <>
              <PrimaryButton label={saving ? 'در حال ذخیره…' : 'ذخیره'} disabled={saving} onClick={() => void saveEditor()} />
              <SecondaryButton label="انصراف" disabled={saving} onClick={() => setEditor(null)} />
            </>
          }
        >
          <label style={styles.field}>
            <span style={styles.label}>نام مسئول فروش</span>
            <input
              style={styles.input}
              value={editor.name}
              onChange={(event) => setEditor({ ...editor, name: event.target.value, error: null })}
            />
          </label>
          <label style={styles.field}>
            <span style={styles.label}>کد حسابداری</span>
            <input
              style={{ ...styles.input, direction: 'ltr', textAlign: 'right' }}
              inputMode="numeric"
              value={editor.codeText}
              onChange={(event) => setEditor({ ...editor, codeText: event.target.value, error: null })}
            />
          </label>
          {editor.error !== null ? <InlineAlert tone="danger">{editor.error}</InlineAlert> : null}
        </SettingsDialog>
      ) : null}

      {importOpen ? (
        <SettingsDialog
          title="ورود مسئولان فروش از Excel"
          size="xl"
          busy={saving}
          onClose={() => setImportOpen(false)}
          testId="sales-representative-import"
          footer={
            <>
              <PrimaryButton
                label={saving ? 'در حال ذخیره…' : `افزودن ${toPersianDigits(String(importable))} مسئول فروش`}
                disabled={saving || importable === 0}
                onClick={() => void confirmImport()}
              />
              <SecondaryButton label="انصراف" disabled={saving} onClick={() => setImportOpen(false)} />
            </>
          }
        >
          <span style={styles.meta}>
            فایل باید دو ستون «نام مسئول فروش» و «کد حسابداری» داشته باشد. ردیف‌های تکراری یا نامعتبر وارد نمی‌شوند.
          </span>
          <SpreadsheetFileField
            label="انتخاب فایل Excel"
            disabled={saving}
            sample={{
              fileName: 'sales-representatives-sample.xlsx',
              headers: ['نام مسئول فروش', 'کد حسابداری'],
              exampleRows: [['مسئول فروش نمونه ۱', '101'], ['مسئول فروش نمونه ۲', '102']],
            }}
            onFile={onImportFile}
          />
          <span style={styles.meta}>اطلاعات واقعی را در کاربرگ «ورود اطلاعات» وارد کنید. کاربرگ «نمونه» فقط برای راهنماست.</span>
          {importError !== null ? <InlineAlert tone="danger">{importError}</InlineAlert> : null}
          {importPreview !== null && importPreview.rows.length > 0 ? (
            <>
              <span style={styles.meta} data-testid="sales-representative-import-summary">
                {importPreview.fileName}: {toPersianDigits(String(importPreview.rows.length))} ردیف،{' '}
                {toPersianDigits(String(importable))} ردیف جدید
              </span>
              <div style={{ maxHeight: 320, overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={styles.cell}>ردیف</th>
                      <th style={styles.cell}>نام مسئول فروش</th>
                      <th style={styles.cell}>کد حسابداری</th>
                      <th style={styles.cell}>نتیجه</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPreview.rows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td style={styles.cell}>{toPersianDigits(String(row.rowNumber))}</td>
                        <td style={styles.cell}>{row.name || '—'}</td>
                        <td style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>{row.codeText || '—'}</td>
                        <td style={styles.cell}>
                          <Badge tone={row.status === 'NEW' ? 'success' : row.status === 'EXISTS' ? 'neutral' : 'danger'}>
                            {IMPORT_STATUS_LABELS[row.status]}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </SettingsDialog>
      ) : null}
    </div>
  );
};
