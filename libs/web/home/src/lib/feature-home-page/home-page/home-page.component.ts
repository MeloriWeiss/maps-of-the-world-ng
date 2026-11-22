import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HomeHeroComponent } from './home-hero/home-hero.component';
import { MapsService, PublishedMapPage } from '@wm/web/data-access/maps';
import {
  DecorativeMotionDirective,
  TranslationsDirective,
  I18nService,
  TranslatePipe,
} from '@wm/web/shared';
import { catchError, of } from 'rxjs';
import { LatestNewsComponent } from '@wm/web/news';

const EMPTY_MAP_PAGE: PublishedMapPage = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 3,
};

/** Главная страница с представлением основных разделов проекта. */
@Component({
  hostDirectives: [DecorativeMotionDirective],
  selector: 'wm-home-page',
  imports: [
    TranslationsDirective,
    AsyncPipe,
    RouterLink,
    HomeHeroComponent,
    LatestNewsComponent,
    TranslatePipe,
  ],
  templateUrl: './home-page.component.html',
  styleUrl: './home-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePageComponent {
  readonly language = inject(I18nService).language;
  #mapsService = inject(MapsService);

  protected readonly featuredMaps$ = this.#mapsService
    .listCatalog(1, 3)
    .pipe(catchError(() => of(EMPTY_MAP_PAGE)));
}
