import {
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';
import { CollapsibleDirective } from '../../directives/collapsible.directive';

/**
 * Независимая раскрывающаяся группа с плавной анимацией и доступной кнопкой.
 *
 * По умолчанию закрыта. Содержимое сохраняется при сворачивании, но недоступно
 * для фокуса. Потребитель задаёт уникальный на странице panelId и заголовок;
 * при необходимости управляет состоянием через двустороннюю привязку expanded.
 */
@Component({
  selector: 'wm-accordion-item',
  standalone: true,
  imports: [CollapsibleDirective],
  templateUrl: './accordion-item.component.html',
  styleUrl: './accordion-item.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccordionItemComponent {
  readonly panelId = input.required<string>();
  readonly label = input.required<string>();
  readonly expanded = model(false);

  /** Меняет раскрытие, сохраняя состояние проецируемого содержимого. */
  toggle() {
    this.expanded.update((expanded) => !expanded);
  }
}
