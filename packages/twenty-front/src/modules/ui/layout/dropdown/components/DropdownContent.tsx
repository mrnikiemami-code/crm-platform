import { GenericDropdownContentWidth } from '@/ui/layout/dropdown/constants/GenericDropdownContentWidth';
import { styled } from '@linaria/react';
import { type Ref, forwardRef } from 'react';

const StyledInternalBaseDropdownContent = styled.div<{
  widthInPixels: number;
  fullWidth: boolean;
}>`
  display: flex;

  flex-direction: column;
  height: 100%;
  width: ${({ widthInPixels, fullWidth }) =>
    fullWidth ? '100%' : `${widthInPixels}px`};
`;

export const DropdownContent = forwardRef(
  (
    {
      children,
      widthInPixels = GenericDropdownContentWidth.Medium,
      fullWidth = false,
      selectDisabled = false,
    }: React.PropsWithChildren<{
      widthInPixels?: number;
      fullWidth?: boolean;
      selectDisabled?: boolean;
    }>,
    ref: Ref<HTMLDivElement>,
  ) => {
    return (
      <StyledInternalBaseDropdownContent
        data-select-disable={selectDisabled}
        widthInPixels={widthInPixels}
        fullWidth={fullWidth}
        ref={ref}
      >
        {children}
      </StyledInternalBaseDropdownContent>
    );
  },
);
