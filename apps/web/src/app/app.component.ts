import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {
  NavigationManagerComponent,
  PrivacyNoticeComponent,
  ConsentNoticeComponent,
} from '@wm/web/shared';
import { ModalHostComponent, ToastHostComponent } from '@wm/web/common-ui';
import { SiteVisitTrackerService } from '@wm/web/data-access/site-visits';
import { RouterScrollService } from '@wm/web/shared';
import { SurveyReminderComponent } from '@wm/web/surveys';

/** Корневой компонент, который размещает маршрутизируемые страницы приложения. */
@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    NavigationManagerComponent,
    ModalHostComponent,
    ToastHostComponent,
    PrivacyNoticeComponent,
    ConsentNoticeComponent,
    SurveyReminderComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  readonly #siteVisitTracker = inject(SiteVisitTrackerService);

  constructor() {
    inject(RouterScrollService);
    this.#siteVisitTracker.track();
  }
}
