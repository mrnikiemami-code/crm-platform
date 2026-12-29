import { getSiteUrl } from './get-site-url';
import { serializeJsonLd } from './serialize-json-ld';

export type JsonLdProps = {
  data: Record<string, unknown> | null;
};

export function JsonLd({ data }: JsonLdProps) {
  if (data === null || getSiteUrl() === undefined) return null;

  return (
    <script
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
      type="application/ld+json"
    />
  );
}
