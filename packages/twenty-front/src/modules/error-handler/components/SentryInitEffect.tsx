import { currentUserState } from '@/auth/states/currentUserState';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { sentryConfigState } from '@/client-config/states/sentryConfigState';
import { DEFAULT_SENTRY_TRACES_SAMPLE_RATE } from '@/error-handler/constants/DefaultSentryTracesSampleRate';
import { SENTRY_REPLAY_IGNORE_MUTATIONS_ATTRIBUTE } from '@/error-handler/constants/SentryReplayIgnoreMutationsAttribute';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { useEffect, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import { getLocalReportingOptions } from '@/error-handler/utils/getLocalReportingOptions';

export const SentryInitEffect = () => {
  const sentryConfig = useAtomStateValue(sentryConfigState);

  const currentUser = useAtomStateValue(currentUserState);
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);

  const [isSentryInitialized, setIsSentryInitialized] = useState(false);
  const [isSentryInitializing, setIsSentryInitializing] = useState(false);

  useEffect(() => {
    const reporting = getLocalReportingOptions(
      sentryConfig?.dsn,
      window.location.origin,
    );

    const initializeSentry = async () => {
      if (reporting && !isSentryInitialized && !isSentryInitializing) {
        setIsSentryInitializing(true);

        try {
          const {
            init,
            browserTracingIntegration,
            replayIntegration,
            globalHandlersIntegration,
          } = await import('@sentry/react');

          init({
            environment: sentryConfig?.environment ?? undefined,
            release: sentryConfig?.release ?? undefined,
            ...reporting,
            // Firefox for iOS can throw from its injected YouTube quality script.
            ignoreErrors: [
              /^(?:TypeError: )?undefined is not an object \(evaluating 'window\.__firefox__\.refresh_youtube_quality_[A-Fa-f0-9]{32}'\)$/,
            ],
            integrations: [
              browserTracingIntegration({}),
              replayIntegration({
                _experiments: {
                  ignoreMutations: [
                    `[${SENTRY_REPLAY_IGNORE_MUTATIONS_ATTRIBUTE}]`,
                  ],
                },
              }),
              globalHandlersIntegration({
                onunhandledrejection: false, // handled in PromiseRejectionEffect
              }),
            ],
            tracesSampleRate:
              sentryConfig?.tracesSampleRate ??
              DEFAULT_SENTRY_TRACES_SAMPLE_RATE,
            replaysSessionSampleRate: 0.1,
            replaysOnErrorSampleRate: 1.0,
          });

          setIsSentryInitialized(true);
        } catch (error) {
          // oxlint-disable-next-line no-console
          console.error('Failed to initialize Sentry:', error);
        } finally {
          setIsSentryInitializing(false);
        }
      }
    };

    initializeSentry();
  }, [sentryConfig, isSentryInitialized, isSentryInitializing]);

  useEffect(() => {
    if (!isSentryInitialized) {
      return;
    }

    let cancelled = false;
    const updateSentryUser = async () => {
      try {
        const { setUser } = await import('@sentry/react');

        if (cancelled) {
          return;
        }

        const reporting = getLocalReportingOptions(
          sentryConfig?.dsn,
          window.location.origin,
        );

        if (!reporting || !isDefined(currentUser)) {
          setUser(null);

          return;
        }

        setUser({
          id: currentUser.id,
          workspaceId: currentWorkspace?.id,
          workspaceMemberId: currentWorkspaceMember?.id,
        });
      } catch (error) {
        // oxlint-disable-next-line no-console
        console.error('Failed to update Sentry user:', error);
      }
    };

    void updateSentryUser();

    return () => {
      cancelled = true;
    };
  }, [
    sentryConfig?.dsn,
    isSentryInitialized,
    currentUser,
    currentWorkspace,
    currentWorkspaceMember,
  ]);

  return <></>;
};
