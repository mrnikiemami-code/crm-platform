import { isBlockedOutboundHost } from 'twenty-shared/utils';

const blocked = (value: unknown): boolean => {
  try {
    const url = new URL(
      value instanceof Request ? value.url : String(value),
      document.baseURI,
    );

    return isBlockedOutboundHost(url.hostname);
  } catch {
    // Preserve native URL validation and overload handling.
    return false;
  }
};

// Browser image loads do not pass through fetch or XMLHttpRequest.
// Keep the policy local to image elements, including detached preloaders.
const safeImageSource = (value: unknown) =>
  blocked(value)
    ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
    : value;

const imagePrototype = HTMLImageElement.prototype;
const imageSrc = Object.getOwnPropertyDescriptor(imagePrototype, 'src');

if (imageSrc?.set && imageSrc.configurable) {
  const setSrc = imageSrc.set;

  Object.defineProperty(imagePrototype, 'src', {
    ...imageSrc,
    set(value: string) {
      Reflect.apply(setSrc, this, [safeImageSource(value)]);
    },
  });
}

Object.defineProperty(imagePrototype, 'setAttribute', {
  configurable: true,
  writable: true,
  value: new Proxy(imagePrototype.setAttribute, {
    apply(setAttribute, receiver, args: unknown[]) {
      if (
        args.length >= 2 &&
        typeof args[0] === 'string' &&
        args[0].toLowerCase() === 'src'
      ) {
        args[1] = safeImageSource(args[1]);
      }

      return Reflect.apply(setAttribute, receiver, args);
    },
  }),
});

const denied = () =>
  new DOMException('Destination blocked by outbound policy', 'SecurityError');

window.fetch = new Proxy(window.fetch, {
  apply(fetch, receiver, args: unknown[]) {
    if (blocked(args[0])) {
      return Promise.reject(denied());
    }

    return Reflect.apply(fetch, receiver, args);
  },
});

XMLHttpRequest.prototype.open = new Proxy(XMLHttpRequest.prototype.open, {
  apply(open, receiver, args: unknown[]) {
    if (blocked(args[1])) {
      throw denied();
    }

    return Reflect.apply(open, receiver, args);
  },
});

if (navigator.sendBeacon) {
  navigator.sendBeacon = new Proxy(navigator.sendBeacon, {
    apply(send, receiver, args: unknown[]) {
      return !blocked(args[0]) && Reflect.apply(send, receiver, args);
    },
  });
}

for (const key of [
  'WebSocket',
  'EventSource',
  'Worker',
  'SharedWorker',
] as const) {
  const constructor = Reflect.get(window, key);

  if (typeof constructor === 'function') {
    Reflect.set(
      window,
      key,
      new Proxy(constructor, {
        construct(target, args, newTarget) {
          if (blocked(args[0])) {
            throw denied();
          }

          return Reflect.construct(target, args, newTarget);
        },
      }),
    );
  }
}

window.open = new Proxy(window.open, {
  apply(open, receiver, args: unknown[]) {
    return blocked(args[0]) ? null : Reflect.apply(open, receiver, args);
  },
});

const guardLink = (event: MouseEvent) => {
  const link = event
    .composedPath()
    .find(
      (item) => item instanceof Element && item.matches('a[href], area[href]'),
    );

  if (link instanceof Element && blocked(link.getAttribute('href'))) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
};

window.addEventListener('click', guardLink, true);
window.addEventListener('auxclick', guardLink, true);

window.addEventListener(
  'submit',
  (event) => {
    const form = event.target;

    if (
      form instanceof HTMLFormElement &&
      blocked(event.submitter?.getAttribute('formaction') ?? form.action)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

const navigationApi = (window as Window & { navigation?: EventTarget })
  .navigation;

navigationApi?.addEventListener('navigate', (event) => {
  const { destination } = event as Event & { destination: { url: string } };

  if (event.cancelable && blocked(destination.url)) {
    event.preventDefault();
  }
});
