import { useCallback, useEffect, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import { callQuotationIssuerProfileNestAction } from 'src/components/quotation-api';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

export type IssuerLegalProfileFormState = {
  legalName: string;
  nationalId: string;
  economicCode: string;
  address: string;
  phone: string;
};

const EMPTY_PROFILE: IssuerLegalProfileFormState = {
  legalName: '',
  nationalId: '',
  economicCode: '',
  address: '',
  phone: '',
};

const readProfile = (value: unknown): IssuerLegalProfileFormState => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { ...EMPTY_PROFILE };
  }

  const record = value as Record<string, unknown>;

  return {
    legalName: typeof record.legalName === 'string' ? record.legalName : '',
    nationalId: typeof record.nationalId === 'string' ? record.nationalId : '',
    economicCode:
      typeof record.economicCode === 'string' ? record.economicCode : '',
    address: typeof record.address === 'string' ? record.address : '',
    phone: typeof record.phone === 'string' ? record.phone : '',
  };
};

const sameProfile = (
  left: IssuerLegalProfileFormState,
  right: IssuerLegalProfileFormState,
): boolean =>
  left.legalName === right.legalName &&
  left.nationalId === right.nationalId &&
  left.economicCode === right.economicCode &&
  left.address === right.address &&
  left.phone === right.phone;

export type IssuerProfileSettingsSectionProps = {
  onStatusChange?: (status: { configured: boolean; complete: boolean }) => void;
};

export const IssuerProfileSettingsSection = ({
  onStatusChange,
}: IssuerProfileSettingsSectionProps) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<IssuerLegalProfileFormState>({
    ...EMPTY_PROFILE,
  });
  const [draft, setDraft] = useState<IssuerLegalProfileFormState>({
    ...EMPTY_PROFILE,
  });

  const reportStatus = useCallback(
    (profile: IssuerLegalProfileFormState) => {
      const configured = profile.legalName.trim() !== '';
      const complete =
        configured &&
        profile.nationalId.trim() !== '' &&
        profile.economicCode.trim() !== '' &&
        profile.phone.trim() !== '' &&
        profile.address.trim() !== '';

      onStatusChange?.({ configured, complete });
    },
    [onStatusChange],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setFormError(null);

    try {
      const response = await callQuotationIssuerProfileNestAction({
        action: 'get',
      });
      const data = response.data;

      if (!response.ok || data.success !== true) {
        setLoadError(
          toPersianUiMessage(
            data.message,
            'خواندن مشخصات حقوقی صادرکننده انجام نشد.',
          ),
        );
        return;
      }

      const nextProfile = readProfile(data.profile);

      setCanManage(data.canManage === true);
      setBaseline(nextProfile);
      setDraft(nextProfile);
      reportStatus(nextProfile);
    } catch {
      setLoadError('ارتباط با سرور برای خواندن مشخصات صادرکننده برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, [reportStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (nextDraft: IssuerLegalProfileFormState) => {
    if (!canManage || saving) {
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      const response = await callQuotationIssuerProfileNestAction({
        action: 'save',
        issuerProfile: nextDraft,
      });
      const data = response.data;

      if (!response.ok || data.success !== true) {
        const message = toPersianUiMessage(
          data.message,
          'ذخیره مشخصات حقوقی صادرکننده ناموفق بود.',
        );
        setFormError(message);
        void enqueueSnackbar({
          message,
          variant: 'error',
          dedupeKey: `issuer-profile-error:${message}`,
        });
        return;
      }

      const persisted = readProfile(data.profile);

      setBaseline(persisted);
      setDraft(persisted);
      reportStatus(persisted);
      const okMessage = toPersianUiMessage(
        data.message,
        'مشخصات حقوقی صادرکننده ذخیره شد.',
      );
      void enqueueSnackbar({
        message: okMessage,
        variant: 'success',
        dedupeKey: `issuer-profile-ok:${okMessage}`,
      });
    } catch {
      setFormError('ارتباط با سرور برقرار نشد.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p role="status" className="tax-hint" style={{ padding: 16 }}>
        در حال خواندن مشخصات حقوقی صادرکننده…
      </p>
    );
  }

  if (loadError !== null) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p role="alert" className="tax-row-error">
          {loadError}
        </p>
        <div>
          <button
            type="button"
            className="tax-btn"
            onClick={() => void load()}
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  const isEmpty = baseline.legalName.trim() === '';
  const isDirty = !sameProfile(draft, baseline);

  return (
    <div
      data-testid="issuer-legal-profile-section"
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div
        role="status"
        className={isEmpty ? 'tax-row-notice' : 'tax-computed'}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span>
          {isEmpty
            ? 'نمایه حقوقی صادرکننده هنوز تنظیم نشده است. ذخیره پیش‌نویس بدون آن مجاز است، اما صدور قطعی پیش‌فاکتور نیاز به ثبت نام قانونی صادرکننده دارد.'
            : `نمایه حقوقی فعال: ${baseline.legalName}`}
        </span>
        <strong>{isEmpty ? 'تنظیم‌نشده' : 'ثبت‌شده در فضای کاری'}</strong>
      </div>

      {!canManage ? (
        <p role="status" className="tax-row-notice">
          مشاهده مشخصات صادرکننده برای همه اعضای فضای کاری آزاد است، اما ویرایش آن فقط برای مدیر تنظیمات فضای کاری مجاز است.
        </p>
      ) : null}

      {formError !== null ? (
        <p role="alert" className="tax-row-error">
          {formError}
        </p>
      ) : null}

      <div className="tax-field">
        <label htmlFor="issuer-legal-name">نام قانونی صادرکننده (فروشنده)</label>
        <input
          id="issuer-legal-name"
          value={draft.legalName}
          disabled={!canManage || saving}
          maxLength={200}
          placeholder="مثلاً شرکت بازرگانی نمونه (سهامی خاص)"
          onChange={(event) =>
            setDraft({ ...draft, legalName: event.target.value })
          }
        />
      </div>

      <div className="tax-split-2">
        <div className="tax-field">
          <label htmlFor="issuer-national-id">شناسه ملی / کد ملی</label>
          <input
            id="issuer-national-id"
            value={draft.nationalId}
            disabled={!canManage || saving}
            dir="ltr"
            inputMode="numeric"
            maxLength={14}
            placeholder="10101234567"
            onChange={(event) =>
              setDraft({ ...draft, nationalId: event.target.value })
            }
          />
        </div>
        <div className="tax-field">
          <label htmlFor="issuer-economic-code">کد اقتصادی</label>
          <input
            id="issuer-economic-code"
            value={draft.economicCode}
            disabled={!canManage || saving}
            dir="ltr"
            inputMode="numeric"
            maxLength={16}
            placeholder="411123456789"
            onChange={(event) =>
              setDraft({ ...draft, economicCode: event.target.value })
            }
          />
        </div>
      </div>

      <div className="tax-split-2">
        <div className="tax-field">
          <label htmlFor="issuer-phone">تلفن تماس صادرکننده</label>
          <input
            id="issuer-phone"
            value={draft.phone}
            disabled={!canManage || saving}
            dir="ltr"
            maxLength={32}
            placeholder="021-88001122"
            onChange={(event) =>
              setDraft({ ...draft, phone: event.target.value })
            }
          />
        </div>
        <div className="tax-field">
          <label htmlFor="issuer-address">نشانی قانونی صادرکننده</label>
          <input
            id="issuer-address"
            value={draft.address}
            disabled={!canManage || saving}
            maxLength={500}
            placeholder="تهران، خیابان..."
            onChange={(event) =>
              setDraft({ ...draft, address: event.target.value })
            }
          />
        </div>
      </div>

      {canManage ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginTop: 4,
          }}
        >
          <button
            type="button"
            className="tax-btn tax-btn-primary"
            disabled={saving || !isDirty}
            onClick={() => void save(draft)}
          >
            {saving ? 'در حال ذخیره…' : 'ذخیره مشخصات صادرکننده'}
          </button>
          {isDirty ? (
            <button
              type="button"
              className="tax-btn"
              disabled={saving}
              onClick={() => {
                setFormError(null);
                setDraft(baseline);
              }}
            >
              بازگردانی تغییرات
            </button>
          ) : null}
          {!isEmpty ? (
            <button
              type="button"
              className="tax-btn"
              disabled={saving}
              onClick={() => void save({ ...EMPTY_PROFILE })}
            >
              پاک کردن نمایه صادرکننده
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
