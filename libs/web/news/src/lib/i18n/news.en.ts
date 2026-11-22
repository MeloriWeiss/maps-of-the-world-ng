import type { NEWS_RU } from './news.ru';

/** Английские подписи интерфейса новостей. */
export const NEWS_EN = {
  'news.title': 'News',
  'news.latest': 'Project news',
  'news.intro':
    'Updates, new features and important announcements from GameMaster Helper.',
  'news.all': 'All news',
  'news.new': 'Unread',
  'news.read': 'Read',
  'news.unreadCount': 'Unread news: {{count}}',
  'news.empty': 'No news has been published yet.',
  'news.loading': 'Loading news…',
  'news.error': 'Could not load or save news. Please try again.',
  'news.notFound': 'This article was not found or is no longer published.',
  'news.forbidden': 'Access denied. Check that you are signed in.',
  'news.conflict':
    'This address is already taken or was changed after publication. Check the article address.',
  'news.invalid': 'Check the required fields and their length limits.',
  'news.retry': 'Retry',
  'news.back': 'Back to news',
  'news.previous': 'Previous',
  'news.next': 'Next',
  'news.page': 'Page {{page}}',
  'news.viewFailed':
    'Could not mark this article as read. Its text is still available.',
  'news.create': 'Create news',
  'news.edit': 'Edit news',
  'news.heading': 'Title',
  'news.slug': 'Article address',
  'news.slugHint':
    'Lowercase Latin letters, numbers and hyphens. The address cannot be changed after publication.',
  'news.summary': 'Summary',
  'news.body': 'Article text',
  'news.bodyHint':
    'Plain text with line breaks preserved. HTML is not executed.',
  'news.save': 'Save',
  'news.saving': 'Saving…',
  'news.saved': 'Changes saved.',
  'news.publish': 'Publish',
  'news.withdraw': 'Withdraw',
  'news.draft': 'Draft',
  'news.active': 'Published',
  'news.inactive': 'Withdrawn',
  'news.status': 'Status',
  'news.anyStatus': 'All statuses',
  'news.search': 'Search by title',
  'news.apply': 'Apply',
  'news.views': 'Unique openings: {{count}}',
  'news.accounts': 'Accounts: {{count}}',
  'news.guests': 'Guest browsers: {{count}}',
  'news.viewsHint':
    'Repeated openings do not increase the count. Guests are counted by browser; after signing in their account is counted separately.',
  'news.open': 'View on site',
  'news.unsaved': 'You have unsaved changes. Save the text before publishing.',
  'news.leave': 'Leave the editor and lose unsaved changes?',
} satisfies Record<keyof typeof NEWS_RU, string>;
