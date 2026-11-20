import {
  ComponentRef,
  DestroyRef,
  Directive,
  effect,
  inject,
  input,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { TranslationService } from '../services/translation.service';
import { TranslationScope } from '../services/translation-scope';
import { I18nService } from '../services/i18n.service';
import { TranslationStatusComponent } from '../components/translation-status/translation-status.component';

/**
 * Создаёт содержимое после первой успешной загрузки ближайшего словаря.
 *
 * По умолчанию ожидает словарь без текстового статуса; ошибку и повтор показывает всегда.
 * `[wmTranslationsShowLoading]="true"` на ng-template включает текст ожидания.
 * После создания представление сохраняется при смене языка: формы, дочерние
 * компоненты и Workshop не пересоздаются.
 * Используется как `*wmTranslations` на ng-container вокруг содержимого страницы.
 */
@Directive({ selector: '[wmTranslations]', standalone: true })
export class TranslationsDirective {
  /** Включает текст ожидания по запросу страницы; по умолчанию он скрыт. */
  readonly wmTranslationsShowLoading = input(false);

  readonly #template = inject<TemplateRef<unknown>>(TemplateRef);
  readonly #container = inject(ViewContainerRef);
  readonly #translations = inject(TranslationService);
  #created = false;
  #status: ComponentRef<TranslationStatusComponent> | undefined;

  constructor() {
    inject(I18nService).activate(inject(TranslationScope), inject(DestroyRef));
    effect(() => {
      if (this.#created) return;
      if (this.#translations.ready()) {
        this.#container.clear();
        this.#status = undefined;
        this.#container.createEmbeddedView(this.#template);
        this.#created = true;
        return;
      }

      const failed = this.#translations.error();
      if (!failed && !this.wmTranslationsShowLoading()) {
        if (this.#status) {
          this.#container.clear();
          this.#status = undefined;
        }
        return;
      }

      if (!this.#status) {
        this.#container.clear();
        this.#status = this.#container.createComponent(
          TranslationStatusComponent,
        );
        this.#status.instance.retry.subscribe(() => this.#translations.retry());
      }
      this.#status.setInput('failed', failed);
    });
  }
}
