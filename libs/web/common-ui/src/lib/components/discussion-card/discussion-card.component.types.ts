/** Минимальные данные карточки обсуждения без зависимости от домена форума. */
export interface DiscussionCardView {
  id: number;
  theme: string;
  author: string;
  createdAt: string;
  commentsCount: number;
  likes: number;
}
