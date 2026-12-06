import type { WorldTextureAssignment } from '@wm/shared/workshop';
import type { WorldLandRun, WorldMarker } from './world-geography';

/** Участок поверхности с уже выбранным вариантом оформления. */
export interface WorldSurfaceRun extends WorldLandRun {
  texture: WorldTextureAssignment | undefined;
}

/** Один редактируемый объект с воспроизводимо выбранной текстурой. */
export interface WorldMarkerPlacement {
  texture: WorldTextureAssignment;
  marker: WorldMarker;
}
