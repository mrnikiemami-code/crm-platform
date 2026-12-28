import { useId, useState } from 'react';
import { type ActiveEvent } from 'src/data/active-events';

type ActiveEventComboboxProps = {
  events: readonly ActiveEvent[];
  value: string;
  disabled: boolean;
  onChange: (eventId: string) => void;
};

const normalizeSearch = (value: string): string =>
  value.trim().toLocaleLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک');

export const ActiveEventCombobox = ({
  events,
  value,
  disabled,
  onChange,
}: ActiveEventComboboxProps) => {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const selected = events.find((event) => event.id === value);
  const filtered = events.filter((event) =>
    normalizeSearch(event.name).includes(normalizeSearch(search)),
  );

  const close = () => {
    setOpen(false);
    setSearch('');
    setActiveIndex(-1);
  };

  const choose = (event: ActiveEvent) => {
    onChange(event.id);
    close();
  };

  // The front-component host recognizes these shared combobox anchors and owns
  // popup positioning and outside dismissal across its worker boundary.
  return (
    <div className="twenty-native-searchable-combobox" dir="rtl" style={{ position: 'relative', minWidth: 0, width: '100%' }}>
      <button
        className="shared-combobox-trigger"
        role="combobox"
        aria-label="همایش"
        aria-expanded={open && !disabled}
        aria-haspopup="listbox"
        aria-controls={open && !disabled ? listId : undefined}
        type="button"
        disabled={disabled}
        onClick={() => open ? close() : setOpen(true)}
        onKeyDown={(event) => {
          if (!open && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        style={{
          boxSizing: 'border-box', display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', gap: 8, width: '100%', minHeight: 38,
          padding: '8px 12px', font: 'inherit', textAlign: 'start',
          border: '1px solid #d1d5db', borderRadius: 8, background: '#fff',
          cursor: disabled ? 'default' : 'pointer',
        }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected?.name ?? 'انتخاب همایش فعال…'}
        </span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && !disabled && (
        <div className="shared-combobox-popup" style={{
          position: 'absolute', top: 'calc(100% + 4px)', insetInlineStart: 0,
          width: '100%', zIndex: 10020, boxSizing: 'border-box', background: '#fff',
          border: '1px solid #d1d5db', borderRadius: 8,
          boxShadow: '0 6px 20px rgba(0,0,0,.16)', overflow: 'hidden',
        }}>
          <div style={{ padding: 6, borderBottom: '1px solid #e5e7eb' }}>
            <input
              className="shared-combobox-search"
              type="search"
              aria-label="جست‌وجوی همایش"
              placeholder="جست‌وجو…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setActiveIndex(-1);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  close();
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveIndex((index) => event.key === 'ArrowDown'
                    ? Math.min(filtered.length - 1, index + 1)
                    : Math.max(0, index - 1));
                } else if (event.key === 'Enter' && filtered[activeIndex]) {
                  event.preventDefault();
                  choose(filtered[activeIndex]);
                }
              }}
              style={{ boxSizing: 'border-box', width: '100%', height: 34, padding: '0 8px', font: 'inherit', border: '1px solid #d1d5db', borderRadius: 5 }}
            />
          </div>
          <div className="shared-combobox-list" id={listId} role="listbox" aria-label="همایش‌های فعال" style={{ maxHeight: 240, overflowY: 'auto', overscrollBehavior: 'contain' }}>
            {filtered.map((event, index) => (
              <button
                type="button"
                role="option"
                key={event.id}
                aria-selected={event.id === value}
                tabIndex={-1}
                onClick={() => choose(event)}
                style={{
                  display: 'flex', justifyContent: 'space-between', width: '100%',
                  padding: '8px 10px', border: 0, textAlign: 'start',
                  background: index === activeIndex || event.id === value ? '#f3f4f6' : 'transparent',
                  color: 'inherit', cursor: 'pointer', overflowWrap: 'anywhere',
                }}
              >
                <span>{event.name}</span>
                {event.id === value && <span aria-hidden="true">✓</span>}
              </button>
            ))}
            {filtered.length === 0 && <div style={{ padding: 10 }}>موردی یافت نشد.</div>}
          </div>
          <button type="button" className="shared-combobox-more" style={{ display: 'none' }} tabIndex={-1} aria-hidden="true" disabled />
          <button type="button" className="shared-combobox-dismiss" style={{ display: 'none' }} tabIndex={-1} aria-hidden="true" onClick={close} />
        </div>
      )}
    </div>
  );
};
