import { defineLogicFunction, type RoutePayload } from 'twenty-sdk/define';
import { kv } from 'twenty-sdk/logic-function';

import {
  ACCOUNTING_IMPORT_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';
import { persianAccountingMessage } from 'src/domain/accounting/errors';
import { isItemStatusFilter } from 'src/domain/accounting/item-status-filter';
import { isPartyStatusFilter } from 'src/domain/accounting/party-status-filter';
import { readPageRequest } from 'src/domain/accounting/pagination';
import { observeVerifiedInventory } from 'src/domain/accounting/verified-inventory-observation';
import {
  prepareItemImport,
  preparePartyImport,
  importFailureMessage,
  previewItemImport,
  previewPartyImport,
  type PartyApplySelection,
} from 'src/services/accounting-import.service';
import {
  loadItemMappingPage,
  loadPartyMappingPage,
  searchPartyCandidates,
  SnapshotRefusal,
} from 'src/services/accounting-mapping.service';
import { createKvSnapshotStorage } from 'src/services/accounting-snapshot-storage';
import { resolveConnection } from 'src/services/accounting-connection.service';
import {
  adapterForConnection,
  appNotInstalled,
  asRecord,
  failure,
  isAppInstalled,
  readBody,
  readRouteSecrets,
  readString,
} from 'src/logic-functions/accounting-route-helpers';

// An unpaged destination is read once into the app's workspace key-value store, so the next
// page request reuses the snapshot instead of re-reading the destination. Built per
// invocation because the client is bound at call time; the data itself is durable.
const mappingStorage = () => createKvSnapshotStorage({ client: kv });

const readSelections = (  value: unknown,
): import('src/domain/accounting/import-plan').ItemApplySelection[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    const row = asRecord(entry);
    const externalItemId = readString(row.externalItemId);

    if (externalItemId === '') {
      return [];
    }

    const internalItemId = readString(row.internalItemId);
    const unitRecordId = readString(row.unitRecordId);
    const expectedRemoteVersion = readString(row.expectedRemoteVersion);
    const kind = row.kind === 'PRODUCT' || row.kind === 'SERVICE' ? row.kind : undefined;

    return [
      {
        externalItemId,
        ...(internalItemId === '' ? {} : { internalItemId }),
        ...(unitRecordId === '' ? {} : { unitRecordId }),
        ...(expectedRemoteVersion === '' ? {} : { expectedRemoteVersion }),
        ...(kind ? { kind } : {}),
      },
    ];
  });
};

const readPartySelections = (value: unknown): PartyApplySelection[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const selections: PartyApplySelection[] = [];

  for (const entry of value) {
    const row = asRecord(entry);
    const externalPartyId = readString(row.externalPartyId);
    if (externalPartyId === '') {
      continue;
    }
    const internalPartyId = readString(row.internalPartyId);
    const createNew = row?.createNew === true;
    const partyTypeRaw = readString(row.partyType);
    const partyType =
      partyTypeRaw === 'PERSON' || partyTypeRaw === 'COMPANY'
        ? partyTypeRaw
        : undefined;

    const reviewedRemoteVersion = readString(row.reviewedRemoteVersion);
    const expectedCustomerUpdatedAt = readString(row.expectedCustomerUpdatedAt);
    const profileFields = Array.isArray(row.profileFields)
      ? row.profileFields.filter((field): field is string => typeof field === 'string')
      : undefined;
    const review = {
      ...(row.updateProfile === true ? { updateProfile: true, ...(profileFields === undefined ? {} : { profileFields }) } : {}),
      ...(reviewedRemoteVersion === '' ? {} : { reviewedRemoteVersion }),
      ...(expectedCustomerUpdatedAt === '' ? {} : { expectedCustomerUpdatedAt }),
    };

    if (createNew) {
      selections.push({
        externalPartyId,
        createNew: true,
        ...(partyType === undefined ? {} : { partyType }),
        ...review,
      });
      continue;
    }

    if (internalPartyId !== '' && partyType !== undefined) {
      selections.push({ externalPartyId, internalPartyId, partyType, ...review });
    }
  }

  return selections;
};

const handler = async (event: RoutePayload<unknown>) => {
  const body = readBody(event);
  const action = readString(body.action);
  const connectionId = readString(body.connectionId);

  if (!isAppInstalled()) {
    return appNotInstalled();
  }

  if (connectionId === '') {
    return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
  }

  try {
    const resolved = await resolveConnection({ connectionId });

    if (!resolved.ok) {
      return failure(
        resolved.refusal.code,
        persianAccountingMessage(resolved.refusal.code),
      );
    }

    const adapter = adapterForConnection(resolved.value, readRouteSecrets(), {
      mockDurableClient: kv,
    });

    if (!adapter.ok) {
      return failure(
        adapter.refusal.code,
        persianAccountingMessage(adapter.refusal.code),
      );
    }

    // Internal Nest-only health request. Use precisely the same workspace-bound
    // transport and schema parser as the catalog read; no independent vendor socket.
    if (action === 'read-linked-inventory') {
      // This is a private worker. Nest derives the external identity from the
      // caller-visible CRM item and its live accounting link under the work lock.
      const externalItemId = readString(body.externalItemId);
      if (!externalItemId) return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
      if (body.kind === 'SERVICE') return { success: true, inventory: null, state: 'NOT_APPLICABLE' };
      if (body.kind !== 'PRODUCT') return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
      if (!adapter.value.capabilities.items.readStock) return { success: true, inventory: null, state: 'UNSUPPORTED' };
      const inventory = await observeVerifiedInventory(adapter.value, externalItemId);
      return { success: true, inventory, state: inventory.state };
    }

    if (action === 'probe-connection') {
      const health = await adapter.value.testConnection();
      if (!health.ok) return failure(health.refusal.code, persianAccountingMessage(health.refusal.code));
      return { success: true, health: health.value };
    }

    // The paginated path the screens actually use. Every response is one bounded page plus
    // the snapshot's honest limits; nothing here can grow with the size of either side.
    if (action === 'preview-items-page') {
      if (body.statusFilter !== undefined && !isItemStatusFilter(body.statusFilter)) {
        return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
      }
      const page = await loadItemMappingPage(
        {
          connectionId,
          adapterId: resolved.value.adapterId,
          baseUrl: resolved.value.settings.baseUrl,
          remoteUserId: resolved.value.settings.remoteUserId ?? '',
          moneyUnit: resolved.value.settings.moneyUnit,
          adapter: adapter.value,
          request: readPageRequest(body),
          refresh: body.refresh === true,
        },
        { storage: mappingStorage() },
      );

      return { success: true, page };
    }

    if (action === 'preview-parties-page') {
      if (body.statusFilter !== undefined && !isPartyStatusFilter(body.statusFilter)) {
        return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
      }
      const page = await loadPartyMappingPage(
        {
          connectionId,
          adapterId: resolved.value.adapterId,
          baseUrl: resolved.value.settings.baseUrl,
          remoteUserId: resolved.value.settings.remoteUserId ?? '',
          moneyUnit: resolved.value.settings.moneyUnit,
          adapter: adapter.value,
          request: readPageRequest(body),
          refresh: body.refresh === true,
          ...(isPartyStatusFilter(body.statusFilter) ? { statusFilter: body.statusFilter } : {}),
        },
        { storage: mappingStorage() },
      );

      return { success: true, page };
    }

    if (action === 'search-party-candidates') {
      const partyType = readString(body.partyType) === 'PERSON' ? 'PERSON' : 'COMPANY';
      const candidates = await searchPartyCandidates({
        partyType,
        search: readString(body.search),
        cursor: readString(body.cursor) || null,
        pageSize: readPageRequest(body).pageSize,
      });

      return { success: true, candidates };
    }

    if (action === 'preview-items') {
      const preview = await previewItemImport({
        connectionId,
        adapter: adapter.value,
        moneyUnit: resolved.value.settings.moneyUnit,
      });

      if (!preview.ok) {
        return failure(
          preview.refusal.code,
          persianAccountingMessage(preview.refusal.code),
        );
      }

      return { success: true, preview: preview.value };
    }

    if (adapter.value.isLive && (action === 'apply-items' || action === 'prepare-items' || action === 'prepare-parties')) {
      return failure('ASAN_LIVE_IMPORT_NOT_APPROVED', persianAccountingMessage('ASAN_LIVE_IMPORT_NOT_APPROVED'));
    }

    if (action === 'apply-items') return failure('INVALID_INPUT', 'انتقال کالا فقط از مسیر اتمیک سرور مجاز است.');

    if (action === 'prepare-items') {
      // The preview is regenerated here instead of trusting the caller's copy: the rows
      // carry amounts and versions that become CRM records, so a stale or edited preview
      // must not be able to write a price that was never previewed.
      const selections = readSelections(body.selections);
      if (selections.length < 1 || selections.length > 25) return failure('INVALID_INPUT', 'حداکثر ۲۵ کالا در هر درخواست مجاز است.');
      const preview = await previewItemImport({
        connectionId,
        adapter: adapter.value,
        moneyUnit: resolved.value.settings.moneyUnit,
        // Only the confirmed rows are resolved against the CRM: a confirmation of three
        // rows must not read a catalog of a hundred thousand.
        onlyExternalIds: selections.map((selection) => selection.externalItemId),
      });

      if (!preview.ok) {
        return failure(
          preview.refusal.code,
          persianAccountingMessage(preview.refusal.code),
        );
      }

      const commercialCurrencyCode =
        resolved.value.settings.financial?.baseCurrency?.trim().toUpperCase() || null;
      const plan = prepareItemImport({
        connectionId,
        preview: preview.value,
        selections,
        allowRemoteVersionUpdate: body.allowRemoteVersionUpdate === true,
        applyPrices: body.applyPrices === true,
        commercialCurrencyCode,
      });

      return { success: true, plan };
    }

    if (action === 'preview-parties') {
      const preview = await previewPartyImport({
        connectionId,
        adapter: adapter.value,
      });

      if (!preview.ok) {
        return failure(
          preview.refusal.code,
          persianAccountingMessage(preview.refusal.code),
        );
      }

      return { success: true, preview: preview.value };
    }

    if (action === 'prepare-parties') {
      const selections = readPartySelections(body.selections);
      if (selections.length > 25) {
        return failure('INVALID_INPUT', 'حداکثر ۲۵ مشتری در هر درخواست قابل انتقال است.');
      }
      const remoteList = await adapter.value.listParties();
      if (!remoteList.ok) {
        return failure(remoteList.refusal.code, persianAccountingMessage(remoteList.refusal.code));
      }
      const plan = await preparePartyImport({
        connectionId,
        selections,
        allowRemoteVersionUpdate: body.allowRemoteVersionUpdate === true,
        remoteParties: remoteList.value,
      });

      return { success: true, plan };
    }

    return failure('INVALID_INPUT', persianAccountingMessage('INVALID_INPUT'));
  } catch (error) {
    // A destination that refused the read is a message about the connection, not a crash:
    // the screen keeps working and says what the vendor answered.
    if (error instanceof SnapshotRefusal) {
      return failure(
        error.code,
        persianAccountingMessage(error.code) || error.detail,
      );
    }

    return failure('QUERY_ERROR', importFailureMessage(error));
  }
};

export default defineLogicFunction({
  universalIdentifier: ACCOUNTING_IMPORT_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER,
  name: 'accounting-import-action',
  description:
    'پیش‌نمایش صفحه‌به‌صفحه و اعمال دریافت کالا، خدمت، قیمت و مشتری از نرم‌افزار حسابداری',
  timeoutSeconds: 60,
  handler,
});
