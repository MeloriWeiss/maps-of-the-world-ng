export type {
  BaseRoute,
  BaseRouteData,
  BaseRoutes,
} from '../interfaces/base-routes';
export * from './services';
export type { HasChanges } from './interfaces/has-changes';
export { confirmUnsavedChanges } from './guards/confirm-unsaved-changes.guard';
