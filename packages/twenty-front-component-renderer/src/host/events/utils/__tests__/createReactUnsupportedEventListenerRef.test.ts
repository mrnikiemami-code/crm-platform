import { createReactUnsupportedEventListenerRef } from '../createReactUnsupportedEventListenerRef';

describe('createReactUnsupportedEventListenerRef', () => {
  it('should forward focusin events to the latest handler', () => {
    const initialHandler = jest.fn();
    const handlersRef = { current: { focusin: initialHandler } };
    const ref = createReactUnsupportedEventListenerRef(handlersRef);
    const node = document.createElement('div');

    ref(node);
    node.dispatchEvent(new Event('focusin'));

    expect(initialHandler).toHaveBeenCalledTimes(1);

    const replacementHandler = jest.fn();
    handlersRef.current = { focusin: replacementHandler };
    node.dispatchEvent(new Event('focusin'));

    expect(initialHandler).toHaveBeenCalledTimes(1);
    expect(replacementHandler).toHaveBeenCalledTimes(1);
  });

  it('forwards non-bubbling native scroll and scrollend on the attached element only', () => {
    const scroll = jest.fn();
    const scrollend = jest.fn();
    const ref = createReactUnsupportedEventListenerRef({ current: { scroll, scrollend } });
    const node = document.createElement('div');
    const child = document.createElement('div');
    node.append(child);
    ref(node);
    child.dispatchEvent(new Event('scroll'));
    expect(scroll).not.toHaveBeenCalled();
    node.dispatchEvent(new Event('scroll'));
    node.dispatchEvent(new Event('scrollend'));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scrollend).toHaveBeenCalledTimes(1);
    ref(null);
    node.dispatchEvent(new Event('scrollend'));
    expect(scrollend).toHaveBeenCalledTimes(1);
  });

  it('should ignore events without a registered handler', () => {
    const ref = createReactUnsupportedEventListenerRef({ current: {} });
    const node = document.createElement('div');

    ref(node);

    expect(() => node.dispatchEvent(new Event('focusout'))).not.toThrow();
  });

  it('should stop forwarding after the node detaches', () => {
    const focusinHandler = jest.fn();
    const ref = createReactUnsupportedEventListenerRef({
      current: { focusin: focusinHandler },
    });
    const node = document.createElement('div');

    ref(node);
    ref(null);
    node.dispatchEvent(new Event('focusin'));

    expect(focusinHandler).not.toHaveBeenCalled();
  });

  it('should move listeners when the node changes', () => {
    const focusinHandler = jest.fn();
    const ref = createReactUnsupportedEventListenerRef({
      current: { focusin: focusinHandler },
    });
    const firstNode = document.createElement('div');
    const secondNode = document.createElement('div');

    ref(firstNode);
    ref(secondNode);
    firstNode.dispatchEvent(new Event('focusin'));
    secondNode.dispatchEvent(new Event('focusin'));

    expect(focusinHandler).toHaveBeenCalledTimes(1);
  });
});
