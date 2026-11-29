import { useCallback, useEffect, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import { CurrencyHero } from 'src/components/financial-settings/currency-hero';
import {
  FINANCIAL_FORM_CSS,
  FINANCIAL_FORM_MEDIA_CSS,
} from 'src/components/financial-settings/form-css';
import { callQuotationCurrenciesNestAction } from 'src/components/quotation-api';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

type QuotationCurrencySettingsSectionProps = {
  alwaysOpen?: boolean;
};

type CurrencyRow = {
  recordId: string;
  code: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  accountingCode: string;
};

const readRows = (data: Record<string, unknown>): CurrencyRow[] => {
  const currencies = Array.isArray(data.currencies) ? data.currencies : [];

  return currencies.flatMap((candidate) => {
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
        isDefault: row.isDefault === true,
        isActive: row.isActive !== false,
        accountingCode:
          typeof row.accountingCode === 'string' ? row.accountingCode : '',
      },
    ];
  });
};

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

// Phase-1 IRR dossier (OpenDesign DE-035). Bootstrap is automatic — no button.
export const QuotationCurrencySettingsSection = ({
  alwaysOpen = false,
}: QuotationCurrencySettingsSectionProps) => {
  const [opened, setOpened] = useState(alwaysOpen);
  const [rows, setRows] = useState<CurrencyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingRow, setEditingRow] = useState<CurrencyRow | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const applyPayload = useCallback((data: Record<string, unknown>) => {
    setRows(readRows(data));
  }, []);

  const runAction = useCallback(
    async (
      body: Record<string, unknown>,
      successMessage: string,
    ): Promise<string | null> => {
      setBusy(true);
      setLoadError(null);

      try {
        const response = await callQuotationCurrenciesNestAction(body);
        const data = response.data;

        if (data.success !== true) {
          const message = toPersianUiMessage(
            data.message,
            'عملیات ارز ناموفق بود',
          );
          // A refused save is a business answer about the draft, not a failed
          // load: keeping it in loadError would swap the dossier (and its edit
          // control) for the retry block and strand the operator.
          toast(message, 'error', `currency-error:${String(body.action)}`);

          return message;
        }

        applyPayload(data);
        if (body.action !== 'list' && body.action !== 'bootstrap') {
          toast(successMessage, 'success', `currency-ok:${String(body.action)}`);
        }

        return null;
      } catch {
        const message = 'ارتباط با سرور برقرار نشد';
        // Same reason as above: the roster is still on screen, so a transport
        // failure on save must not replace it with the load-error block.
        toast(message, 'error', 'currency-network');

        return message;
      } finally {
        setBusy(false);
      }
    },
    [applyPayload],
  );

  const ensureCatalog = useCallback(async () => {
    setBusy(true);
    setLoadError(null);

    try {
      const listResponse = await callQuotationCurrenciesNestAction({
        action: 'list',
      });
      const listData = listResponse.data;

      if (listData.success !== true) {
        const message = toPersianUiMessage(
          listData.message,
          'عملیات ارز ناموفق بود',
        );
        setLoadError(message);
        toast(message, 'error', 'currency-error:list');

        return;
      }

      const listed = readRows(listData);

      if (listed.length > 0) {
        applyPayload(listData);

        return;
      }

      const bootResponse = await callQuotationCurrenciesNestAction({
        action: 'bootstrap',
      });
      const bootData = bootResponse.data;

      if (bootData.success !== true) {
        const message = toPersianUiMessage(
          bootData.message,
          'راه‌اندازی ارز ناموفق بود',
        );
        setLoadError(message);
        toast(message, 'error', 'currency-error:bootstrap');

        return;
      }

      applyPayload(bootData);
    } catch {
      const message = 'ارتباط با سرور برقرار نشد';
      setLoadError(message);
      toast(message, 'error', 'currency-network');
    } finally {
      setBusy(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    if (!opened) {
      return;
    }

    void ensureCatalog();
  }, [ensureCatalog, opened]);

  const openEdit = (row: CurrencyRow) => {
    setEditingRow(row);
    setDraftCode(row.accountingCode);
    setFieldError(null);
  };

  const closeEdit = () => {
    setEditingRow(null);
    setDraftCode('');
    setFieldError(null);
  };

  const onSaveCode = async () => {
    if (editingRow === null) {
      return;
    }

    setFieldError(null);
    const failure = await runAction(
      {
        action: 'save',
        recordId: editingRow.recordId,
        name: editingRow.name,
        accountingCodeText: draftCode,
        isActive: editingRow.isActive,
        isDefault: editingRow.isDefault,
      },
      'کد حسابداری ذخیره شد',
    );

    if (failure !== null) {
      setFieldError(failure);

      return;
    }

    closeEdit();
  };

  const operational = rows.find((row) => row.code === 'IRR') ?? rows[0] ?? null;

  return (
    <section className="currency-section" dir="rtl">
      <style>{CURRENCY_CSS}</style>
      {opened || alwaysOpen ? null : (
        <button
          type="button"
          className="tax-btn"
          onClick={() => setOpened(true)}
        >
          مدیریت ارزها
        </button>
      )}

      {opened ? (
        operational === null && !busy && loadError === null ? (
          <p className="currency-empty">ارز عملیاتی هنوز آماده نیست.</p>
        ) : (
          <CurrencyHero
            recordId={operational?.recordId ?? ''}
            code={operational?.code ?? 'IRR'}
            name={operational?.name ?? 'ریال ایران'}
            accountingCode={
              operational === null || operational.accountingCode.trim() === ''
                ? '—'
                : operational.accountingCode
            }
            isDefault={operational?.isDefault ?? true}
            isActive={operational?.isActive ?? true}
            loading={busy && operational === null}
            error={loadError}
            onRetry={() => {
              void ensureCatalog();
            }}
            onEditCode={() => {
              if (operational) {
                openEdit(operational);
              }
            }}
          />
        )
      ) : null}

      {editingRow === null ? null : (
        <SettingsDialog
          title={`ویرایش کد حسابداری ${editingRow.code}`}
          busy={busy}
          onClose={closeEdit}
          footer={
            <>
              <button
                type="button"
                className="tax-btn tax-btn-primary"
                disabled={busy}
                onClick={() => void onSaveCode()}
              >
                {busy ? 'در حال ذخیره…' : 'ذخیره'}
              </button>
              <button
                type="button"
                className="tax-btn"
                disabled={busy}
                onClick={closeEdit}
              >
                انصراف
              </button>
            </>
          }
        >
          <p className="currency-dialog-meta">
            {editingRow.name} · کد ارز {editingRow.code}
            {editingRow.isDefault ? ' · پیش‌فرض' : ''}
          </p>
          <div className="tax-field">
            <label htmlFor="currency-accounting-code">کد حسابداری</label>
            <input
              id="currency-accounting-code"
              aria-label={`کد حسابداری ${editingRow.code}`}
              value={draftCode}
              dir="ltr"
              maxLength={64}
              placeholder="اختیاری"
              disabled={busy}
              onChange={(event) => setDraftCode(event.target.value)}
            />
          </div>
          <p className="tax-hint">
            کد ارز (ISO) ثابت است و فقط کد حسابداری تغییر می‌کند. کد تکراری
            پذیرفته نمی‌شود و بعد از اولین ثبت در سند قفل می‌شود.
          </p>
          {fieldError === null ? null : (
            <p role="alert" className="currency-field-error">
              {fieldError}
            </p>
          )}
        </SettingsDialog>
      )}
    </section>
  );
};

const CURRENCY_CSS = `
.currency-empty, .currency-dialog-meta {
  margin: 0;
  font-size: 13px;
  color: var(--t-color-gray10);
}
.currency-field-error {
  margin: 0;
  font-size: 13px;
  color: var(--t-color-red11);
}
${FINANCIAL_FORM_CSS}
${FINANCIAL_FORM_MEDIA_CSS}
`;
