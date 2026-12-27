import {
  PaginationComponent,
  PaginationService,
  InputComponent,
  SelectComponent,
  SelectOptionComponent,
  EmptyStateComponent,
} from '@wm/web/common-ui';
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  DestroyRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { ConfirmationModalComponent, ModalService } from '@wm/web/common-ui';
import { SurveyListStore } from '@wm/web/data-access/surveys';
import {
  TranslationService,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import type { Survey } from '@wm/shared/surveys';
import { take } from 'rxjs';

/** Список опросников, фильтры статуса и подтверждаемое удаление с ответами. */
@Component({
  selector: 'wm-admin-surveys',
  standalone: true,
  imports: [
    EmptyStateComponent,
    PaginationComponent,
    InputComponent,
    SelectComponent,
    SelectOptionComponent,
    FormsModule,
    RouterLink,
    DatePipe,
    TranslatePipe,
    TranslationsDirective,
  ],
  providers: [SurveyListStore, PaginationService],
  templateUrl: './surveys.component.html',
  styleUrl: './surveys.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveysComponent {
  readonly store = inject(SurveyListStore);
  readonly #modal = inject(ModalService);
  readonly #translations = inject(TranslationService);
  readonly #destroy = inject(DestroyRef);
  search = '';
  status = 'all';
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly #pagination = inject(PaginationService);

  constructor() {
    this.#route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const requested = Number(params.get('page'));
      const page =
        Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
      this.search = params.get('search') ?? '';
      const status = params.get('status');
      this.status =
        status === 'draft' || status === 'active' || status === 'inactive'
          ? status
          : 'all';
      this.store.load({ search: this.search, status: this.status, page });
    });
    effect(() => {
      const data = this.store.data();
      this.#pagination.currentPage.set(data.page);
      this.#pagination.maxPage.set(
        Math.max(1, Math.ceil(data.total / data.pageSize)),
      );
    });
  }

  /** Общая пагинация сохраняет применённые фильтры в адресе страницы. */
  applyFilters() {
    void this.#router.navigate([], {
      relativeTo: this.#route,
      queryParams: {
        search: this.search || null,
        status: this.status === 'all' ? null : this.status,
        page: 1,
      },
    });
  }

  remove(survey: Survey) {
    this.#modal
      .show<boolean>(ConfirmationModalComponent, {
        title: this.#translations.translate('surveys.deleteTitle', {
          name: survey.title,
        }),
        subtitle: this.#translations.translate('surveys.deleteWarning'),
        agreeBtnText: this.#translations.translate('surveys.delete'),
        rejectBtnText: this.#translations.translate('surveys.cancel'),
      })
      .pipe(take(1), takeUntilDestroyed(this.#destroy))
      .subscribe((confirmed) => {
        if (confirmed) this.store.remove(survey);
      });
  }
}
