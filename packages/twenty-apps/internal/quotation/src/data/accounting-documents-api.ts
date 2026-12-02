type QuotationRouteBridge = (request: {
  action: string;
  payload?: Record<string, unknown>;
}) => Promise<unknown>;

const readHostCommunicationApi = (): {
  callQuotationRoute: QuotationRouteBridge | null;
} => {
  const api = (
    globalThis as unknown as {
      frontComponentHostCommunicationApi?: {
        callQuotationRoute?: QuotationRouteBridge;
      };
    }
  ).frontComponentHostCommunicationApi;

  return {
    callQuotationRoute:
      typeof api?.callQuotationRoute === 'function'
        ? api.callQuotationRoute
        : null,
  };
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export type ListAccountingDocumentsRequest = {
  personId?: string;
  companyId?: string;
  type?: string;
  search?: string;
  status?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
};

export type ListAccountingDocumentsResponse =
  | { status: 'success'; data: unknown[]; total: number; page: number; pageCount: number; pageSize: number }
  | { status: 'error' };

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export const listAccountingDocuments = async (
  request: ListAccountingDocumentsRequest,
): Promise<ListAccountingDocumentsResponse> => {
  const { callQuotationRoute } = readHostCommunicationApi();
  if (callQuotationRoute === null) return { status: 'error' };

  try {
    const response = asRecord(await callQuotationRoute({
      action: 'accounting-documents-list',
      payload: request as Record<string, unknown>,
    }));
    if (response === null) return { status: 'error' };
    const body = asRecord(response.data) ?? response;
    if (body.success !== true || !Array.isArray(body.documents) ||
      typeof body.total !== 'number' || !Number.isSafeInteger(body.total) || body.total < 0 ||
      !isPositiveInteger(body.page) || !isPositiveInteger(body.pageCount) ||
      !isPositiveInteger(body.pageSize) || body.pageSize > 100 ||
      body.pageCount !== Math.max(1, Math.ceil(body.total / body.pageSize)) ||
      body.page > body.pageCount || body.documents.length > body.pageSize ||
      body.documents.length > body.total) return { status: 'error' };

    return {
      status: 'success', data: body.documents, total: body.total,
      page: body.page, pageCount: body.pageCount, pageSize: body.pageSize,
    };
  } catch {
    // A missing or refused live route must never be replaced with demo records.
    return { status: 'error' };
  }
};

export type AccountingDocumentActionResult = {
  ok: boolean;
  message?: string;
  data: Record<string, unknown>;
};

// Row actions reuse the same host bridge and the same Nest actions the lifecycle
// panel calls. The server owns permissions and status guards; the register only
// decides what to offer.
export const callAccountingDocumentAction = async (
  action: string,
  payload: Record<string, unknown>,
): Promise<AccountingDocumentActionResult> => {
  const { callQuotationRoute } = readHostCommunicationApi();

  if (callQuotationRoute === null) {
    return { ok: false, data: {} };
  }

  try {
    const response = asRecord(
      await callQuotationRoute({ action, payload }),
    );

    if (response === null) {
      return { ok: false, data: {} };
    }

    return {
      ok: response.success === true,
      message:
        typeof response.message === 'string' ? response.message : undefined,
      data: response,
    };
  } catch {
    return { ok: false, data: {} };
  }
};
