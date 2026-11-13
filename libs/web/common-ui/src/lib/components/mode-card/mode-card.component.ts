import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
} from '@angular/core';
import type { ModeCardView } from './mode-card.component.types';
import { CollapsibleDirective } from '../../directives/collapsible.directive';
import { ImagesSliderComponent } from '../images-slider/images-slider.component';
import { SvgComponent } from '../svg/svg.component';
import { CarouselModule, OwlOptions } from 'ngx-owl-carousel-o';
import { RouterLink } from '@angular/router';

/** Показывает краткое описание режима и ссылку на его страницу. */
@Component({
  selector: 'wm-mode-card',
  imports: [
    SvgComponent,
    CarouselModule,
    CollapsibleDirective,
    ImagesSliderComponent,
    RouterLink,
  ],
  templateUrl: './mode-card.component.html',
  styleUrl: './mode-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModeCardComponent {
  /** Текст демонстрационной карточки и резервный alt локализуются снаружи. */
  readonly description = input(
    'Текстуры домов, дорог, окружения и атрибутов деревни дварфов',
  );
  readonly imageAlt = input('Превью изображения');
  mode = input.required<ModeCardView>();

  isOpened = signal(false);

  toggleOpened() {
    this.isOpened.set(!this.isOpened());
  }

  customOptions: OwlOptions = {
    loop: true,
    mouseDrag: true,
    touchDrag: true,
    pullDrag: false,
    dots: false,
    navSpeed: 700,
    navText: ['', ''],
    margin: 18,
    responsive: {
      0: {
        items: 1,
      },
      300: {
        items: 2,
      },
      400: {
        items: 3,
      },
      500: {
        items: 4,
      },
      600: {
        items: 5,
      },
    },
    nav: false,
  };
}
