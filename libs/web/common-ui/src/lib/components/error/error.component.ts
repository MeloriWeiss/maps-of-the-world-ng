import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Отображает сообщение об ошибке и действие для повтора запроса. */
@Component({
  selector: 'wm-error',
  imports: [RouterLink],
  templateUrl: './error.component.html',
  styleUrl: './error.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorComponent {
  /** Локализованные подписи предоставляет страница, использующая представление. */
  readonly message = input('Похоже, такой страницы не существует');
  readonly homeLabel = input('На главную');
}
