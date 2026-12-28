import { type MessageDescriptor } from '@lingui/core';

import { type IconComponent } from '@/icons';

export type MenuNavChild = {
  label: MessageDescriptor;
  description: MessageDescriptor;
  href: string;
  external?: boolean;
  icon: IconComponent;
};
