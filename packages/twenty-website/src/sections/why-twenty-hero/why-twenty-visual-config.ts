import { paletteColorNumber } from '@/tokens';

import { type HalftoneModelProps } from '@/platform/visuals/rigs/HalftoneModel';

// Neutral CRM mark, with the existing halftone animation and drag.
export const WHY_TWENTY_HERO: Pick<
  HalftoneModelProps,
  'modelUrl' | 'settings' | 'initialPose'
> = {
  modelUrl: '/models/crm-mark.glb',
  settings: {
    previewDistance: 6,
    halftone: {
      variant: 'band',
      dashColor: paletteColorNumber('white'),
    },
    animation: {
      autoSpeed: 0.1,
      followDragEnabled: true,
    },
  },
  initialPose: {
    autoElapsed: 11.408300000000029,
    rotateElapsed: 0,
    rotationX: -0.30530352681215056,
    rotationY: 0.35,
    rotationZ: 0,
    targetRotationX: -0.5363124999999984,
    targetRotationY: 0.35,
    timeElapsed: 45.72360000009537,
  },
};
