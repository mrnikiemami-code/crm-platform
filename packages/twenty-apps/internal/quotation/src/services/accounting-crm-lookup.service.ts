import { buildMappingCrmItemsQuery, MAPPING_LOOKUP_MAX_IDS } from 'src/data/mapping-queries';
import { selectCurrentPriceExact } from 'src/domain/catalog/price-snapshot';
import { RecordApiError, executeRecordGraphql } from 'src/data/record-api';
import {
  buildCrmItemIndex,
  type CrmItemIndex,
  type CrmItemMatch,
} from 'src/domain/accounting/mapping-page';

// Batched, bounded CRM reads for the mapping screens.
//
// Every function here takes a LIST OF KEYS THAT CAME FROM A PAGE and splits it into chunks
// of at most `MAPPING_LOOKUP_MAX_IDS`. That is the whole point: a destination with 100 000
// products never produces one query with 100 000 SKUs, and a page of 25 never produces 25
// queries.

export type CrmLookupDependencies = {
  execute?: (query: string) => Promise<Record<string, unknown>>;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const readNullableString = (value: unknown): string | null => {
  const text = readString(value);

  return text === '' ? null : text;
};

const readEdges = (
  payload: Record<string, unknown>,
  root: string,
): Record<string, unknown>[] => {
  const connection = asRecord(payload[root]);
  const edges = connection?.edges;

  if (!Array.isArray(edges)) {
    return [];
  }

  return edges.flatMap((edge) => {
    const node = asRecord(asRecord(edge)?.node);

    return node === null ? [] : [node];
  });
};

// Compare only prices from the workspace's default IRR list on today's date.
const readItemPriceMicros = (node: Record<string, unknown>, priceListId: string | null): string | null => {
  if (priceListId === null) return null;
  // A bounded nested relation can omit the current price; never compare a partial history.
  if (asRecord(asRecord(node.prices)?.pageInfo)?.hasNextPage !== false) return null;
  const prices = readEdges(node, 'prices').flatMap((price) => {
    if (readString(asRecord(price.priceList)?.id) !== priceListId) return [];
    return [{ unitPriceExact: readString(price.unitPriceExact), validFrom: readNullableString(price.validFrom), validTo: readNullableString(price.validTo) }];
  });
  const current = selectCurrentPriceExact(prices);
  return current.ok ? current.value : null;
};

export const readCrmItemMatches = (
  payload: Record<string, unknown>,
): CrmItemMatch[] =>
  readEdges(payload, 'catalogItems').flatMap((node) => {
    const id = readString(node.id);

    if (id === '') {
      return [];
    }

    return [
      {
        id,
        name: readString(node.name),
        sku: readNullableString(node.sku),
        ...(asRecord(node.unitRecord)?.isActive === true && readNullableString(asRecord(node.unitRecord)?.id) ? { unitRecordId: readNullableString(asRecord(node.unitRecord)?.id) } : {}),
        priceMicros: readItemPriceMicros(node, readNullableString(readEdges(payload, 'priceLists')[0]?.id)),
      },
    ];
  });

const chunk = <TValue>(values: TValue[], size: number): TValue[][] => {
  const chunks: TValue[][] = [];

  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }

  return chunks;
};

const dedupe = (values: string[]): string[] => {
  const seen = new Set<string>();

  for (const value of values) {
    const trimmed = value.trim();

    if (trimmed !== '') {
      seen.add(trimmed);
    }
  }

  return [...seen];
};

export const loadCrmItemIndex = async (
  {
    skus,
    ids,
  }: {
    skus: string[];
    ids: string[];
  },
  dependencies: CrmLookupDependencies = {},
): Promise<CrmItemIndex> => {
  const execute = dependencies.execute ?? executeRecordGraphql;
  const uniqueSkus = dedupe(skus);
  const uniqueIds = dedupe(ids);
  const matches: CrmItemMatch[] = [];
  const skuChunks = chunk(uniqueSkus, MAPPING_LOOKUP_MAX_IDS);
  const idChunks = chunk(uniqueIds, MAPPING_LOOKUP_MAX_IDS);
  const arms = Math.max(skuChunks.length, idChunks.length);

  for (let arm = 0; arm < arms; arm += 1) {
    const skuChunk = skuChunks[arm] ?? [];
    const idChunk = idChunks[arm] ?? [];

    if (skuChunk.length === 0 && idChunk.length === 0) {
      continue;
    }

    let afterCursor: string | null = null;
    const seenCursors = new Set<string>();
    const seenIds = new Set<string>();
    const requestedSkus = new Set(skuChunk);
    const requestedIds = new Set(idChunk);
    // A union of 100 SKU and 100 ID keys can exceed one GraphQL page, even
    // before duplicate SKUs. A missing candidate must not become a create decision.
    for (let pageIndex = 0; ; pageIndex += 1) {
      const payload = await execute(
        buildMappingCrmItemsQuery({
          skus: skuChunk,
          ids: idChunk,
          priceListId: null,
          afterCursor,
        }),
      );
      const root = asRecord(payload.catalogItems);
      const pageInfo = asRecord(root?.pageInfo);
      const pageMatches = readCrmItemMatches(payload);
      if (!Array.isArray(root?.edges) || root.edges.length !== pageMatches.length ||
          pageMatches.length > MAPPING_LOOKUP_MAX_IDS ||
          typeof pageInfo?.hasNextPage !== 'boolean') {
        throw new RecordApiError('INVALID_RESPONSE', 'Incomplete CRM item matching page');
      }
      for (const match of pageMatches) {
        if (seenIds.has(match.id) ||
            (!requestedIds.has(match.id) && !requestedSkus.has(match.sku ?? ''))) {
          throw new RecordApiError('INVALID_RESPONSE', 'Unexpected or repeated CRM item match');
        }
        seenIds.add(match.id);
        matches.push(match);
      }
      if (!pageInfo.hasNextPage) break;
      const nextCursor = readString(pageInfo.endCursor);
      if (!nextCursor || seenCursors.has(nextCursor) ||
          pageMatches.length === 0 || pageIndex >= 19) {
        throw new RecordApiError('INVALID_RESPONSE', 'Incomplete CRM item matching history');
      }
      seenCursors.add(nextCursor);
      afterCursor = nextCursor;
    }
  }

  return buildCrmItemIndex(matches);
};
