import { useMountCommand } from '@/command-menu-item/engine-command/hooks/useMountCommand';
import { headlessCommandContextApisState } from '@/command-menu-item/engine-command/states/headlessCommandContextApisState';
import { ContextStoreComponentInstanceContext } from '@/context-store/states/contexts/ContextStoreComponentInstanceContext';
import { useAvailableComponentInstanceIdOrThrow } from '@/ui/utilities/state/component-state/hooks/useAvailableComponentInstanceIdOrThrow';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { styled } from '@linaria/react';
import { t } from '@lingui/core/macro';
import { IconTrash } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { EngineComponentKey } from '~/generated-metadata/graphql';

const StyledButtonContainer = styled.div`
  flex-shrink: 0;

  @media print {
    display: none;
  }
`;

type RecordTableDeleteButtonProps = {
  recordTableId: string;
  recordIds: string[];
  disabled?: boolean;
};

// Both the index header and embedded tables use the same native delete command.
export const RecordTableDeleteButton = ({
  recordTableId,
  recordIds,
  disabled = false,
}: RecordTableDeleteButtonProps) => {
  const contextStoreInstanceId = useAvailableComponentInstanceIdOrThrow(
    ContextStoreComponentInstanceContext,
  );
  const mountedCommands = useAtomStateValue(headlessCommandContextApisState);
  const mountCommand = useMountCommand();
  const deleteCommandId = `${contextStoreInstanceId}-delete-selected-records`;
  const isDisabled =
    disabled || recordIds.length === 0 || mountedCommands.has(deleteCommandId);

  return (
    <StyledButtonContainer data-globally-prevent-click-outside>
      <Button
        startIcon={<IconTrash />}
        size="sm"
        variant="solid"
        color="danger"
        disabled={isDisabled}
        onClick={() => {
          if (isDisabled) {
            return;
          }

          return mountCommand({
            engineCommandId: deleteCommandId,
            contextStoreInstanceId,
            engineComponentKey: EngineComponentKey.DELETE_RECORDS,
            explicitTableSelection: {
              recordIndexId: recordTableId,
              recordIds: [...new Set(recordIds)],
            },
          });
        }}
      >
        {t`Delete`}
      </Button>
    </StyledButtonContainer>
  );
};
