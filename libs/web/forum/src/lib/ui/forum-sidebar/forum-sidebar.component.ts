import { TranslatePipe, I18nService } from '@wm/web/shared';
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SvgComponent } from '@wm/web/common-ui';
import { ForumCategory } from '@wm/web/data-access/forum';

/** Боковая навигация по категориям и разделам форума. */
@Component({
  host: { '[attr.lang]': 'uiLanguage()' },
  selector: 'wm-forum-sidebar',
  imports: [TranslatePipe, RouterLink, SvgComponent],
  templateUrl: './forum-sidebar.component.html',
  styleUrl: './forum-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumSidebarComponent {
  readonly uiLanguage = inject(I18nService).language;
  categories = input<ForumCategory[]>([]);
  selectedCategory = input<string | null>(null);
  createRequested = output();
}
