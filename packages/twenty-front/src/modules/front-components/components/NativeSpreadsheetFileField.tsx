import { forwardRef, useRef, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { read, utils, writeFile } from 'xlsx-ugnis';

import { mapWorkbook } from '@/spreadsheet-import/utils/mapWorkbook';
import { readFileAsync } from '@/spreadsheet-import/utils/readFilesAsync';

type Props = {
  title?: string;
  'aria-label'?: string;
  onClick?: (event: unknown) => void;
};

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2001;

// The guest worker cannot read a File: the host owns the picker, parses the first
// sheet and forwards plain cell text. Validation stays with the guest and the server.
export const NativeSpreadsheetFileField = forwardRef<HTMLDivElement, Props>(
  (props, ref) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [downloadError, setDownloadError] = useState(false);
    let config: {
      disabled?: boolean;
      label?: string;
      sample?: { fileName: string; headers: string[]; exampleRows: string[][] };
    } = {};
    try {
      config = JSON.parse(props.title ?? '{}') ?? {};
    } catch {
      config = {};
    }
    const emit = (payload: Record<string, unknown>) =>
      props.onClick?.({
        type: 'click',
        target: { value: JSON.stringify(payload) },
      });

    const onFile = async (file: File) => {
      if (file.size > MAX_FILE_BYTES) {
        emit({ error: 'FILE_TOO_LARGE', fileName: file.name });
        return;
      }
      setBusy(true);
      try {
        const workbook = read(await readFileAsync(file), {
          codepage: 65001,
          raw: false,
          dense: true,
        });
        const rows = mapWorkbook(workbook)
          .slice(0, MAX_ROWS)
          .map((row) =>
            (Array.isArray(row) ? row : []).map((cell) =>
              cell === null || cell === undefined ? '' : String(cell),
            ),
          );
        emit({ fileName: file.name, rows });
      } catch {
        emit({ error: 'FILE_UNREADABLE', fileName: file.name });
      } finally {
        setBusy(false);
      }
    };

    const downloadSample = () => {
      const sample = config.sample;
      if (!sample) return;
      setDownloadError(false);
      try {
        const workbook = utils.book_new();
        utils.book_append_sheet(workbook, utils.aoa_to_sheet([sample.headers]), 'ورود اطلاعات');
        utils.book_append_sheet(
          workbook,
          utils.aoa_to_sheet([sample.headers, ...sample.exampleRows]),
          'نمونه',
        );
        writeFile(workbook, sample.fileName);
      } catch {
        setDownloadError(true);
      }
    };
    const buttonStyle = {
      minHeight: 32,
      padding: '0 12px',
      borderRadius: 6,
      border: `1px solid ${themeCssVariables.border.color.medium}`,
      background: themeCssVariables.background.primary,
      color: themeCssVariables.font.color.primary,
      fontFamily: 'inherit',
      fontSize: 13,
      cursor: config.disabled === true || busy ? 'default' : 'pointer',
    };

    return (
      <div ref={ref} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          style={{ display: 'none' }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void onFile(file);
          }}
        />
        <button
          type="button"
          aria-label={props['aria-label'] ?? config.label ?? 'انتخاب فایل'}
          disabled={config.disabled === true || busy}
          onClick={() => inputRef.current?.click()}
          style={buttonStyle}
        >
          {busy ? 'در حال خواندن فایل…' : (config.label ?? 'انتخاب فایل')}
        </button>
        {config.sample ? (
          <button
            type="button"
            disabled={config.disabled === true || busy}
            onClick={downloadSample}
            style={buttonStyle}
          >
            دانلود نمونه Excel
          </button>
        ) : null}
        {downloadError ? <span role="alert">دانلود نمونه انجام نشد. دوباره تلاش کنید.</span> : null}
      </div>
    );
  },
);
