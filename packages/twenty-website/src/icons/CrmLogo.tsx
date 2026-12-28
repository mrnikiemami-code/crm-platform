import Image from 'next/image';

// The same approved local mark used by the CRM application.
export function CrmLogo({ sizePx = 40 }: { sizePx?: number }) {
  return (
    <Image alt="" height={sizePx} src="/crm.svg" unoptimized width={sizePx} />
  );
}
