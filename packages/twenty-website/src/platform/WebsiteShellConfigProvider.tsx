'use client';

import { createContext, type ReactNode, useContext } from 'react';

import { type WebsiteShellConfig } from './website-shell-config';

const WebsiteShellContext = createContext<WebsiteShellConfig>({});

export function WebsiteShellConfigProvider({
  config,
  children,
}: {
  config: WebsiteShellConfig;
  children: ReactNode;
}) {
  return (
    <WebsiteShellContext.Provider value={config}>
      {children}
    </WebsiteShellContext.Provider>
  );
}

// A component rendered independently has no implicit external links.
export const useWebsiteShellConfig = () => useContext(WebsiteShellContext);
