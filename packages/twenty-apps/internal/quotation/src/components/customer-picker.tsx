import {
  type CSSProperties,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { SEARCH_CUSTOMERS_ROUTE, callAppRoute } from 'src/components/quotation-api';

// The customer of a quotation is a real CRM record, so the form asks the server
// for real records. Nothing here invents an id or a name: the operator picks a
// row, and the id it carries is the id the save posts.

export type CustomerSelection = {
  id: string;
  label: string;
};

type PickerRow = CustomerSelection & { detail: string | null };

type CustomerPickerProps = {
  customerType: 'PERSON' | 'COMPANY';
  selected: CustomerSelection | null;
  onSelect: (selection: CustomerSelection) => void;
  disabled?: boolean;
  // Visible label for the field (حقیقی / حقوقی). Defaults keep older callers working.
  fieldLabel?: string;
};

const DEBOUNCE_MS = 300;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readRows = (payload: Record<string, unknown>): PickerRow[] => {
  const rows = payload.rows;

  if (!Array.isArray(rows)) {
    return [];
  }

  return rows.flatMap((row) => {
    const record = asRecord(row);
    const id = typeof record?.id === 'string' ? record.id : '';
    const label = typeof record?.label === 'string' ? record.label : '';

    if (id === '' || label === '') {
      return [];
    }

    return [
      {
        id,
        label,
        detail:
          typeof record?.detail === 'string' && record.detail.trim() !== ''
            ? record.detail
            : null,
      },
    ];
  });
};

export const CustomerPicker = ({
  customerType,
  selected,
  onSelect,
  disabled = false,
  fieldLabel,
}: CustomerPickerProps) => {
  const listboxId = useId();
  const requestSerial = useRef(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [rows, setRows] = useState<PickerRow[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(handle);
  }, [query]);

  // Switching the customer side throws away a search that belonged to the other
  // object type; the selection itself is the parent's, since only it can clear it.
  useEffect(() => {
    setQuery('');
    setDebouncedQuery('');
    setRows([]);
    setHasNextPage(false);
    setEndCursor(null);
    setError(null);
    setOpen(false);
  }, [customerType]);

  const load = async ({
    search,
    afterCursor,
    append,
  }: {
    search: string;
    afterCursor: string | null;
    append: boolean;
  }) => {
    const serial = ++requestSerial.current;

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
    }

    try {
      const response = await callAppRoute(SEARCH_CUSTOMERS_ROUTE, {
        customerType,
        search,
        afterCursor,
      });

      if (serial !== requestSerial.current) {
        return;
      }

      if (!response.ok || response.data.success === false) {
        setError(
          typeof response.data.message === 'string'
            ? response.data.message
            : 'بارگذاری فهرست مشتریان انجام نشد',
        );
        if (!append) {
          setRows([]);
          setHasNextPage(false);
          setEndCursor(null);
        }
        return;
      }

      const nextRows = readRows(response.data);
      const nextCursor =
        typeof response.data.endCursor === 'string' &&
        response.data.endCursor.trim() !== ''
          ? response.data.endCursor
          : null;

      setRows((current) => (append ? [...current, ...nextRows] : nextRows));
      setHasNextPage(response.data.hasNextPage === true);
      setEndCursor(nextCursor);
      setError(null);
    } catch {
      if (serial !== requestSerial.current) {
        return;
      }

      setError('ارتباط با سرور برقرار نشد');
      if (!append) {
        setRows([]);
        setHasNextPage(false);
        setEndCursor(null);
      }
    } finally {
      if (serial === requestSerial.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    void load({
      search: debouncedQuery,
      afterCursor: null,
      append: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on open/search/type
  }, [open, debouncedQuery, customerType]);

  const choose = (row: PickerRow) => {
    onSelect({ id: row.id, label: row.label });
    setOpen(false);
    setQuery('');
  };

  const noun =
    fieldLabel ??
    (customerType === 'PERSON' ? 'شخص حقیقی' : 'شخص حقوقی / شرکت');

  const placeholder =
    customerType === 'PERSON'
      ? 'جست‌وجوی نام یا ایمیل…'
      : 'جست‌وجوی نام شرکت…';

  const emptyMessage =
    debouncedQuery === ''
      ? `مشتری ${noun} در این صفحه یافت نشد`
      : 'موردی یافت نشد';

  return (
    <div style={styles.root} className="qd-customer-picker">
      <button
        type="button"
        className="qd-customer-trigger"
        style={{
          ...styles.selectionRow,
          opacity: disabled ? 0.55 : 1,
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={selected === null ? `انتخاب مشتری ${noun}` : `تغییر مشتری ${noun}: ${selected.label}`}
        title={selected?.label}
      >
        <span style={styles.selectionLabel}>
          {selected === null ? `انتخاب مشتری ${noun}…` : selected.label}
        </span>
        <span style={styles.changeIndicator} aria-hidden="true">
          {selected === null ? '' : 'تغییر '}{open ? '▴' : '▾'}
        </span>
      </button>

      {open ? (
        <div style={styles.panel}>
          <input
            style={styles.search}
            value={query}
            placeholder={placeholder}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
          />
          <div id={listboxId} role="listbox" style={styles.list}>
            {loading ? <div style={styles.state}>در حال بارگذاری…</div> : null}
            {!loading && error !== null ? (
              <div style={styles.state}>
                <div style={styles.error}>{error}</div>
                <button
                  type="button"
                  style={styles.retry}
                  onClick={() =>
                    void load({
                      search: debouncedQuery,
                      afterCursor: null,
                      append: false,
                    })
                  }
                >
                  تلاش دوباره
                </button>
              </div>
            ) : null}
            {!loading && error === null && rows.length === 0 ? (
              <div style={styles.state}>{emptyMessage}</div>
            ) : null}
            {!loading &&
              error === null &&
              rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  role="option"
                  aria-selected={selected?.id === row.id}
                  style={{
                    ...styles.option,
                    background:
                      selected?.id === row.id ? '#eef4ff' : 'transparent',
                  }}
                  onClick={() => choose(row)}
                >
                  <strong style={styles.optionTitle}>{row.label}</strong>
                  {row.detail === null ? null : (
                    <span style={styles.optionMeta}>{row.detail}</span>
                  )}
                </button>
              ))}
            {!loading && error === null && hasNextPage ? (
              <button
                type="button"
                style={styles.loadMore}
                disabled={loadingMore || endCursor === null}
                onClick={() =>
                  void load({
                    search: debouncedQuery,
                    afterCursor: endCursor,
                    append: true,
                  })
                }
              >
                {loadingMore ? 'در حال دریافت…' : 'نمایش موارد بیشتر'}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  selectionRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    boxSizing: 'border-box',
    height: 'var(--qd-control-height, 36px)',
    padding: '0 9px',
    borderRadius: 6,
    border: '1px solid var(--qd-border, #d0d0d0)',
    background: 'var(--qd-surface, #fff)',
    minWidth: 0,
    fontFamily: 'inherit',
    fontSize: 13,
    textAlign: 'start',
  },
  selectionLabel: {
    fontSize: 'inherit',
    color: 'var(--qd-text, #1a1a1a)',
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
  },
  changeIndicator: {
    flexShrink: 0,
    color: 'var(--qd-muted, #566273)',
    fontSize: 12,
    fontWeight: 500,
    whiteSpace: 'nowrap',
  },
  panel: {
    border: '1px solid #d8d8d8',
    borderRadius: 10,
    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
    display: 'flex',
    flexDirection: 'column',
    maxHeight: 280,
    overflow: 'hidden',
    background: '#fff',
  },
  search: {
    width: '100%',
    boxSizing: 'border-box',
    border: 0,
    borderBottom: '1px solid #eee',
    padding: '10px 12px',
    fontSize: 14,
    outline: 'none',
  },
  list: {
    overflowY: 'auto',
    maxHeight: 220,
    display: 'flex',
    flexDirection: 'column',
  },
  option: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 2,
    padding: '10px 12px',
    border: 0,
    borderBottom: '1px solid #f2f2f2',
    cursor: 'pointer',
    textAlign: 'right',
    minHeight: 44,
  },
  optionTitle: { fontSize: 13, fontWeight: 600, color: '#1a1a1a' },
  optionMeta: { fontSize: 11, color: '#666' },
  state: {
    padding: '12px',
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
  error: { color: '#b42318', marginBottom: 8 },
  retry: {
    border: '1px solid #ddd',
    background: '#f7f7f7',
    borderRadius: 6,
    padding: '6px 10px',
    cursor: 'pointer',
    fontSize: 12,
    minHeight: 36,
  },
  loadMore: {
    border: 0,
    borderTop: '1px solid #eee',
    background: '#f8fafc',
    padding: '10px 12px',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    color: '#2563eb',
    minHeight: 40,
  },
};
