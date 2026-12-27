import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EmptyStateComponent, ToggleComponent } from '@wm/web/common-ui';
import { MapDetailsStore } from '@wm/web/data-access/maps';
import {
  SeoService,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import { switchMap } from 'rxjs';

/** Показывает обложку, описание и настройки, доступные владельцу карты. */
@Component({
  selector: 'wm-map-details-page',
  imports: [
    RouterLink,
    EmptyStateComponent,
    ToggleComponent,
    TranslatePipe,
    TranslationsDirective,
  ],
  providers: [MapDetailsStore],
  templateUrl: './map-details-page.component.html',
  styleUrl: './map-details-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapDetailsPageComponent {
  readonly store = inject(MapDetailsStore);
  readonly map = this.store.map;
  readonly #seo = inject(SeoService);

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(
        switchMap((params) => this.store.load(Number(params.get('id')))),
        takeUntilDestroyed(),
      )
      .subscribe((map) => {
        if (!map) return;
        const path = `/maps/${map.id}`;
        this.#seo.update(
          {
            title: map.name,
            description:
              map.description?.trim() ||
              `Карта «${map.name}» от автора ${map.author.nickname}.`,
            canonicalPath: path,
            index: map.isPublic,
            image: map.isPublic ? (map.coverUrl ?? undefined) : undefined,
            type: 'article',
            structuredData: map.isPublic
              ? {
                  '@context': 'https://schema.org',
                  '@type': 'CreativeWork',
                  name: map.name,
                  author: { '@type': 'Person', name: map.author.nickname },
                  url: path,
                  ...(map.description ? { description: map.description } : {}),
                  ...(map.coverUrl ? { image: map.coverUrl } : {}),
                }
              : undefined,
          },
          path,
        );
      });
  }
}
