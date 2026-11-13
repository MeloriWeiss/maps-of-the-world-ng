import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CarouselModule, OwlOptions } from 'ngx-owl-carousel-o';
import { SvgComponent } from '../svg/svg.component';
import type { ImageSlide } from './images-slider.component.types';

/** Переключает изображения в галерее и показывает активный элемент. */
@Component({
  selector: 'wm-images-slider',
  imports: [CarouselModule, SvgComponent],
  templateUrl: './images-slider.component.html',
  styleUrl: './images-slider.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImagesSliderComponent {
  /** Переведённый alt для изображения без собственного описания. */
  readonly fallbackAlt = input('Превью изображения');
  options = input.required<OwlOptions>();
  slides = input.required<ImageSlide[]>();
  showNavigation = input(true);
}
