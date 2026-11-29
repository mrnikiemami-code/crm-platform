import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import { FINANCIAL_FORM_CSS, FINANCIAL_FORM_MEDIA_CSS } from 'src/components/financial-settings/form-css';
import { UnitLedger } from 'src/components/financial-settings/unit-ledger';
import { callQuotationUnitsNestAction } from 'src/components/quotation-api';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

export type QuotationUnitSettingsSectionHandle = {
  reload: () => void;
  openCreate: () => void;
};

type QuotationUnitSettingsSectionProps = {
  alwaysOpen?: boolean;
  onCountChange?: (count: number) => void;
  onSummaryChange?: (summary: {
    activeCount: number;
    usedCount: number;
  }) => void;
};

type UnitRow = {
  recordId: string;
  code: string;
  name: string;
  isActive: boolean;
  accountingCode: string;
  catalogItemCount: number;
};

type EditorState = {
  recordId: string | null;
  name: string;
  accountingCodeText: string;
  isActive: boolean;
};

const readRows = (data: Record<string, unknown>): UnitRow[] => {
  const units = Array.isArray(data.units) ? data.units : [];

  return units.flatMap((candidate) => {
    if (candidate === null || typeof candidate !== 'object') {
      return [];
    }

    const row = candidate as Record<string, unknown>;
    const recordId = typeof row.recordId === 'string' ? row.recordId : '';
    const code = typeof row.code === 'string' ? row.code : '';

    if (recordId === '' || code === '') {
      return [];
    }

    return [
      {
        recordId,
        code,
        name: typeof row.name === 'string' ? row.name : code,
        isActive: row.isActive !== false,
        accountingCode:
          typeof row.accountingCode === 'string' ? row.accountingCode : '',
        catalogItemCount:
          typeof row.catalogItemCount === 'number' ? row.catalogItemCount : 0,
      },
    ];
  });
};

const emptyEditor = (): EditorState => ({
  recordId: null,
  name: '',
  accountingCodeText: '',
  isActive: true,
});

const toast = (
  message: string,
  variant: 'success' | 'error' | 'warning',
  dedupeKey: string,
) => {
  if (message.trim() === '') {
    return;
  }

  void enqueueSnackbar({ message, variant, dedupeKey });
};

const SECTION_CSS = `
.unit-root { width: 100%; min-width: 0; }
${FINANCIAL_FORM_CSS}
${FINANCIAL_FORM_MEDIA_CSS}
`;

export const QuotationUnitSettingsSection = forwardRef<
  QuotationUnitSettingsSectionHandle,
  QuotationUnitSettingsSectionProps
>(({ alwaysOpen = false, onCountChange, onSummaryChange }, forwardedRef) => {
  const [opened, setOpened] = useState(alwaysOpen);
  const [rows, setRows] = useState<UnitRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowIssue, setRowIssue] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const applyPayload = useCallback((data: Record<string, unknown>) => {
    setRows(readRows(data));
  }, []);

  const unitCount = rows.length;

  useEffect(() => {
    onCountChange?.(unitCount);
  }, [onCountChange, unitCount]);

  useEffect(() => {
    onSummaryChange?.({
      activeCount: rows.filter((row) => row.isActive).length,
      usedCount: rows.filter((row) => row.catalogItemCount > 0).length,
    });
  }, [onSummaryChange, rows]);

  const runAction = useCallback(
    async (
      body: Record<string, unknown>,
      successMessage: string,
    ): Promise<boolean> => {
      setBusy(true);
      setRowIssue(null);

      try {
        const response = await callQuotationUnitsNestAction(body);
        const data = response.data;

        if (data.success !== true) {
          const message = toPersianUiMessage(
            data.message,
            'عملیات واحد ناموفق بود',
          );
          setRowIssue(message);
          toast(message, 'error', `unit-error:${String(body.action)}`);

          return false;
        }

        applyPayload(data);
        setLoadError(null);
        if (body.action !== 'list') {
          toast(successMessage, 'success', `unit-ok:${String(body.action)}`);
        }

        return true;
      } catch {
        const message = 'ارتباط با سرور برقرار نشد';
        setRowIssue(message);
        toast(message, 'error', 'unit-network');

        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyPayload],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const response = await callQuotationUnitsNestAction({ action: 'list' });
      const data = response.data;

      if (data.success !== true) {
        setLoadError(
          toPersianUiMessage(data.message, 'فهرست واحدها خوانده نشد'),
        );

        return;
      }

      applyPayload(data);
    } catch {
      setLoadError('فهرست واحدها خوانده نشد؛ دوباره تلاش کنید.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    if (opened) {
      void load();
    }
  }, [load, opened]);

  useEffect(() => {
    if (alwaysOpen) {
      setOpened(true);
    }
  }, [alwaysOpen]);

  const openCreate = () => {
    setRowIssue(null);
    setNameError(null);
    setEditor(emptyEditor());
  };

  const openEdit = (recordId: string) => {
    const row = rows.find((candidate) => candidate.recordId === recordId);
    if (!row) {
      return;
    }

    setRowIssue(null);
    setNameError(null);
    setEditor({
      recordId: row.recordId,
      name: row.name,
      accountingCodeText: row.accountingCode,
      isActive: row.isActive,
    });
  };

  const closeEditor = () => {
    setEditor(null);
    setNameError(null);
  };

  useImperativeHandle(
    forwardedRef,
    () => ({
      reload: () => {
        void load();
      },
      openCreate,
    }),
    [load],
  );

  const onSave = async () => {
    if (editor === null) {
      return;
    }

    if (editor.name.trim() === '') {
      setNameError('نام واحد را وارد کنید');

      return;
    }

    setNameError(null);

    const ok = await runAction(
      {
        action: 'save',
        recordId: editor.recordId,
        name: editor.name.trim(),
        accountingCodeText: editor.accountingCodeText,
        isActive: editor.isActive,
      },
      editor.recordId === null ? 'واحد ساخته شد' : 'واحد ذخیره شد',
    );

    if (ok) {
      closeEditor();
    }
  };

  const onToggleActive = async (recordId: string) => {
    const row = rows.find((candidate) => candidate.recordId === recordId);
    if (!row) {
      return;
    }

    if (row.isActive) {
      await runAction(
        { action: 'deactivate', recordId: row.recordId },
        'واحد غیرفعال شد',
      );

      return;
    }

    await runAction(
      {
        action: 'save',
        recordId: row.recordId,
        name: row.name,
        accountingCodeText: row.accountingCode,
        isActive: true,
      },
      'واحد فعال شد',
    );
  };

  if (!alwaysOpen && !opened) {
    return (
      <button type="button" className="tax-btn" onClick={() => setOpened(true)}>
        واحدهای اندازه‌گیری
      </button>
    );
  }

  return (
    <section className="unit-root" dir="rtl">
      <style>{SECTION_CSS}</style>
      {rowIssue === null ? null : (
        <p role="alert" className="tax-row-error" style={{ marginBottom: 12 }}>
          {rowIssue}
        </p>
      )}
      <UnitLedger
        rows={rows.map((row) => ({
          id: row.recordId,
          code: row.code,
          name: row.name,
          accountingCode: row.accountingCode,
          isActive: row.isActive,
          catalogItemCount: row.catalogItemCount,
        }))}
        loading={loading && rows.length === 0}
        error={loadError}
        onRetry={() => {
          void load();
        }}
        onCreate={openCreate}
        onEdit={openEdit}
        onToggleActive={(recordId) => {
          void onToggleActive(recordId);
        }}
      />

      {editor === null ? null : (
        <SettingsDialog
          title={editor.recordId === null ? 'واحد جدید' : 'ویرایش واحد'}
          busy={busy}
          onClose={closeEditor}
          footer={
            <>
              <button
                type="button"
                className="tax-btn tax-btn-primary"
                disabled={busy}
                onClick={() => void onSave()}
              >
                {busy
                  ? 'در حال ذخیره…'
                  : editor.recordId === null
                    ? 'ایجاد'
                    : 'ذخیره'}
              </button>
              <button
                type="button"
                className="tax-btn"
                disabled={busy}
                onClick={closeEditor}
              >
                انصراف
              </button>
            </>
          }
        >
          <div className={nameError === null ? 'tax-field' : 'tax-field is-invalid'}>
            <label htmlFor="unit-name">نام واحد</label>
            <input
              id="unit-name"
              value={editor.name}
              aria-invalid={nameError !== null}
              placeholder="مثلاً کیلوگرم"
              onChange={(event) => {
                setNameError(null);
                setEditor({ ...editor, name: event.target.value });
              }}
            />
            {nameError === null ? null : (
              <span role="alert" className="tax-field-error">
                {nameError}
              </span>
            )}
          </div>

          <div className="tax-field">
            <label htmlFor="unit-accounting-code">کد حسابداری (اختیاری)</label>
            <input
              id="unit-accounting-code"
              value={editor.accountingCodeText}
              dir="ltr"
              maxLength={64}
              placeholder="اختیاری"
              onChange={(event) =>
                setEditor({ ...editor, accountingCodeText: event.target.value })
              }
            />
          </div>

          <div className="tax-field">
            <label>وضعیت</label>
            <div className="tax-split-2">
              <button
                type="button"
                className={
                  editor.isActive ? 'tax-btn tax-btn-primary' : 'tax-btn'
                }
                aria-pressed={editor.isActive}
                onClick={() => setEditor({ ...editor, isActive: true })}
              >
                فعال
              </button>
              <button
                type="button"
                className={
                  editor.isActive ? 'tax-btn' : 'tax-btn tax-btn-primary'
                }
                aria-pressed={!editor.isActive}
                onClick={() => setEditor({ ...editor, isActive: false })}
              >
                غیرفعال
              </button>
            </div>
          </div>

          <p className="tax-hint">
            نام واحد باید یکتا باشد. کد حسابداری تکراری پذیرفته نمی‌شود و بعد از
            اولین ثبت در سند قفل می‌شود.
          </p>
        </SettingsDialog>
      )}
    </section>
  );
});

QuotationUnitSettingsSection.displayName = 'QuotationUnitSettingsSection';
