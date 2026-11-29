import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  NativeActionBoundary,
  NativeRowMenuBoundary,
} from '@/front-components/components/NativeSettingsTableHost';

describe('native host row menu boundary', () => {
  afterEach(cleanup);
  it('dismisses from the real document without swallowing the outside action', async () => {
    const close = jest.fn();
    const outside = jest.fn();
    render(<><NativeRowMenuBoundary data-state="open"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button><button role="menuitem">Edit</button></NativeRowMenuBoundary><button onClick={outside}>Outside</button></>);
    fireEvent.pointerDown(screen.getByRole('menuitem'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(close).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText('Outside'));
    fireEvent.click(screen.getByText('Outside'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(close).toHaveBeenCalledTimes(1);
    expect(outside).toHaveBeenCalledTimes(1);
  });
  // Unmounting the guest menu while the browser is still dispatching the press
  // leaves the worker's commit unfinished and the component inert. The ledger's
  // own dismiss button answers presses inside it, so the host must stay out.
  it('never answers a press inside the ledger from the host boundary', async () => {
    const close = jest.fn();
    render(
      <div className="ul-root">
        <NativeRowMenuBoundary data-state="open">
          <button data-row-menu-dismiss="true" style={{ display: 'none' }} onClick={close} />
          <button aria-haspopup="menu">Menu</button>
          <div role="menu"><button role="menuitem">Edit</button></div>
        </NativeRowMenuBoundary>
        <button data-ledger-menu-dismiss="true" onClick={close}>بستن منو</button>
        <div className="ul-name">کیلوگرم</div>
      </div>,
    );
    fireEvent.pointerDown(screen.getByText('کیلوگرم'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(close).not.toHaveBeenCalled();
  });
  it('restores trigger focus on Escape and ignores outside clicks after the menu unmounts', () => {
    const close = jest.fn();
    const view = render(<NativeRowMenuBoundary data-state="open"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button><button role="menuitem">Edit</button></NativeRowMenuBoundary>);
    screen.getByRole('menuitem').focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByText('Menu'));
    view.rerender(<NativeRowMenuBoundary data-state="closed"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button></NativeRowMenuBoundary>);
    fireEvent.pointerDown(document.body);
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('dismisses from a mounted menu node even when data-state stays closed', async () => {
    const close = jest.fn();
    render(<><NativeRowMenuBoundary data-state="closed"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button><div role="menu"><button role="menuitem">Edit</button></div></NativeRowMenuBoundary><button>Outside</button></>);
    fireEvent.pointerDown(screen.getByText('Outside'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('re-activates a menu item on the next task so the guest worker receives it', async () => {
    const onEdit = jest.fn();
    render(<NativeRowMenuBoundary data-state="open"><button aria-haspopup="menu">Menu</button><button role="menuitem" onClick={onEdit}>Edit</button></NativeRowMenuBoundary>);
    const menuItem = screen.getByRole('menuitem');
    const pointerDown = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
    expect(menuItem.dispatchEvent(pointerDown)).toBe(false);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    expect(menuItem.dispatchEvent(click)).toBe(false);
    expect(onEdit).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
  it('closes a mounted dialog from Escape because the guest never sees host keys', () => {
    const onClose = jest.fn();
    render(
      <>
        <NativeRowMenuBoundary data-state="closed">
          <button aria-haspopup="menu">Menu</button>
        </NativeRowMenuBoundary>
        <div role="dialog">
          <button className="fs-dialog-close" onClick={onClose}>×</button>
        </div>
      </>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('does not swallow a disabled menu activation', () => {
    const onEdit = jest.fn();
    render(<NativeRowMenuBoundary data-state="open"><button aria-haspopup="menu">Menu</button><button role="menuitem" disabled onClick={onEdit}>Delete</button></NativeRowMenuBoundary>);
    fireEvent.click(screen.getByRole('menuitem'));
    expect(onEdit).not.toHaveBeenCalled();
  });
  it('does not intercept unrelated menus or replay a click in sibling boundaries', async () => {
    const own = jest.fn();
    const unrelated = jest.fn();
    render(
      <>
        <NativeRowMenuBoundary data-state="closed"><button aria-haspopup="menu">First</button></NativeRowMenuBoundary>
        <NativeRowMenuBoundary data-state="open"><button aria-haspopup="menu">Second</button><div role="menu"><button role="menuitem" onClick={own}>Own</button></div></NativeRowMenuBoundary>
        <button role="menuitem" onClick={unrelated}>Unrelated</button>
      </>,
    );
    const outside = screen.getByText('Unrelated');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    expect(outside.dispatchEvent(click)).toBe(true);
    expect(unrelated).toHaveBeenCalledTimes(1);
    const item = screen.getByText('Own');
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(own).toHaveBeenCalledTimes(1);
  });
});

describe('native host action boundary', () => {
  afterEach(cleanup);
  const dialogWithActions = (onClose: () => void, onSave: () => void) => (
    <NativeActionBoundary>
      <div role="dialog" aria-modal="true">
        <button className="fs-dialog-close" aria-label="بستن" onClick={onClose}>×</button>
        <button className="tax-btn" onClick={onSave}>ذخیره</button>
      </div>
    </NativeActionBoundary>
  );
  it('closes a dialog from Escape because the guest never sees host keys', async () => {
    const onClose = jest.fn();
    render(dialogWithActions(onClose, jest.fn()));
    fireEvent.keyDown(document, { key: 'Escape' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('re-activates a dialog button on the next task so the guest worker receives it', async () => {
    const onSave = jest.fn();
    render(dialogWithActions(jest.fn(), onSave));
    const save = screen.getByText('ذخیره');
    expect(save.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))).toBe(false);
    expect(save.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
  it('leaves buttons outside the boundary and disabled controls alone', async () => {
    const outside = jest.fn();
    render(
      <>
        <NativeActionBoundary><div role="dialog"><button disabled>حذف</button></div></NativeActionBoundary>
        <button onClick={outside}>Outside</button>
      </>,
    );
    const outsideButton = screen.getByText('Outside');
    expect(outsideButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(true);
    expect(outside).toHaveBeenCalledTimes(1);
    const disabled = screen.getByText('حذف');
    disabled.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(disabled.getAttribute('disabled')).not.toBeNull();
  });
});
