import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { SvgComponent } from '../svg/svg.component';
import { PaginationService } from './pagination.service';

/** Предоставляет элементы управления переходом между страницами списка. */
@Component({
  selector: 'wm-pagination',
  imports: [SvgComponent],
  templateUrl: './pagination.component.html',
  styleUrl: './pagination.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.display]': 'isVisible() ? null : "none"',
  },
})
export class PaginationComponent {
  /** Подписи передаются владельцем страницы, без зависимости от системы переводов. */
  readonly previousLabel = input('Предыдущая страница');
  readonly nextLabel = input('Следующая страница');
  readonly omittedLabel = input('Пропущенные страницы');
  readonly pageLabel = input('Страница');
  #paginationService = inject(PaginationService);

  currentPage = this.#paginationService.currentPage;
  maxPage = this.#paginationService.maxPage;
  visiblePages = this.#paginationService.visiblePages;
  isVisible = computed(() => (this.maxPage() ?? 0) > 1);

  changePage(page: number | '...') {
    if (page === '...') return;

    this.#paginationService.changePage(page);
  }
}
