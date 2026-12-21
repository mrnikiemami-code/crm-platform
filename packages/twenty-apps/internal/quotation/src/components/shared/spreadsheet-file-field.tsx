export type SpreadsheetFilePayload =
  | { ok: true; fileName: string; rows: string[][] }
  | { ok: false; error: 'FILE_TOO_LARGE' | 'FILE_UNREADABLE' };

type SpreadsheetSample = {
  fileName: string;
  headers: string[];
  exampleRows: string[][];
};

type SpreadsheetFileFieldProps = {
  label: string;
  disabled?: boolean;
  sample?: SpreadsheetSample;
  onFile: (payload: SpreadsheetFilePayload) => void;
};

const readPayload = (value: unknown): SpreadsheetFilePayload | null => {
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (parsed.error === 'FILE_TOO_LARGE' || parsed.error === 'FILE_UNREADABLE') {
      return { ok: false, error: parsed.error };
    }
    if (!Array.isArray(parsed.rows)) return null;
    return {
      ok: true,
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : '',
      rows: parsed.rows.map((row) =>
        Array.isArray(row) ? row.map((cell) => (typeof cell === 'string' ? cell : String(cell ?? ''))) : [],
      ),
    };
  } catch {
    return null;
  }
};

// The host renders the real file picker and parses the sheet; a front component
// cannot read a File across the worker boundary.
export const SpreadsheetFileField = ({ label, disabled = false, sample, onFile }: SpreadsheetFileFieldProps) => (
  <div
    key={JSON.stringify([label, disabled, sample])}
    className="twenty-native-spreadsheet-file"
    title={JSON.stringify({ label, disabled, sample })}
    aria-label={label}
    onClick={(event) => {
      const payload = readPayload((event.target as unknown as { value?: unknown }).value);
      if (payload !== null) onFile(payload);
    }}
  />
);
