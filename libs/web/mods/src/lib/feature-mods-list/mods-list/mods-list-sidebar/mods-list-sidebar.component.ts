import { TranslatePipe, I18nService } from '@wm/web/shared';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { MockService } from '@wm/web/data-access/mock';
import { ModsFiltersItemComponent } from './mods-filters-item';
import { SvgComponent } from '@wm/web/common-ui';

/** Боковая панель фильтров списка материалов режима. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-mods-list-sidebar',
  standalone: true,
  imports: [TranslatePipe, AsyncPipe, ModsFiltersItemComponent, SvgComponent],
  templateUrl: './mods-list-sidebar.component.html',
  styleUrl: './mods-list-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModsListSidebarComponent {
  readonly uiLanguage = inject(I18nService).language;
  #mockService = inject(MockService);
  isOpened = signal<boolean>(false);
  modsFilters$ = this.#mockService.getModsFilters();

  toggleMenu() {
    this.isOpened.update((v) => !v);
  }
}
