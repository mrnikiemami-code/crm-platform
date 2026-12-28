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

// The browser SDK permits a single Replay instance per page. Once stopped,
// leave recordings off until reload rather than reuse a previous session.
let replayCreated = false;

export const SentryInitEffect = () => {
  const sentryConfig = useAtomStateValue(sentryConfigState);

  const currentUser = useAtomStateValue(currentUserState);
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);

  const [isSentryInitialized, setIsSentryInitialized] = useState(false);
  const { dsn, environment, release, tracesSampleRate } = sentryConfig ?? {};

  useEffect(() => {
    const reporting = getLocalReportingOptions(dsn, window.location.origin);

    if (!reporting) {
      return;
    }

    let active = true;
    let dispose: (() => void) | undefined;

    const initializeSentry = async () => {
      try {
        const {
          init,
          setUser,
          makeFetchTransport,
          browserTracingIntegration,
          replayIntegration,
          globalHandlersIntegration,
        } = await import('@sentry/react');

        if (!active) {
          return;
        }

        const replay = replayCreated
          ? undefined
          : replayIntegration({
              _experiments: {
                ignoreMutations: [
                  `[${SENTRY_REPLAY_IGNORE_MUTATIONS_ATTRIBUTE}]`,
                ],
              },
            });

        replayCreated = true;
        const client = init({
          environment: environment ?? undefined,
          release: release ?? undefined,
          ...reporting,
          transport: (options) => {
            const transport = makeFetchTransport(options);

            return {
              ...transport,
              send: (envelope) =>
                active ? transport.send(envelope) : Promise.resolve({}),
            };
          },
          // Firefox for iOS can throw from its injected YouTube quality script.
          ignoreErrors: [
            /^(?:TypeError: )?undefined is not an object \(evaluating 'window\.__firefox__\.refresh_youtube_quality_[A-Fa-f0-9]{32}'\)$/,
          ],
          integrations: [
            browserTracingIntegration({}),
            ...(replay ? [replay] : []),
            globalHandlersIntegration({
              onunhandledrejection: false, // handled in PromiseRejectionEffect
            }),
          ],
          tracesSampleRate:
            tracesSampleRate ?? DEFAULT_SENTRY_TRACES_SAMPLE_RATE,
          replaysSessionSampleRate: replay ? 0.1 : 0,
          replaysOnErrorSampleRate: replay ? 1.0 : 0,
        });

        if (client) {
          dispose = () => {
            setUser(null);
            client.getOptions().enabled = false;
            void replay?.stop();
            void client.close(1000);
          };
          setIsSentryInitialized(true);
        }
      } catch (error) {
        // oxlint-disable-next-line no-console
        console.error('Failed to initialize Sentry:', error);
      }
    };

    void initializeSentry();

    return () => {
      active = false;
      dispose?.();
      setIsSentryInitialized(false);
    };
  }, [dsn, environment, release, tracesSampleRate]);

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
