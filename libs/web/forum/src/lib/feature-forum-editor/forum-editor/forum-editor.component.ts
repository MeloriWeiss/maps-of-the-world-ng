import {
  TranslationsDirective,
  TranslatePipe,
  I18nService,
} from '@wm/web/shared';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  ActivatedRoute,
  CanDeactivateFn,
  Router,
  RouterLink,
} from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { ForumEditorStore } from '@wm/web/data-access/forum';
import {
  UnsavedChangesDirective,
  SelectComponent,
  SelectOptionComponent,
} from '@wm/web/common-ui';
import { confirmUnsavedChanges } from '@wm/web/shared';
import type { HasChanges } from '@wm/web/shared';

/** Редактор создания и изменения темы форума. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-forum-editor',
  standalone: true,
  imports: [
    TranslationsDirective,
    TranslatePipe,
    ReactiveFormsModule,
    RouterLink,
    UnsavedChangesDirective,
    SelectComponent,
    SelectOptionComponent,
  ],
  providers: [ForumEditorStore],
  templateUrl: './forum-editor.component.html',
  styleUrl: './forum-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumEditorComponent implements HasChanges {
  readonly uiLanguage = inject(I18nService).language;
  readonly showPreview = signal(false);
  readonly store = inject(ForumEditorStore);
  readonly hasChanges = this.store.dirty;
  readonly #route = inject(ActivatedRoute);
  readonly #router = inject(Router);
  readonly id = Number(this.#route.snapshot.paramMap.get('id')) || null;
  constructor() {
    this.reload();
  }
  reload() {
    this.store.load(
      this.id,
      this.#route.snapshot.queryParamMap.get('category') ?? '',
    );
  }
  selectCategory(category: string) {
    const control = this.store.form.controls.category;
    control.setValue(category);
    control.markAsDirty();
    control.markAsTouched();
  }
  submit() {
    this.store.save((id) => {
      void this.#router.navigate(['/forum', id]);
    });
  }
}

/** Спрашивает подтверждение перед уходом со страницы с несохранённой темой. */
export const confirmForumEditorExit: CanDeactivateFn<ForumEditorComponent> = (
  component,
  ...args
) => {
  if (component.store.pending()) return false;
  return confirmUnsavedChanges(component, ...args);
};
