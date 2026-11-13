import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { SvgComponent } from '../svg/svg.component';
import type { CommentView } from './comment.component.types';
import { DatePipe } from '@angular/common';

/** Отображает сообщение и доступные действия с комментарием. */
@Component({
  selector: 'wm-comment',
  imports: [SvgComponent, DatePipe],
  templateUrl: './comment.component.html',
  styleUrl: './comment.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommentComponent {
  /** Подпись действия, общая для всей ветки комментариев. */
  readonly replyLabel = input('Ответить');
  comment = input.required<CommentView>();
  depth = input.required<number>();
  replyRequested = output<number>();
}
