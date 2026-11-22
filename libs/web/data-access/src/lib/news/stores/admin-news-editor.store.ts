import { effect, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { map } from 'rxjs';
import { NEWS_LIMITS, NEWS_SLUG_PATTERN } from '@wm/shared/news';
import { AdminNewsStore } from './admin-news.store';

/** Владеет формой и её изменениями; публикация доступна только после сохранения текста. */
@Injectable()
export class AdminNewsEditorStore {
  readonly state = inject(AdminNewsStore);
  readonly limits = NEWS_LIMITS;
  readonly form = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(NEWS_LIMITS.title),
      ],
    }),
    slug: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(NEWS_SLUG_PATTERN),
        Validators.maxLength(NEWS_LIMITS.slug),
      ],
    }),
    summary: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(NEWS_LIMITS.summary),
      ],
    }),
    body: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(NEWS_LIMITS.body),
      ],
    }),
  });
  readonly dirty = toSignal(this.form.events.pipe(map(() => this.form.dirty)), {
    initialValue: false,
  });

  constructor() {
    effect(() => {
      const item = this.state.item();
      if (item)
        this.form.reset({
          title: item.title,
          slug: item.slug,
          summary: item.summary,
          body: item.body,
        });
    });
  }

  save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    this.state.save({
      title: value.title.trim(),
      slug: value.slug,
      summary: value.summary.trim(),
      body: value.body.trim(),
    });
  }

  publish() {
    if (!this.form.dirty) this.state.availability();
  }
}
