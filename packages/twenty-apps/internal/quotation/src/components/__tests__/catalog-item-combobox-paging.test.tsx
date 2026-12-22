// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogItemCombobox } from 'src/components/catalog-item-combobox';

const { loadPage } = vi.hoisted(() => ({ loadPage: vi.fn() }));
vi.mock('src/data/native-catalog-picker-api', () => ({ loadNativeCatalogPage: loadPage }));

type PageRequest = { search: string; afterCursor: string | null };
const rows = (prefix: string, from: number, count: number) => Array.from({ length: count }, (_, index) => ({
  id: `${prefix}-${from + index}`, name: `${prefix} ${from + index}`, kind: 'PRODUCT', sku: null, unit: 'عدد', description: null,
  unitPriceExact: null, selectedPriceId: null, selectedPriceValidFrom: null, priceAvailable: false, priceMessage: null,
}));
const reply = (prefix: string, page: number, hasNextPage: boolean) => ({
  success: true, items: rows(prefix, page * 100, hasNextPage ? 100 : 30), hasNextPage, endCursor: `${prefix}-cursor-${page}`,
});
const scrollToEnd = (list: HTMLElement) => {
  Object.defineProperties(list, { scrollHeight: { value: 5000, configurable: true }, clientHeight: { value: 200, configurable: true },
    scrollTop: { value: 4800, configurable: true, writable: true } });
  fireEvent.scroll(list);
};

beforeEach(() => {
  loadPage.mockReset();
});
afterEach(cleanup);

describe('catalog picker paging after a new search', () => {
  it('loads the filtered second page even when an unfiltered append was superseded', async () => {
    let releaseStaleAppend: () => void = () => undefined;
    loadPage.mockImplementation(async ({ search, afterCursor }: PageRequest) => {
      if (search === '' && afterCursor === null) return reply('all', 0, true);
      if (search === '' && afterCursor !== null) {
        await new Promise<void>((resolve) => { releaseStaleAppend = resolve; });
        return reply('all', 1, true);
      }
      return afterCursor === null ? reply('match', 0, true) : reply('match', 1, false);
    });
    render(<CatalogItemCombobox moneyUnit="IRR" selectedLabel="" onSelect={() => undefined} />);
    fireEvent.click(screen.getByRole('combobox'));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(100));

    scrollToEnd(screen.getByRole('listbox'));
    await waitFor(() => expect(loadPage).toHaveBeenCalledWith(expect.objectContaining({ search: '', afterCursor: 'all-cursor-0' })));
    fireEvent.change(screen.getByPlaceholderText('نام، کد کالا یا خدمت…'), { target: { value: 'match' } });
    await waitFor(() => expect(screen.getAllByRole('option')[0].textContent).toContain('match 0'), { timeout: 2000 });
    await act(async () => releaseStaleAppend());

    scrollToEnd(screen.getByRole('listbox'));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(130));
    const names = screen.getAllByRole('option').map((option) => option.querySelector('strong')?.textContent);
    expect(new Set(names).size).toBe(130);
    expect(names.every((name) => name?.startsWith('match '))).toBe(true);
    expect(loadPage).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'match', afterCursor: 'match-cursor-0' }));
  });
});
