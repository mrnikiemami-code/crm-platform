export type SalesRepresentative = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
};

export type SalesRepresentativeImportStatus =
  | 'NEW'
  | 'EXISTS'
  | 'CODE_TAKEN'
  | 'DUPLICATE_IN_FILE'
  | 'INVALID_CODE'
  | 'MISSING_NAME';

export type SalesRepresentativeImportRow = {
  rowNumber: number;
  name: string;
  codeText: string;
  code: string | null;
  status: SalesRepresentativeImportStatus;
};

export const SALES_REPRESENTATIVE_LIMIT = 2000;
const NAME_MAX_LENGTH = 120;
const MAX_ACCOUNTING_CODE = 2_147_483_647;
const NAME_HEADERS = ['نام مسئول فروش', 'نام', 'مسئول فروش', 'name', 'sales representative'];
const CODE_HEADERS = ['کد حسابداری', 'کد', 'code', 'accounting code'];

export const IMPORT_STATUS_LABELS: Record<SalesRepresentativeImportStatus, string> = {
  NEW: 'جدید',
  EXISTS: 'قبلاً ثبت شده',
  CODE_TAKEN: 'کد متعلق به نام دیگری است',
  DUPLICATE_IN_FILE: 'کد تکراری در فایل',
  INVALID_CODE: 'کد نامعتبر',
  MISSING_NAME: 'نام خالی',
};

const toAsciiDigits = (value: string): string =>
  value
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));

export const normalizeRepresentativeName = (value: string): string =>
  value.trim().replace(/\s+/g, ' ');

export const normalizeRepresentativeCode = (value: string): string | null => {
  const ascii = toAsciiDigits(value.trim()).replace(/\.0+$/, '');
  if (!/^[1-9]\d{0,9}$/.test(ascii) || Number(ascii) > MAX_ACCOUNTING_CODE) return null;
  return ascii;
};

const headerIndex = (row: string[], candidates: string[]): number =>
  row.findIndex((cell) => candidates.includes(normalizeRepresentativeName(cell).toLowerCase()));

// The first row is a header only when it names both columns; otherwise the sheet is
// read as name in the first column and code in the second.
export const readImportColumns = (rows: string[][]) => {
  const first = rows[0] ?? [];
  const nameColumn = headerIndex(first, NAME_HEADERS);
  const codeColumn = headerIndex(first, CODE_HEADERS);
  return nameColumn >= 0 && codeColumn >= 0 && nameColumn !== codeColumn
    ? { nameColumn, codeColumn, firstDataRow: 1 }
    : { nameColumn: 0, codeColumn: 1, firstDataRow: 0 };
};

export const buildSalesRepresentativeImportPreview = (
  rows: string[][],
  existing: readonly SalesRepresentative[],
): SalesRepresentativeImportRow[] => {
  const { nameColumn, codeColumn, firstDataRow } = readImportColumns(rows);
  const existingByCode = new Map(existing.map((entry) => [entry.code, entry]));
  const seenCodes = new Set<string>();
  const preview: SalesRepresentativeImportRow[] = [];

  rows.slice(firstDataRow).forEach((row, index) => {
    const name = normalizeRepresentativeName(row[nameColumn] ?? '');
    const codeText = (row[codeColumn] ?? '').trim();
    if (name === '' && codeText === '') return;
    const code = normalizeRepresentativeCode(codeText);
    const owner = code === null ? undefined : existingByCode.get(code);
    const status: SalesRepresentativeImportStatus =
      name === '' || name.length > NAME_MAX_LENGTH
        ? 'MISSING_NAME'
        : code === null
          ? 'INVALID_CODE'
          : seenCodes.has(code)
            ? 'DUPLICATE_IN_FILE'
            : owner === undefined
              ? 'NEW'
              : owner.name === name
                ? 'EXISTS'
                : 'CODE_TAKEN';
    if (code !== null) seenCodes.add(code);
    preview.push({ rowNumber: firstDataRow + index + 1, name, codeText, code, status });
  });

  return preview;
};

export const newRepresentativeId = (): string => {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
};

export const appendImportedRepresentatives = (
  existing: readonly SalesRepresentative[],
  preview: readonly SalesRepresentativeImportRow[],
  createId: () => string = newRepresentativeId,
): SalesRepresentative[] => [
  ...existing,
  ...preview
    .filter((row) => row.status === 'NEW' && row.code !== null)
    .map((row) => ({ id: createId(), name: row.name, code: row.code as string, isActive: true })),
];

export type RepresentativeDraftError = 'NAME_REQUIRED' | 'CODE_INVALID' | 'CODE_DUPLICATE';

export const REPRESENTATIVE_DRAFT_ERRORS: Record<RepresentativeDraftError, string> = {
  NAME_REQUIRED: 'نام مسئول فروش را وارد کنید.',
  CODE_INVALID: 'کد حسابداری باید عدد صحیح مثبت باشد.',
  CODE_DUPLICATE: 'این کد حسابداری برای مسئول فروش دیگری ثبت شده است.',
};

export const validateRepresentativeDraft = (
  draft: { id: string | null; name: string; codeText: string },
  existing: readonly SalesRepresentative[],
): { ok: true; name: string; code: string } | { ok: false; error: RepresentativeDraftError } => {
  const name = normalizeRepresentativeName(draft.name);
  if (name === '' || name.length > NAME_MAX_LENGTH) return { ok: false, error: 'NAME_REQUIRED' };
  const code = normalizeRepresentativeCode(draft.codeText);
  if (code === null) return { ok: false, error: 'CODE_INVALID' };
  if (existing.some((entry) => entry.code === code && entry.id !== draft.id)) {
    return { ok: false, error: 'CODE_DUPLICATE' };
  }
  return { ok: true, name, code };
};
