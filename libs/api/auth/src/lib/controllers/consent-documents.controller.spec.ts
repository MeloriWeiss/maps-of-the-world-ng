import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { UserRole } from '@wm/shared/users';
import { RolesGuard } from '../roles';
import { ConsentDocumentsController } from './consent-documents.controller';

/** Проверяет настоящие метаданные ролей контроллера тем же guard, который используется API. */
describe('права управления редакциями согласия', () => {
  const guard = new RolesGuard(new Reflector());
  it.each([
    [UserRole.user, 'versions', false],
    [UserRole.admin, 'versions', true],
    [UserRole.superAdmin, 'versions', true],
    [UserRole.user, 'publish', false],
    [UserRole.admin, 'publish', false],
    [UserRole.superAdmin, 'publish', true],
    [UserRole.user, 'restore', false],
    [UserRole.admin, 'restore', false],
    [UserRole.superAdmin, 'restore', true],
  ] as const)('%s: %s -> %s', (role, method, allowed) => {
    const context = new ExecutionContextHost(
      [{ user: { role } }],
      ConsentDocumentsController,
      ConsentDocumentsController.prototype[method],
    );
    expect(guard.canActivate(context)).toBe(allowed);
  });
});
