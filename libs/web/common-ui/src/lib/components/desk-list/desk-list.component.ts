import {
  ChangeDetectionStrategy,
  Component,
  ContentChild,
  input,
  TemplateRef,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { PaginationComponent } from '../pagination/pagination.component';
import { NgTemplateOutlet } from '@angular/common';

/** Отображает список карточек и его пустое состояние. */
@Component({
  selector: 'wm-desk-list',
  imports: [ReactiveFormsModule, PaginationComponent, NgTemplateOutlet],
  templateUrl: './desk-list.component.html',
  styleUrl: './desk-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeskListComponent {
  /** Подписи вложенной пагинации предоставляет владелец раздела. */
  readonly previousPageLabel = input('Предыдущая страница');
  readonly nextPageLabel = input('Следующая страница');
  readonly omittedPagesLabel = input('Пропущенные страницы');
  readonly pageLabel = input('Страница');
  @ContentChild('sidebar', { read: TemplateRef })
  sidebarTemplate: TemplateRef<unknown> | null = null;

  pageable = input(true);
  paginationInHeader = input(false);
  title = input<string>('');
  crumbs = input<string>();
}
