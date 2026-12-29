import { Select } from '@/ui/input/components/Select';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createStore, Provider as JotaiProvider } from 'jotai';
import { type ReactNode } from 'react';

describe('Select with remote search', () => {
  it('searches inside the dropdown and loads another page only near the scroll end', async () => {
    const onOpenChange = jest.fn();
    const onSearchChange = jest.fn();
    const onLoadMore = jest.fn();
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <I18nProvider i18n={i18n}>
        <JotaiProvider store={createStore()}>{children}</JotaiProvider>
      </I18nProvider>
    );

    render(
      <Select
        dropdownId="remote-select"
        options={[
          { label: 'Leave unchanged', value: 'keep' },
          { label: 'Employee One', value: 'member-1' },
        ]}
        value="keep"
        withSearchInput
        remoteSearch={{
          onOpenChange,
          onSearchChange,
          onLoadMore,
          hasMore: true,
          loading: false,
        }}
      />,
      { wrapper: Wrapper },
    );

    expect(onOpenChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('Leave unchanged'));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(true));
    await userEvent.type(await screen.findByPlaceholderText('Search'), 'later');
    expect(onSearchChange).toHaveBeenLastCalledWith('later');

    const scrollContainer = screen
      .getByRole('option', { name: 'Employee One' })
      .closest('[role="listbox"]')?.parentElement;
    if (!scrollContainer) {
      throw new Error('Missing scroll container');
    }
    Object.defineProperties(scrollContainer, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 200 },
      scrollTop: { configurable: true, writable: true, value: 200 },
    });

    fireEvent.scroll(scrollContainer);
    expect(onLoadMore).not.toHaveBeenCalled();

    scrollContainer.scrollTop = 790;
    fireEvent.scroll(scrollContainer);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });
});

describe('Select with preloaded local options', () => {
  it('opens while a single option is loading and keeps local search after the list arrives', async () => {
    const store = createStore();
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <I18nProvider i18n={i18n}>
        <JotaiProvider store={store}>{children}</JotaiProvider>
      </I18nProvider>
    );
    const keep = { value: 'keep', label: 'Leave unchanged' };
    const { rerender } = render(
      <Select
        dropdownId="local-preload"
        options={[keep]}
        value="keep"
        withSearchInput
        optionsStatus={{ loading: true }}
      />,
      { wrapper: Wrapper },
    );

    await userEvent.click(screen.getByText('Leave unchanged'));
    expect(await screen.findByRole('status')).toHaveTextContent('Loading');

    rerender(
      <Select
        dropdownId="local-preload"
        options={[
          keep,
          { value: 'sales', label: 'Sales' },
          { value: 'admin', label: 'Admin' },
        ]}
        value="keep"
        withSearchInput
        optionsStatus={{ loading: false }}
      />,
    );

    await userEvent.type(await screen.findByPlaceholderText('Search'), 'Sales');
    expect(screen.getByRole('option', { name: 'Sales' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument();
  });
});
