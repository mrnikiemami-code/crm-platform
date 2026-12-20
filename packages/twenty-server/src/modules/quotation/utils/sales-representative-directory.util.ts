import { createHash } from 'node:crypto';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { acquireAccountingConnectionWorkLock } from 'src/modules/quotation/utils/accounting-connection-lock.util';
import { normalizeDigitsToAscii } from 'src/modules/quotation/utils/visitor-mapping.util';

export type SalesRepresentativeEntry = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
};

export type SalesRepresentativeDirectory = {
  connectionId: string | null;
  entries: SalesRepresentativeEntry[];
  updatedAt: string | null;
};

export type ResolvedSalesRepresentative = {
  id: string;
  name: string;
  code: string;
  connectionId: string;
  isActive: boolean;
};

export type SalesRepresentativeOutcome<TValue> =
  | { ok: true; value: TValue }
  | { ok: false; code: string; message: string };

export const SALES_REPRESENTATIVE_DIRECTORY_LIMIT = 2000;
const NAME_MAX_LENGTH = 120;
// The accounting package stores the representative code in a signed 32-bit column.
const MAX_ACCOUNTING_CODE = 2_147_483_647;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export const isUuid = (value: string): boolean => UUID_PATTERN.test(value);

export const normalizeSalesRepresentativeName = (value: unknown): string =>
  readString(value).replace(/\s+/g, ' ');

export const normalizeSalesRepresentativeCode = (value: unknown): string | null => {
  const raw =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : normalizeDigitsToAscii(readString(value));

  if (!/^[1-9]\d{0,9}$/.test(raw) || Number(raw) > MAX_ACCOUNTING_CODE) {
    return null;
  }

  return raw;
};

const refused = <TValue>(
  code: string,
  message: string,
): SalesRepresentativeOutcome<TValue> => ({ ok: false, code, message });

export const EMPTY_SALES_REPRESENTATIVE_DIRECTORY: SalesRepresentativeDirectory =
  { connectionId: null, entries: [], updatedAt: null };

// Validates both the stored document and a submitted one, so a hand-edited row
// cannot smuggle a duplicate or invalid code past the save path.
export const parseSalesRepresentativeEntries = (
  value: unknown,
): SalesRepresentativeOutcome<SalesRepresentativeEntry[]> => {
  if (!Array.isArray(value)) {
    return refused('SALES_REP_INVALID', 'فهرست مسئولان فروش نامعتبر است.');
  }

  if (value.length > SALES_REPRESENTATIVE_DIRECTORY_LIMIT) {
    return refused(
      'SALES_REP_TOO_MANY',
      'تعداد مسئولان فروش بیش از حد مجاز (۲۰۰۰) است.',
    );
  }

  const entries: SalesRepresentativeEntry[] = [];
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();

  for (const row of value) {
    const record = asRecord(row);
    const id = readString(record?.id).toLowerCase();
    const name = normalizeSalesRepresentativeName(record?.name);
    const code = normalizeSalesRepresentativeCode(record?.code);

    if (record === null || !isUuid(id) || seenIds.has(id)) {
      return refused('SALES_REP_INVALID', 'ردیف مسئول فروش نامعتبر است.');
    }

    if (name === '' || name.length > NAME_MAX_LENGTH) {
      return refused(
        'SALES_REP_NAME_REQUIRED',
        'نام مسئول فروش الزامی است و حداکثر ۱۲۰ نویسه دارد.',
      );
    }

    if (code === null) {
      return refused(
        'SALES_REP_CODE_INVALID',
        `کد حسابداری «${name}» باید عدد صحیح مثبت باشد.`,
      );
    }

    if (seenCodes.has(code)) {
      return refused(
        'SALES_REP_CODE_DUPLICATE',
        `کد حسابداری ${code} بیش از یک بار ثبت شده است.`,
      );
    }

    seenIds.add(id);
    seenCodes.add(code);
    entries.push({ id, name, code, isActive: record.isActive !== false });
  }

  return { ok: true, value: entries };
};

export const readSalesRepresentativeDirectory = (
  financialSettings: unknown,
): SalesRepresentativeOutcome<SalesRepresentativeDirectory> => {
  const raw = asRecord(asRecord(financialSettings)?.salesRepresentatives);

  if (raw === null) {
    return { ok: true, value: { ...EMPTY_SALES_REPRESENTATIVE_DIRECTORY } };
  }

  const entries = parseSalesRepresentativeEntries(raw.entries ?? []);

  if (!entries.ok) {
    return entries;
  }

  const connectionId = readString(raw.connectionId).toLowerCase();

  return {
    ok: true,
    value: {
      connectionId: isUuid(connectionId) ? connectionId : null,
      entries: entries.value,
      updatedAt: readString(raw.updatedAt) || null,
    },
  };
};

// jsonb does not preserve object key order, so the hash must not depend on it
// or every reload would look like a concurrent change.
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }

  const record = asRecord(value);

  if (record !== null) {
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value ?? null);
};

export const salesRepresentativeDirectoryRevision = (
  financialSettings: unknown,
): string =>
  createHash('sha256')
    .update(
      canonicalJson([
        asRecord(financialSettings)?.salesRepresentativeRevision ?? null,
        asRecord(financialSettings)?.salesRepresentatives ?? null,
      ]),
    )
    .digest('hex');

// A directory copied from another connection must never resolve here.
export const belongsToConnection = (
  directory: SalesRepresentativeDirectory,
  connectionId: string,
): boolean =>
  directory.connectionId === null ||
  directory.connectionId === connectionId.toLowerCase();

type DirectoryConnectionRow = {
  id: string;
  isActive?: boolean | null;
  isDefault?: boolean | null;
  financialSettings?: unknown;
};

// Quotations always use the workspace default connection's directory; with no single
// active default there is nothing authoritative to resolve against.
export const resolveSalesRepresentativeInScope = async (
  scope: WorkspaceTransactionScope,
  salesRepresentativeId: string,
  connectionId?: string | null,
): Promise<SalesRepresentativeOutcome<ResolvedSalesRepresentative>> => {
  const id = salesRepresentativeId.trim().toLowerCase();

  if (!isUuid(id)) {
    return refused(
      'SALES_REP_INVALID',
      'مسئول فروش انتخاب‌شده معتبر نیست.',
    );
  }

  // A new draft selection or seal must finish before a directory deletion can proceed.
  await acquireAccountingConnectionWorkLock(scope);
  const connections = await scope
    .getRepository<DirectoryConnectionRow>('accountingConnection', {
      shouldBypassPermissionChecks: true,
    })
    .find({
      where: isUuid(connectionId ?? '')
        ? { id: connectionId as string, isActive: true }
        : { isDefault: true, isActive: true },
      select: { id: true, isActive: true, isDefault: true, financialSettings: true },
      take: 2,
    });

  if (connections.length !== 1) {
    return refused(
      'SALES_REP_CONNECTION_UNAVAILABLE',
      'اتصال حسابداری پیش‌فرض برای انتخاب مسئول فروش در دسترس نیست.',
    );
  }

  const connection = connections[0];
  const directory = readSalesRepresentativeDirectory(
    connection.financialSettings,
  );

  if (!directory.ok || !belongsToConnection(directory.value, connection.id)) {
    return refused(
      'SALES_REP_DIRECTORY_INVALID',
      'فهرست مسئولان فروش این اتصال نامعتبر است؛ آن را در تنظیمات حسابداری بازبینی کنید.',
    );
  }

  const entry = directory.value.entries.find((row) => row.id === id);

  if (entry === undefined) {
    return refused(
      'SALES_REP_NOT_FOUND',
      'مسئول فروش انتخاب‌شده در فهرست اتصال حسابداری یافت نشد.',
    );
  }

  return {
    ok: true,
    value: {
      id: entry.id,
      name: entry.name,
      code: entry.code,
      connectionId: connection.id.toLowerCase(),
      isActive: entry.isActive,
    },
  };
};
