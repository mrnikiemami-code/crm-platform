'use client';

import { useMemo, useState, type ReactNode } from 'react';

import { useWebsiteShellConfig } from '@/platform/WebsiteShellConfigProvider';

import { ContactCalModal } from './ContactCalModal';
import { ContactCalModalContext } from './contact-cal-modal-context';

export function ContactCalModalRoot({ children }: { children: ReactNode }) {
  const { calLink } = useWebsiteShellConfig();
  const [isOpen, setIsOpen] = useState(false);
  const contextValue = useMemo(
    () => ({
      isAvailable: calLink !== undefined,
      openContactCalModal: () => {
        if (calLink) setIsOpen(true);
      },
    }),
    [calLink],
  );

  return (
    <ContactCalModalContext.Provider value={contextValue}>
      {children}
      {isOpen && calLink !== undefined && (
        <ContactCalModal
          calLink={calLink}
          onClose={() => setIsOpen(false)}
          open={isOpen}
        />
      )}
    </ContactCalModalContext.Provider>
  );
}
