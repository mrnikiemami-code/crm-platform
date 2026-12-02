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

const extractDocumentRows = (
  payload: Record<string, unknown>,
): unknown[] => {
  for (const key of ['documents', 'items', 'rows', 'data']) {
    const value = payload[key];

    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
};

export type ListAccountingDocumentsRequest = {
  personId?: string;
  companyId?: string;
  type?: string;
  search?: string;
  status?: string;
  sort?: string;
  page?: number;
};

export type ListAccountingDocumentsResponse = {
  status: 'contract-pending' | 'success' | 'error';
  data?: unknown[];
};

export const listAccountingDocuments = async (
  request: ListAccountingDocumentsRequest,
): Promise<ListAccountingDocumentsResponse> => {
  const { callQuotationRoute } = readHostCommunicationApi();

  if (callQuotationRoute === null) {
    return { status: 'contract-pending' };
  }

  try {
    const response = asRecord(
      await callQuotationRoute({
        action: 'accounting-documents-list',
        payload: request as Record<string, unknown>,
      }),
    );

    if (response === null) {
      return { status: 'contract-pending' };
    }

    const httpStatus =
      typeof response.status === 'number' ? response.status : undefined;
    const body = asRecord(response.data) ?? response;

    if (
      httpStatus === 404 ||
      httpStatus === 400 ||
      body.code === 'UNKNOWN_ACTION'
    ) {
      return { status: 'contract-pending' };
    }

    if (body.success === false) {
      return { status: 'error' };
    }

    return { status: 'success', data: extractDocumentRows(body) };
  } catch {
    return { status: 'contract-pending' };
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
