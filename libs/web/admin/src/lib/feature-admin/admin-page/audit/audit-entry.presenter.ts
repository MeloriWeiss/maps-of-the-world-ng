import type { AdminAuditDto } from '@wm/web/data-access/admin';

/** Данные записи аудита, подготовленные для показа в таблице. */
export interface AdminAuditViewModel extends AdminAuditDto {
  actionLabel: string;
  targetLabel: string;
  changeLabel: string | null;
}

const targetTypeLabels: Record<string, string> = {
  USER: 'admin.audit.user',
  MAP: 'admin.audit.map',
  TEXTURE_PACK: 'admin.audit.pack',
  FORUM_DISCUSSION: 'admin.audit.topic',
  forum: 'admin.audit.topic',
  'forum-comment': 'admin.audit.message',
};

const roleLabels: Record<string, string> = {
  USER: 'admin.audit.user',
  ADMIN: 'admin.audit.admin',
  SUPER_ADMIN: 'admin.audit.superAdmin',
};

const statusLabels: Record<string, string> = {
  ACTIVE: 'admin.audit.active',
  BLOCKED: 'admin.audit.blocked',
};

/** Подготавливает запись аудита к отображению в панели администратора. */
export const presentAdminAuditEntry = (
  item: AdminAuditDto,
  translateLabel: (key: string) => string,
): AdminAuditViewModel => ({
  ...item,
  actionLabel: actionLabel(item, translateLabel),
  targetLabel: targetLabel(item, translateLabel),
  changeLabel: changeLabel(item, translateLabel),
});

const actionLabel = (
  item: AdminAuditDto,
  translateLabel: (key: string) => string,
) => {
  if (item.action === 'forum.moderate')
    return translateLabel('admin.audit.topicChanged');
  if (item.action === 'forum.comment.hide')
    return translateLabel('admin.audit.messageHidden');
  if (item.action === 'forum.comment.restore')
    return translateLabel('admin.audit.messageRestored');
  if (item.action === 'USER_ROLE_CHANGED')
    return translateLabel('admin.audit.roleChanged');
  if (item.action === 'USER_STATUS_CHANGED')
    return translateLabel('admin.audit.statusChanged');
  if (item.action === 'CONTENT_VISIBILITY_CHANGED') {
    return detailValue(item.details, 'isHidden') === true
      ? translateLabel('admin.audit.contentHidden')
      : translateLabel('admin.audit.contentRestored');
  }
  return item.action;
};

const targetLabel = (
  item: AdminAuditDto,
  translateLabel: (key: string) => string,
) => {
  const type = translateLabel(
    targetTypeLabels[item.targetType] ?? item.targetType,
  );
  return item.targetName
    ? `${type} «${item.targetName}»`
    : `${type} #${item.targetId}`;
};

const changeLabel = (
  item: AdminAuditDto,
  translateLabel: (key: string) => string,
) => {
  if (item.action === 'forum.moderate') {
    const pinned = detailValue(item.details, 'isPinned');
    const closed = detailValue(item.details, 'isClosed');
    return (
      [
        typeof pinned === 'boolean'
          ? pinned
            ? translateLabel('admin.audit.pinned')
            : translateLabel('admin.audit.unpinned')
          : '',
        typeof closed === 'boolean'
          ? closed
            ? translateLabel('admin.audit.closed')
            : translateLabel('admin.audit.open')
          : '',
      ]
        .filter(Boolean)
        .join(', ') || null
    );
  }
  if (item.action === 'USER_ROLE_CHANGED') {
    const role = detailValue(item.details, 'role');
    return typeof role === 'string'
      ? `${translateLabel('admin.audit.newRole')}: ${translateLabel(roleLabels[role] ?? role)}`
      : null;
  }
  if (item.action === 'USER_STATUS_CHANGED') {
    const status = detailValue(item.details, 'status');
    return typeof status === 'string'
      ? `${translateLabel('admin.audit.newStatus')}: ${translateLabel(statusLabels[status] ?? status)}`
      : null;
  }
  return null;
};

const detailValue = (details: unknown, key: string): unknown => {
  if (!isUnknownRecord(details)) return undefined;
  return details[key];
};

const isUnknownRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
