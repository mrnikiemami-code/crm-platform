import { createHash } from 'node:crypto';

export type VisitorMappingEntry = {
  id: string;
  workspaceMemberId: string;
  visitorId: string;
  label: string | null;
};

export type VisitorMappingDocument = {
  connectionId: string | null;
  datasetBindingId: string | null;
  adapterVersion: string | null;
  entries: VisitorMappingEntry[];
  updatedAt: string | null;
};

export const EMPTY_VISITOR_MAPPING_DOCUMENT: VisitorMappingDocument = {
  connectionId: null,
  datasetBindingId: null,
  adapterVersion: null,
  entries: [],
  updatedAt: null,
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_VISITOR_ID_INT32 = 2_147_483_647;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export const normalizeDigitsToAscii = (value: string): string =>
  value
    .replace(/[\u06F0-\u06F9]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0),
    )
    .replace(/[\u0660-\u0669]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x0660),
    );

export const isValidVendorVisitorIdText = (value: string): boolean => {
  const normalized = normalizeDigitsToAscii(value.trim());

  if (!/^[1-9]\d{0,9}$/.test(normalized)) {
    return false;
  }

  return Number(normalized) <= MAX_VISITOR_ID_INT32;
};

export type ParseVisitorMappingOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string };

const refused = <T>(
  code: string,
  message: string,
): ParseVisitorMappingOutcome<T> => ({
  ok: false,
  code,
  message,
});

const accepted = <T>(value: T): ParseVisitorMappingOutcome<T> => ({
  ok: true,
  value,
});

export const parseVisitorMappingDocument = (
  value: unknown,
): ParseVisitorMappingOutcome<VisitorMappingDocument> => {
  if (value === null || value === undefined) {
    return accepted({ ...EMPTY_VISITOR_MAPPING_DOCUMENT });
  }

  const raw = asRecord(value);

  if (raw === null) {
    return refused(
      'SELLER_MAPPING_INVALID',
      'سند نگاشت فروشندگان به ویزیتور نامعتبر است.',
    );
  }

  const entriesRaw = raw.entries;

  if (!Array.isArray(entriesRaw)) {
    return refused(
      'SELLER_MAPPING_INVALID',
      'فهرست نگاشت فروشندگان نامعتبر است.',
    );
  }

  if (entriesRaw.length > 200) {
    return refused(
      'SELLER_MAPPING_TOO_LARGE',
      'تعداد نگاشت فروشندگان بیش از حد مجاز است.',
    );
  }

  const connectionIdRaw = readString(raw.connectionId);

  if (connectionIdRaw !== '' && !UUID_PATTERN.test(connectionIdRaw)) {
    return refused(
      'SELLER_MAPPING_INVALID',
      'شناسه اتصال مقصد نگاشت فروشندگان نامعتبر است.',
    );
  }

  const entries: VisitorMappingEntry[] = [];
  const seenMembers = new Set<string>();
  const seenVisitors = new Set<string>();

  for (const row of entriesRaw) {
    const record = asRecord(row);

    if (record === null) {
      return refused(
        'SELLER_MAPPING_INVALID',
        'ردیف نگاشت فروشنده به ویزیتور نامعتبر است.',
      );
    }

    const id = readString(record.id);
    const workspaceMemberId = readString(
      record.workspaceMemberId,
    ).toLowerCase();
    const visitorIdRaw = normalizeDigitsToAscii(readString(record.visitorId));
    const labelRaw = readString(record.label);

    if (!UUID_PATTERN.test(id)) {
      return refused(
        'SELLER_MAPPING_ID_INVALID',
        'شناسه ردیف نگاشت فروشنده معتبر نیست.',
      );
    }

    if (!UUID_PATTERN.test(workspaceMemberId)) {
      return refused(
        'SELLER_MEMBER_INVALID',
        'عضو فضای کاری (فروشنده) انتخاب‌شده معتبر نیست.',
      );
    }

    if (!isValidVendorVisitorIdText(visitorIdRaw)) {
      return refused(
        'SELLER_VISITOR_ID_INVALID',
        'کد ویزیتور مقصد باید عدد صحیح مثبت معتبر (۱ تا ۲۱۴۷۴۸۳۶۴۷) باشد؛ صفر مجاز نیست.',
      );
    }

    if (seenMembers.has(workspaceMemberId)) {
      return refused(
        'SELLER_MAPPING_AMBIGUOUS',
        'هر فروشنده فقط می‌تواند یک کد ویزیتور در این مقصد داشته باشد.',
      );
    }

    if (seenVisitors.has(visitorIdRaw)) {
      return refused(
        'SELLER_MAPPING_AMBIGUOUS',
        'یک کد ویزیتور نمی‌تواند هم‌زمان به چند فروشنده نگاشت شود.',
      );
    }

    seenMembers.add(workspaceMemberId);
    seenVisitors.add(visitorIdRaw);

    entries.push({
      id,
      workspaceMemberId,
      visitorId: visitorIdRaw,
      label: labelRaw === '' ? null : labelRaw.slice(0, 200),
    });
  }

  return accepted({
    connectionId: connectionIdRaw === '' ? null : connectionIdRaw.toLowerCase(),
    datasetBindingId: readString(raw.datasetBindingId) || null,
    adapterVersion: readString(raw.adapterVersion) || null,
    entries,
    updatedAt: readString(raw.updatedAt) || null,
  });
};

export const readVisitorMappingFromFinancialSettings = (
  financialSettings: unknown,
): unknown => asRecord(financialSettings)?.visitorMappings ?? null;

export const mergeFinancialSettingsWithVisitorMapping = (
  financial: Record<string, unknown>,
  existingFinancialSettings: unknown,
  nextDocument?: VisitorMappingDocument | null,
): Record<string, unknown> => {
  const existing = asRecord(existingFinancialSettings) ?? {};
  const preserved =
    nextDocument === undefined
      ? (existing.visitorMappings ?? null)
      : nextDocument;

  if (preserved === null || preserved === undefined) {
    const { visitorMappings: _dropped, ...rest } = {
      ...existing,
      ...financial,
    };

    return rest;
  }

  return {
    ...existing,
    ...financial,
    visitorMappings: preserved,
  };
};

export type VisitorConnectionBinding = {
  connectionId: string;
  adapterVersion: string | null;
  datasetBindingId: string | null;
};

export const isVisitorMappingCrossDestination = (
  document: VisitorMappingDocument,
  connectionId: string,
): boolean => {
  if (document.entries.length === 0 || document.connectionId === null) {
    return false;
  }

  return (
    document.connectionId.toLowerCase() !== connectionId.trim().toLowerCase()
  );
};

export const isVisitorMappingBindingStale = (
  document: VisitorMappingDocument,
  connection: VisitorConnectionBinding,
): boolean => {
  if (document.entries.length === 0) {
    return false;
  }

  const connAdapter = readString(connection.adapterVersion) || null;
  const connDataset = readString(connection.datasetBindingId) || null;
  const docAdapter = readString(document.adapterVersion) || null;
  const docDataset = readString(document.datasetBindingId) || null;

  return docAdapter !== connAdapter || docDataset !== connDataset;
};

export const visitorMappingRevision = (settings: unknown): string => {
  const raw = readVisitorMappingFromFinancialSettings(settings);
  const parsed = parseVisitorMappingDocument(raw);

  return createHash('sha256')
    .update(
      JSON.stringify([
        asRecord(settings)?.visitorMappingRevision ?? null,
        parsed.ok ? parsed.value : raw,
      ]),
    )
    .digest('hex');
};
