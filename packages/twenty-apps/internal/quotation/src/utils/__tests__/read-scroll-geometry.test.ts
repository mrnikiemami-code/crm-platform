import { describe, expect, it } from 'vitest';
import { isScrolledToEnd, readScrollGeometry } from 'src/utils/read-scroll-geometry';

const staleMirror = { scrollTop: 0, scrollHeight: 6594, clientHeight: 204 };
const atEnd = { scrollTop: 6390, scrollHeight: 6594, clientHeight: 204 };

describe('readScrollGeometry', () => {
  it('uses the geometry forwarded on a sandbox event instead of the stale element mirror', () => {
    const sandboxEvent = { type: 'scroll', detail: { type: 'scroll', ...atEnd }, ...atEnd, currentTarget: staleMirror };

    expect(readScrollGeometry(sandboxEvent)).toEqual(atEnd);
    expect(isScrolledToEnd(readScrollGeometry(sandboxEvent), 24)).toBe(true);
    expect(isScrolledToEnd(readScrollGeometry({ currentTarget: staleMirror }), 24)).toBe(false);
  });

  it('reads geometry carried on a wrapped native event', () => {
    expect(readScrollGeometry({ nativeEvent: { detail: atEnd }, currentTarget: staleMirror })).toEqual(atEnd);
    expect(readScrollGeometry({ nativeEvent: atEnd, detail: 0, currentTarget: staleMirror })).toEqual(atEnd);
  });

  it('falls back to the element for a plain browser scroll', () => {
    const element = { scrollTop: 4790, scrollHeight: 5000, clientHeight: 200 };

    expect(readScrollGeometry({ detail: 0, nativeEvent: { detail: 0 }, currentTarget: element })).toEqual(element);
    expect(isScrolledToEnd(readScrollGeometry({ currentTarget: element }), 24)).toBe(true);
    expect(isScrolledToEnd(readScrollGeometry({ currentTarget: { ...element, scrollTop: 100 } }), 24)).toBe(false);
  });

  it('ignores partial geometry and reports nothing when none is complete', () => {
    expect(readScrollGeometry({ detail: { scrollTop: 6390 }, currentTarget: staleMirror })).toEqual(staleMirror);
    expect(readScrollGeometry({ detail: { scrollTop: Number.NaN, scrollHeight: 1, clientHeight: 1 } })).toBeNull();
    expect(readScrollGeometry(null)).toBeNull();
    expect(isScrolledToEnd(null, 24)).toBe(false);
  });
});
