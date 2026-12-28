// CSP restricts resources and forms, but does not cover top-level links.
const isLocalNavigation = (destination: string) => {
  if (destination === 'about:blank') {
    return true;
  }

  try {
    const url = new URL(destination, document.baseURI);

    return (
      url.origin === window.location.origin &&
      ['http:', 'https:', 'blob:'].includes(url.protocol)
    );
  } catch {
    return false;
  }
};

const guardLink = (event: MouseEvent) => {
  const link = event
    .composedPath()
    .find(
      (item) => item instanceof Element && item.matches('a[href], area[href]'),
    );

  if (
    link instanceof Element &&
    !isLocalNavigation(link.getAttribute('href') ?? '')
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
};

window.addEventListener('click', guardLink, true);
window.addEventListener('auxclick', guardLink, true);

window.open = new Proxy(window.open, {
  apply(open, receiver, args: unknown[]) {
    if (!isLocalNavigation(String(args[0] ?? ''))) {
      return null;
    }

    return Reflect.apply(open, receiver, args);
  },
});

// Supported browsers also expose script-initiated same-tab navigations.
const navigationApi = (window as Window & { navigation?: EventTarget })
  .navigation;

navigationApi?.addEventListener('navigate', (event) => {
  const { destination } = event as Event & { destination: { url: string } };

  if (event.cancelable && !isLocalNavigation(destination.url)) {
    event.preventDefault();
  }
});

export {};
