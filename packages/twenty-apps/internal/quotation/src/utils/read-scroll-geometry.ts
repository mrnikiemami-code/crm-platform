export type ScrollGeometry = {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;

const readComplete = (source: Record<string, unknown> | null): ScrollGeometry | null => {
  if (source === null) return null;
  const { scrollTop, scrollHeight, clientHeight } = source;
  const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

  return isFiniteNumber(scrollTop) && isFiniteNumber(scrollHeight) && isFiniteNumber(clientHeight)
    ? { scrollTop, scrollHeight, clientHeight }
    : null;
};

// In the sandbox the handler receives the forwarded event itself (no nativeEvent);
// its geometry is the host's. The remote element mirrors layout but not the
// scroll position, so it is only the last resort for real browser events.
export const readScrollGeometry = (event: unknown): ScrollGeometry | null => {
  const record = asRecord(event);
  const native = asRecord(record?.nativeEvent);

  return (
    readComplete(asRecord(record?.detail)) ??
    readComplete(asRecord(native?.detail)) ??
    readComplete(record) ??
    readComplete(native) ??
    readComplete(asRecord(record?.currentTarget))
  );
};

export const isScrolledToEnd = (geometry: ScrollGeometry | null, threshold: number): boolean =>
  geometry !== null && geometry.scrollTop + geometry.clientHeight >= geometry.scrollHeight - threshold;
