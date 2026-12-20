import { useCallback, useEffect, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import { InlineAlert, SecondaryButton } from 'src/components/accounting/accounting-business-ui';
import { asRecord, readString, sharedStyles as styles } from 'src/components/accounting/accounting-shared';
import { NativeSettingsBody, NativeSettingsCell, NativeSettingsHead, NativeSettingsHeader, NativeSettingsRow, NativeSettingsTable } from 'src/components/shared/native-settings-table';
import { SearchableCombobox, localComboboxLoader } from 'src/components/shared/searchable-combobox';
import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';

type PriceGroupRow = {
  groupId: string;
  customerCount: number;
  priceListId: string | null;
  priceListName: string | null;
  mappingAvailable: boolean;
};

type PriceListOption = { id: string; name: string };

const readGroups = (value: unknown): PriceGroupRow[] =>
  Array.isArray(value)
    ? value.flatMap((raw) => {
        const row = asRecord(raw);
        const groupId = readString(row?.groupId);
        if (groupId === '') return [];
        const priceListId = readString(row?.priceListId);
        const priceListName = readString(row?.priceListName);
        return [{
          groupId,
          customerCount: typeof row?.customerCount === 'number' ? row.customerCount : 0,
          priceListId: priceListId === '' ? null : priceListId,
          priceListName: priceListName === '' ? null : priceListName,
          mappingAvailable: row?.mappingAvailable !== false,
        }];
      })
    : [];

// One mapping per accounting price group on this connection. Quotations only
// suggest the mapped list; a missing mapping never blocks transfers or drafts.
export const AccountingPriceGroupMapping = ({ connectionId, canManage }: {
  connectionId: string;
  canManage: boolean;
}) => {
  const [groups, setGroups] = useState<PriceGroupRow[]>([]);
  const [priceLists, setPriceLists] = useState<PriceListOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyGroup, setBusyGroup] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await callAccountingConnectionNestAction({ action: 'price-group-mappings-get', connectionId });
      const data = asRecord(response.data);
      if (!response.ok || data?.success !== true) {
        setError(toPersianAccountingMessage(data?.code, 'خواندن گروه‌های قیمت ممکن نشد.'));
        return;
      }
      setGroups(readGroups(data.groups));
      setPriceLists(Array.isArray(data.priceLists) ? data.priceLists.flatMap((raw) => {
        const row = asRecord(raw);
        const id = readString(row?.id);
        return id === '' ? [] : [{ id, name: readString(row?.name) || id }];
      }) : []);
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => { void load(); }, [load]);

  const save = async (groupId: string, priceListId: string | null) => {
    if (!canManage || busyGroup !== null) return;
    setBusyGroup(groupId);
    setError(null);
    try {
      const response = await callAccountingConnectionNestAction({
        action: 'price-group-mappings-save', connectionId, groupId, priceListId: priceListId ?? '',
      });
      const data = asRecord(response.data);
      if (!response.ok || data?.success !== true) {
        setError(toPersianAccountingMessage(data?.code, 'ثبت فهرست قیمت گروه انجام نشد.'));
        return;
      }
      const listName = readString(data.priceListName);
      setGroups((rows) => rows.map((row) => row.groupId === groupId
        ? { ...row, priceListId, priceListName: listName === '' ? null : listName, mappingAvailable: true }
        : row));
      enqueueSnackbar({ message: priceListId === null ? 'فهرست قیمت گروه حذف شد.' : 'فهرست قیمت گروه ثبت شد.', variant: 'success' });
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setBusyGroup(null);
    }
  };

  const loadOptions = localComboboxLoader(priceLists.map((list) => ({ id: list.id, label: list.name })));

  if (groups.length === 0 && error === null) return null;

  return (
    <section data-testid="accounting-price-group-mapping" style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--t-border-color-medium)', paddingTop: 12 }}>
      <strong>تطبیق گروه قیمت مشتریان حسابداری</strong>
      <span style={styles.meta}>گروه‌های قیمت شناخته‌شده در حسابداری به فهرست قیمت CRM مرتبط می‌شوند؛ انتخاب فهرست در پیش‌فاکتور اختیاری است.</span>
      {error !== null ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {loading ? <p role="status" style={styles.meta}>در حال خواندن گروه‌ها…</p> : groups.length === 0 ? (
        <p style={styles.meta}>هنوز مشتری متصلی با گروه قیمت حسابداری وجود ندارد.</p>
      ) : (
        <NativeSettingsTable columns="minmax(90px,.7fr) minmax(80px,.5fr) minmax(200px,1.6fr) 96px" aria-label="گروه‌های قیمت مشتری" style={styles.table}>
          <NativeSettingsHead><NativeSettingsRow>
            <NativeSettingsHeader style={styles.cell}>گروه قیمت</NativeSettingsHeader>
            <NativeSettingsHeader style={styles.cell}>تعداد مشتری</NativeSettingsHeader>
            <NativeSettingsHeader style={styles.cell}>فهرست قیمت CRM</NativeSettingsHeader>
            <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
          </NativeSettingsRow></NativeSettingsHead>
          <NativeSettingsBody>{groups.map((group) => (
            <NativeSettingsRow key={group.groupId}>
              <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>{group.groupId}</NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}>{group.customerCount.toLocaleString('fa-IR')}</NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}>
                <SearchableCombobox
                  label={`فهرست قیمت گروه ${group.groupId}`}
                  value={group.priceListId ?? ''}
                  selectedLabel={group.priceListName ?? (group.priceListId !== null ? 'فهرست غیرفعال' : undefined)}
                  placeholder="انتخاب فهرست قیمت…"
                  disabled={!canManage || busyGroup !== null}
                  loadPage={loadOptions}
                  onChange={(option) => void save(group.groupId, option.id)}
                />
              </NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}>
                <SecondaryButton size="compact" label="حذف" disabled={!canManage || busyGroup !== null || group.priceListId === null}
                  onClick={() => void save(group.groupId, null)} />
              </NativeSettingsCell>
            </NativeSettingsRow>
          ))}</NativeSettingsBody>
        </NativeSettingsTable>
      )}
    </section>
  );
};
