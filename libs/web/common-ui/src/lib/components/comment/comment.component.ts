import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { SvgComponent } from '../svg/svg.component';
import { CommentItem } from '@wm/web/data-access/shared';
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
  comment = input.required<CommentItem>();
  depth = input.required<number>();
  replyRequested = output<number>();
}
