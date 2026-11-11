import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TabsComponent, TabItem } from '@wm/web/common-ui';
import { PrivacyNoticeService } from '../../services/privacy-notice.service';

/** Показывает информацию о данных без блокировки страницы и без имитации согласия. */
@Component({
  selector: 'wm-privacy-notice',
  standalone: true,
  imports: [RouterLink, TabsComponent],
  templateUrl: './privacy-notice.component.html',
  styleUrl: './privacy-notice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyNoticeComponent {
  protected readonly notice = inject(PrivacyNoticeService);
  protected readonly activeTab = signal('overview');
  protected readonly tabs: readonly TabItem[] = [
    { id: 'overview', label: 'Обзор' },
    { id: 'cookies', label: 'Cookies и хранилища' },
    { id: 'data', label: 'Ваши данные' },
  ];
}
