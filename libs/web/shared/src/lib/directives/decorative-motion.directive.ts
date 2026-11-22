import { Directive, inject } from '@angular/core';
import { UserPreferencesService } from '../preferences/user-preferences.service';

/**
 * Передаёт настройку движения стилям страницы через атрибут её host-элемента.
 * Подключается только к страницам с декоративными эффектами; глобальный DOM не меняет.
 */
@Directive({
  selector: '[wmDecorativeMotion]',
  standalone: true,
  host: {
    '[attr.data-decorative-motion]':
      'motion.decorativeAnimationsDisabled() ? "off" : null',
  },
})
export class DecorativeMotionDirective {
  readonly motion = inject(UserPreferencesService).motion;
}
