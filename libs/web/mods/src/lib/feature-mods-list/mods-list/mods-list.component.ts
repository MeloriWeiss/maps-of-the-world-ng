import {
  TranslationsDirective,
  I18nService,
  TranslatePipe,
} from '@wm/web/shared';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  DeskListComponent,
  PaginationService,
  SearchInputComponent,
  SvgComponent,
} from '@wm/web/common-ui';
import { MockService } from '@wm/web/data-access/mock';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, switchMap, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ModeCardComponent } from '@wm/web/common-ui';
import { CarouselModule } from 'ngx-owl-carousel-o';
import { ModsListSidebarComponent } from './mods-list-sidebar';

/** Список материалов режима с поиском и постраничной навигацией. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-mods-list',
  imports: [
    TranslationsDirective,
    TranslatePipe,
    DeskListComponent,
    SearchInputComponent,
    SvgComponent,
    ReactiveFormsModule,
    AsyncPipe,
    ModeCardComponent,
    CarouselModule,
    ModsListSidebarComponent,
  ],
  templateUrl: './mods-list.component.html',
  styleUrl: './mods-list.component.scss',
  providers: [PaginationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModsListComponent {
  readonly uiLanguage = inject(I18nService).language;
  #activatedRoute = inject(ActivatedRoute);
  #router = inject(Router);
  #mockService = inject(MockService);
  #paginationService = inject(PaginationService);

  searchControl = new FormControl('');

  mods$ = this.#activatedRoute.queryParams.pipe(
    switchMap(({ page, search }) => {
      this.#paginationService.currentPage.set(page ? +page : 1);

      return this.#mockService
        .getMods({
          page: page ? page : 1,
          search: search ? search : undefined,
        })
        .pipe(tap(() => this.#paginationService.maxPage.set(2)));
    }),
  );

  constructor() {
    this.searchControl.valueChanges
      .pipe(debounceTime(500), takeUntilDestroyed())
      .subscribe((value) => {
        this.#router
          .navigate([], {
            relativeTo: this.#activatedRoute,
            queryParams: {
              search: value ? value : undefined,
              page: 1,
            },
            queryParamsHandling: 'merge',
          })
          .then();
      });
  }
}
