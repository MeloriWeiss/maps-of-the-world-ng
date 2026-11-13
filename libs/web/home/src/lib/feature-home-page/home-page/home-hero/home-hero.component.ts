import { TranslatePipe } from '@wm/web/shared';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SvgComponent } from '@wm/web/common-ui';

/** Представляет первый экран главной страницы и декоративный интерактивный атлас. */
@Component({
  selector: 'wm-home-hero',
  standalone: true,
  imports: [RouterLink, SvgComponent, TranslatePipe],
  templateUrl: './home-hero.component.html',
  styleUrl: './home-hero.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeHeroComponent {}
