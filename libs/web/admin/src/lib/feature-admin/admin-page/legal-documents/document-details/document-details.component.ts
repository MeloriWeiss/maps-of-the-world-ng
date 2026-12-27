import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, take } from 'rxjs';
import {
  ConfirmationModalComponent,
  EmptyStateComponent,
  ModalService,
  TabsComponent,
  InputComponent,
  TextareaComponent,
} from '@wm/web/common-ui';
import type { TabItem } from '@wm/web/common-ui';
import { ConsentAdminStore } from '@wm/web/data-access/legal';
import { LEGAL_DOCUMENT_KEYS, isLegalDocumentKey } from '@wm/shared/legal';

/** Просмотр неизменяемой редакции и создание новой; черновик защищён от случайного ухода. */
@Component({
  selector: 'wm-admin-document-details',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    EmptyStateComponent,
    TabsComponent,
    InputComponent,
    TextareaComponent,
  ],
  providers: [ConsentAdminStore],
  templateUrl: './document-details.component.html',
  styleUrl: './document-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentDetailsComponent {
  readonly store = inject(ConsentAdminStore);
  readonly documentTabs: readonly TabItem[] = this.store.types.map((type) => ({
    id: type.key,
    label: type.label,
  }));
  readonly editorTabs: readonly TabItem[] = [
    { id: 'edit', label: 'Редактирование' },
    { id: 'preview', label: 'Предпросмотр' },
  ];
  readonly editorActiveTab = computed(() =>
    this.store.preview() ? 'preview' : 'edit',
  );
  readonly #modal = inject(ModalService);
  readonly #destroy = inject(DestroyRef);
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly creating = this.#route.snapshot.routeConfig?.path === 'new';
  readonly hasSource = signal(false);

  constructor() {
    combineLatest([this.#route.paramMap, this.#route.queryParamMap])
      .pipe(takeUntilDestroyed())
      .subscribe(([params, query]) => {
        const key = query.get('type');
        this.hasSource.set(!!query.get('source'));
        this.store.openPage({
          key:
            key && isLegalDocumentKey(key)
              ? key
              : LEGAL_DOCUMENT_KEYS.personalDataProcessing,
          versionId: this.creating ? null : params.get('id'),
          sourceId: query.get('source'),
        });
      });
    effect(() => {
      if (!this.creating || !this.store.success() || this.store.editorOpen())
        return;
      const published = this.store.selected();
      if (published)
        void this.#router.navigate(['/admin/legal-documents', published.id], {
          queryParams: { type: this.store.documentKey() },
          replaceUrl: true,
        });
    });
  }

  /** Общий guard подтверждает уход с несохранёнными изменениями. */
  hasChanges() {
    return this.store.dirty() || this.store.publishing();
  }

  selectType(key: string) {
    if (!isLegalDocumentKey(key)) return;
    if (key === this.store.documentKey() || this.store.publishing()) return;
    this.#discard(() => {
      void this.#router.navigate([], {
        relativeTo: this.#route,
        queryParams: { type: key },
        replaceUrl: true,
      });
    });
  }

  /** Переключает общий компонент вкладок без изменения содержимого черновика. */
  selectEditorTab(id: string) {
    if (this.store.publishing() || (id !== 'edit' && id !== 'preview')) return;
    this.store.preview.set(id === 'preview');
  }
  reload() {
    this.#discard(() => this.store.load());
  }

  publish() {
    if (!this.store.valid() || !this.store.canEdit() || this.store.publishing())
      return;
    this.#confirm(
      'Опубликовать новую редакцию?',
      `«${this.store.presentation().title}», версия ${this.store.draft().version}. Текст станет неизменяемым; пользователи увидят предложение при следующем входе.`,
      'Опубликовать',
      () => this.store.publish(),
    );
  }
  restore() {
    if (!this.store.canRestore() || this.store.publishing()) return;
    this.#confirm(
      'Вернуть архивную редакцию?',
      `Версия ${this.store.selected()?.version} станет текущей. Тексты и подтверждения не удаляются. Пользователям без решения по этой редакции она будет предложена при следующем входе.`,
      'Сделать текущей',
      () => this.store.restore(),
    );
  }
  #discard(action: () => void) {
    if (!this.store.dirty()) {
      action();
      return;
    }
    this.#confirm(
      'Закрыть несохранённый черновик?',
      'Изменения черновика не опубликованы и будут потеряны.',
      'Продолжить',
      action,
    );
  }
  #confirm(
    title: string,
    subtitle: string,
    agreeBtnText: string,
    action: () => void,
  ) {
    this.#modal
      .show<boolean>(ConfirmationModalComponent, {
        title,
        subtitle,
        agreeBtnText,
        rejectBtnText: 'Отмена',
      })
      .pipe(take(1), takeUntilDestroyed(this.#destroy))
      .subscribe((confirmed) => {
        if (confirmed) action();
      });
  }
}
