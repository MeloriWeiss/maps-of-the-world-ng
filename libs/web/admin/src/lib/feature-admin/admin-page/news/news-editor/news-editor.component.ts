import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { CanDeactivateFn } from '@angular/router';
import {
  InputComponent,
  TextareaComponent,
  UnsavedChangesDirective,
} from '@wm/web/common-ui';
import { AdminNewsEditorStore, AdminNewsStore } from '@wm/web/data-access/news';
import {
  confirmUnsavedChanges,
  TranslationsDirective,
  TranslatePipe,
} from '@wm/web/shared';
import type { HasChanges } from '@wm/web/shared';

/** Форма новости: черновик сохраняется отдельно от команды публикации. */
@Component({
  selector: 'wm-admin-news-editor',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TextareaComponent,
    InputComponent,
    UnsavedChangesDirective,
    TranslationsDirective,
    TranslatePipe,
  ],
  providers: [AdminNewsStore, AdminNewsEditorStore],
  templateUrl: './news-editor.component.html',
  styleUrl: './news-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsEditorComponent implements HasChanges {
  readonly editor = inject(AdminNewsEditorStore);
  readonly store = this.editor.state;
  readonly hasChanges = this.editor.dirty;
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly id = this.#route.snapshot.paramMap.get('id');

  constructor() {
    if (this.id) this.store.details(this.id);
    effect(() => {
      const item = this.store.item();
      if (item && !this.#route.snapshot.paramMap.has('id')) {
        void this.#router.navigate(['/admin/news', item.id], {
          replaceUrl: true,
        });
      }
    });
  }

  retry() {
    const id = this.#route.snapshot.paramMap.get('id');
    if (id) this.store.details(id);
  }
}

/** Предотвращает потерю текста при уходе и переход во время сохранения. */
export const confirmNewsEditorExit: CanDeactivateFn<NewsEditorComponent> = (
  component,
  ...args
) => {
  if (component.store.pending()) return false;
  return confirmUnsavedChanges(component, ...args);
};
