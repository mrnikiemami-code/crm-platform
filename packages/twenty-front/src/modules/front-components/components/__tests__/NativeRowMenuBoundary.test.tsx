import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NativeRowMenuBoundary } from '@/front-components/components/NativeSettingsTableHost';

describe('native host row menu boundary', () => {
  afterEach(cleanup);
  it('dismisses from the real document without swallowing the outside action', () => {
    const close = jest.fn();
    const outside = jest.fn();
    render(<><NativeRowMenuBoundary data-state="open"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button><button role="menuitem">Edit</button></NativeRowMenuBoundary><button onClick={outside}>Outside</button></>);
    fireEvent.pointerDown(screen.getByRole('menuitem'));
    expect(close).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText('Outside'));
    fireEvent.click(screen.getByText('Outside'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(outside).toHaveBeenCalledTimes(1);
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
  it('dismisses from a mounted menu node even when data-state stays closed', () => {
    const close = jest.fn();
    render(<><NativeRowMenuBoundary data-state="closed"><button data-row-menu-dismiss="true" style={{ display: "none" }} onClick={close} /><button aria-haspopup="menu">Menu</button><div role="menu"><button role="menuitem">Edit</button></div></NativeRowMenuBoundary><button>Outside</button></>);
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
