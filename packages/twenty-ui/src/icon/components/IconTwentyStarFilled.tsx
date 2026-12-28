import CrmStarFilledSvg from '@assets/icons/crm-star-filled.svg?react';
import { type IconComponentProps } from '@ui/icon/types/IconComponent';
import { useTheme } from '@ui/theme-constants';

type CrmStarFilledProps = Pick<IconComponentProps, 'size' | 'stroke'>;

export const IconTwentyStarFilled = (props: CrmStarFilledProps) => {
  const theme = useTheme();
  const size = props.size ?? 24;
  const stroke = props.stroke ?? theme.icon.stroke.md;

  return (
    <CrmStarFilledSvg height={size} width={size} strokeWidth={stroke} />
  );
};
