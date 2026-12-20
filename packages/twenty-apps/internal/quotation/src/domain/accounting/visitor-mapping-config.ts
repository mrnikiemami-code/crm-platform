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
const MAX_VISITOR_ID_INT32 = 2_147_483_647n;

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

export const parseVendorVisitorIdNumber = (value: string): number | null => {
  const normalized = normalizeDigitsToAscii(value.trim());

  if (!/^[1-9]\d{0,9}$/.test(normalized)) {
    return null;
  }

  const big = BigInt(normalized);

  return big <= MAX_VISITOR_ID_INT32 ? Number(big) : null;
};

export type VisitorMappingResolution =
  | { ok: true; visitorId: number | null; workspaceMemberId: string | null }
  | { ok: false; code: string; detail: string };

export const parseVisitorMappingDocument = (
  value: unknown,
): { ok: true; value: VisitorMappingDocument } | { ok: false; code: string; detail: string } => {
  if (value === null || value === undefined) {
    return { ok: true, value: { ...EMPTY_VISITOR_MAPPING_DOCUMENT } };
  }

  const raw = asRecord(value);

  if (raw === null || !Array.isArray(raw.entries) || raw.entries.length > 200) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_AMBIGUOUS',
      detail: 'destination visitor mapping document is unreadable',
    };
  }

  const connectionIdRaw = readString(raw.connectionId);

  if (connectionIdRaw !== '' && !UUID_PATTERN.test(connectionIdRaw)) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_CROSS_DESTINATION',
      detail: 'destination visitor mapping carries an invalid connection identity',
    };
  }

  const entries: VisitorMappingEntry[] = [];
  const seenMembers = new Set<string>();
  const seenVisitors = new Set<string>();

  for (const item of raw.entries) {
    const record = asRecord(item);

    if (record === null) {
      return {
        ok: false,
        code: 'SELLER_MAPPING_AMBIGUOUS',
        detail: 'destination visitor mapping entry is unreadable',
      };
    }

    const id = readString(record.id);
    const workspaceMemberId = readString(record.workspaceMemberId).toLowerCase();
    const visitorIdRaw = normalizeDigitsToAscii(readString(record.visitorId));
    const labelRaw = readString(record.label);

    if (
      !UUID_PATTERN.test(id) ||
      !UUID_PATTERN.test(workspaceMemberId) ||
      parseVendorVisitorIdNumber(visitorIdRaw) === null
    ) {
      return {
        ok: false,
        code: 'SELLER_VISITOR_ID_INVALID',
        detail: 'destination visitor mapping contains an invalid member or VisitorID',
      };
    }

    if (seenMembers.has(workspaceMemberId) || seenVisitors.has(visitorIdRaw)) {
      return {
        ok: false,
        code: 'SELLER_MAPPING_AMBIGUOUS',
        detail: 'duplicate seller or VisitorID in destination mapping',
      };
    }

    seenMembers.add(workspaceMemberId);
    seenVisitors.add(visitorIdRaw);

    entries.push({
      id,
      workspaceMemberId,
      visitorId: visitorIdRaw,
      label: labelRaw === '' ? null : labelRaw,
    });
  }

  return {
    ok: true,
    value: {
      connectionId: connectionIdRaw === '' ? null : connectionIdRaw.toLowerCase(),
      datasetBindingId: readString(raw.datasetBindingId) || null,
      adapterVersion: readString(raw.adapterVersion) || null,
      entries,
      updatedAt: readString(raw.updatedAt) || null,
    },
  };
};

export type SealedSalesRepresentative = {
  id: string;
  name: string;
  accountingCode: string;
  connectionId: string;
};

// The code was fixed when the quotation was issued. It belongs to one connection's
// directory, so a different destination must not reuse it.
export const resolveSealedSalesRepresentativeForExport = ({
  sealed,
  connectionId,
}: {
  sealed: SealedSalesRepresentative;
  connectionId: string;
}): VisitorMappingResolution => {
  if (
    (sealed.connectionId ?? '').trim().toLowerCase() !==
    connectionId.trim().toLowerCase()
  ) {
    return {
      ok: false,
      code: 'SALES_REP_CONNECTION_MISMATCH',
      detail: 'the sealed sales representative belongs to another accounting connection',
    };
  }

  const visitorId = parseVendorVisitorIdNumber(sealed.accountingCode ?? '');

  if (visitorId === null) {
    return {
      ok: false,
      code: 'SELLER_VISITOR_ID_INVALID',
      detail: 'the sealed sales representative accounting code is invalid',
    };
  }

  return { ok: true, visitorId, workspaceMemberId: null };
};

// Resolves a quotation's sealed seller (or null) against a specific destination's explicit
// workspaceMember -> VisitorID mapping. Never infers from names or user IDs.
export const resolveDestinationVisitorForExport = ({
  sellerWorkspaceMemberId,
  connectionId,
  adapterVersion,
  datasetBindingId,
  rawVisitorMappings,
}: {
  sellerWorkspaceMemberId: string | null | undefined;
  connectionId: string;
  adapterVersion: string | null;
  datasetBindingId: string | null;
  rawVisitorMappings: unknown;
}): VisitorMappingResolution => {
  const memberId = (sellerWorkspaceMemberId ?? '').trim().toLowerCase();

  if (memberId === '') {
    return { ok: true, visitorId: null, workspaceMemberId: null };
  }

  if (!UUID_PATTERN.test(memberId)) {
    return {
      ok: false,
      code: 'SELLER_MEMBER_INVALID',
      detail: 'sealed seller workspaceMemberId is not a valid UUID',
    };
  }

  const parsed = parseVisitorMappingDocument(rawVisitorMappings);

  if (!parsed.ok) {
    return parsed;
  }

  const doc = parsed.value;

  if (doc.entries.length === 0) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_REQUIRED',
      detail: 'destination has no explicit workspaceMember-to-VisitorID mapping for the quotation seller',
    };
  }

  if (
    doc.connectionId !== null &&
    doc.connectionId.toLowerCase() !== connectionId.trim().toLowerCase()
  ) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_CROSS_DESTINATION',
      detail: 'visitor mapping belongs to another accounting connection',
    };
  }

  const connAdapter = (adapterVersion ?? '').trim() || null;
  const connDataset = (datasetBindingId ?? '').trim() || null;
  const docAdapter = (doc.adapterVersion ?? '').trim() || null;
  const docDataset = (doc.datasetBindingId ?? '').trim() || null;

  if (!connAdapter || docAdapter !== connAdapter || docDataset !== connDataset) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_STALE',
      detail: 'visitor mapping does not match the destination adapterVersion or datasetBindingId',
    };
  }

  const matching = doc.entries.filter(
    (entry) => entry.workspaceMemberId === memberId,
  );

  if (matching.length === 0) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_REQUIRED',
      detail: 'no VisitorID mapping configured for this seller on the target destination',
    };
  }

  if (matching.length > 1) {
    return {
      ok: false,
      code: 'SELLER_MAPPING_AMBIGUOUS',
      detail: 'multiple VisitorID mappings exist for this seller',
    };
  }

  const visitorNumber = parseVendorVisitorIdNumber(matching[0].visitorId);

  if (visitorNumber === null) {
    return {
      ok: false,
      code: 'SELLER_VISITOR_ID_INVALID',
      detail: 'mapped VisitorID is outside supported positive integer bounds',
    };
  }

  return {
    ok: true,
    visitorId: visitorNumber,
    workspaceMemberId: memberId,
  };
};
