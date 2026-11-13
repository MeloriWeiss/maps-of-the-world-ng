import type { ImageSlide } from '../images-slider/images-slider.component.types';

/** Данные режима, необходимые карточке и вложенной галерее. */
export interface ModeCardView {
  id: number;
  name: string;
  author: string;
  likesCount: number;
  commentsCount: number;
  images: ImageSlide[];
}
