import type { Bounds } from './quadtree.interface';

/** Согласованный снимок области мира и масштаба для отложенных потребителей камеры. */
export interface WorkshopViewport {
  bounds: Bounds;
  zoom: number;
}
