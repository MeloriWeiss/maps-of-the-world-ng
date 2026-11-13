/** Контракт страницы: только владелец данных определяет наличие несохранённых изменений. */
export interface HasChanges {
  hasChanges(): boolean;
}
