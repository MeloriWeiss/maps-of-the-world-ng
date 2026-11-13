import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SvgComponent } from '../svg/svg.component';
import type { DiscussionCardView } from './discussion-card.component.types';
import { RouterLink } from '@angular/router';
import { DateDiffPipe } from '../../pipes';

/** Показывает краткие сведения об обсуждении в списке форума. */
@Component({
  selector: 'wm-discussion-card',
  imports: [SvgComponent, RouterLink, DateDiffPipe],
  templateUrl: './discussion-card.component.html',
  styleUrl: './discussion-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiscussionCardComponent {
  discussion = input.required<DiscussionCardView>();
}
