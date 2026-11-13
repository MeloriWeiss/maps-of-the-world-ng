/** Данные для отображения дерева комментариев, независимые от HTTP-моделей. */
export interface CommentView {
  id: number;
  user: string;
  text: string;
  date: string;
  replies: CommentView[];
}
