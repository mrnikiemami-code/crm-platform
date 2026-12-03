import { forwardRef, useId, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import { IconCalendar } from 'twenty-ui/icon';
import { DatePicker } from '@/ui/input/components/internal/date/components/DatePicker';
import { useDateTimeFormat } from '@/localization/hooks/useDateTimeFormat';
import { DateFormat } from '@/localization/constants/DateFormat';
import { formatJalaliDateInputString } from '@/localization/utils/jalali/formatJalaliDateInputString';
import { formatDigitsAsPersian } from '@/localization/utils/jalali/formatDigitsAsPersian';

type Props = {
  title?: string;
  'aria-label'?: string;
  onClick?: (event: unknown) => void;
};

const parseValue = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try { return Temporal.PlainDate.from(value).toString(); } catch { return null; }
};

export const NativeQuotationDateField = forwardRef<HTMLDivElement, Props>((props, ref) => {
  const { calendar } = useDateTimeFormat();
  const instanceId = useId();
  let config: { value?: unknown; disabled?: boolean } = {};
  try { config = JSON.parse(props.title ?? '{}') ?? {}; } catch {}
  const initial = parseValue(config.value);
  const [selected, setSelected] = useState(initial);
  const [anchor, setAnchor] = useState(initial);
  const [open, setOpen] = useState(false);
  const label = props['aria-label'] ?? 'تاریخ';
  const display = selected === null ? 'انتخاب تاریخ…' : calendar === 'persian'
    ? formatDigitsAsPersian(formatJalaliDateInputString({ isoPlainDate: selected, dateFormat: DateFormat.YEAR_FIRST }))
    : selected;
  const commit = (next: string | null) => {
    if (config.disabled) return;
    if (next !== null && parseValue(next) === null) return;
    setSelected(next);
    setAnchor(next);
    setOpen(false);
    props.onClick?.({ type: 'click', target: { value: next ?? '' } });
  };
  return (
    <div ref={ref} className="qd-native-date" style={{ minWidth: 0 }}>
      <button type="button" aria-label={label} aria-expanded={open} disabled={config.disabled}
        onClick={() => { setAnchor(selected); setOpen((value) => !value); }}
        style={{
          width: '100%', boxSizing: 'border-box', minHeight: 'var(--qd-control-height, 36px)',
          border: '1px solid var(--qd-border, #d0d0d0)', borderRadius: 6,
          background: 'var(--qd-surface, white)', color: 'var(--qd-text, #202832)',
          fontFamily: 'inherit', fontSize: 13, padding: '6px 9px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        }}>
        <span dir={selected === null ? undefined : 'ltr'}>{display}</span>
        <IconCalendar size={16} />
      </button>
      {open && !config.disabled && (
        <div style={{ marginBlockStart: 4, maxWidth: '100%', overflowX: 'auto' }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); }
          }}>
          <DatePicker instanceId={instanceId} plainDateString={anchor}
            hideHeaderInput
            onChange={setAnchor}
            onClose={commit}
            onClear={() => commit(null)} />
        </div>
      )}
    </div>
  );
});
