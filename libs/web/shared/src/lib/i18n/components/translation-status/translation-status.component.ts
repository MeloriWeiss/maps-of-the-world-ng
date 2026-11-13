import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Общий статус первоначальной загрузки словаря; повтор не требует перезагрузки страницы. */
@Component({
  selector: 'wm-translation-status',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './translation-status.component.html',
  styleUrl: './translation-status.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranslationStatusComponent {
  readonly failed = input(false);
  readonly retry = output();
}
