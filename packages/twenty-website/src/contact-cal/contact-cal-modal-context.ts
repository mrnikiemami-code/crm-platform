'use client';

import { createContext } from 'react';

export type ContactCalModalContextValue = {
  isAvailable: boolean;
  openContactCalModal: () => void;
};

export const ContactCalModalContext =
  createContext<ContactCalModalContextValue | null>(null);
