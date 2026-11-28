import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { ModalService } from '@wm/web/common-ui';
import { SurveysStore } from '@wm/web/data-access/surveys';
import { CurrentAccountStore } from '@wm/web/data-access/profile';
import { ConsentNoticeStore } from '@wm/web/data-access/legal';
import {
  PrivacyNoticeService,
  provideComponentTranslations,
  TranslatePipe,
  TranslationsDirective,
} from '@wm/web/shared';
import { SURVEYS_TRANSLATIONS } from '../../i18n/surveys-translations';
import { SurveyModalComponent } from './survey-modal/survey-modal.component';

/** Ненавязчивое приглашение: отсутствует, когда доступных непройденных опросов нет. */
@Component({
  selector: 'wm-survey-reminder',
  standalone: true,
  imports: [TranslatePipe, TranslationsDirective],
  providers: [provideComponentTranslations(SURVEYS_TRANSLATIONS)],
  templateUrl: './survey-reminder.component.html',
  styleUrl: './survey-reminder.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SurveyReminderComponent {
  readonly store = inject(SurveysStore);
  readonly #modal = inject(ModalService);
  readonly #router = inject(Router);
  readonly #account = inject(CurrentAccountStore);
  readonly #userId = computed(() => this.#account.user()?.id);
  readonly #destroy = inject(DestroyRef);
  readonly privacy = inject(PrivacyNoticeService);
  readonly consent = inject(ConsentNoticeStore);
  readonly ready = signal(false);
  readonly modalOpen = signal(false);
  readonly adminRoute = signal(this.#router.url.startsWith('/admin'));
  readonly visible = computed(
    () =>
      this.ready() &&
      !this.adminRoute() &&
      !this.privacy.visible() &&
      !this.consent.available() &&
      this.store.available().length > 0,
  );

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      this.#userId();
      if (this.ready()) untracked(() => this.store.reset());
    });
    this.#router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.adminRoute.set(this.#router.url.startsWith('/admin'));
      });
  }
  open() {
    if (this.modalOpen()) return;
    this.modalOpen.set(true);
    this.#modal
      .show<void>(SurveyModalComponent)
      .pipe(takeUntilDestroyed(this.#destroy))
      .subscribe({ complete: () => this.modalOpen.set(false) });
  }
}
