import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ConsentNoticeStore } from '@wm/web/data-access/legal';
import { PrivacyNoticeService } from '../../services/privacy-notice.service';

/** Предлагает новую редакцию без блокировки приложения и без периодических запросов. */
@Component({
  selector: 'wm-consent-notice',
  standalone: true,
  templateUrl: './consent-notice.component.html',
  styleUrl: './consent-notice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsentNoticeComponent {
  readonly store = inject(ConsentNoticeStore);
  readonly #privacy = inject(PrivacyNoticeService);
  readonly visible = computed(
    () => this.store.available() && !this.#privacy.visible(),
  );
}
