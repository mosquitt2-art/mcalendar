import { useEffect } from 'react';
import { useLoad } from '../useLoad.js';
import { PROGRESS_LABELS, categoryLabel, ownName } from '../labels.js';
import Dialog from './Dialog.jsx';
import Field from './Field.jsx';
import LoadStatus from './LoadStatus.jsx';
import { t } from '../i18n.js';

export function FilterButton({ filter, onClick }) {
  const count = filter.userIds.length + filter.categoryIds.length
    + (filter.progress?.length ?? 0) + (filter.from || filter.to ? 1 : 0);
  return (
    <button type="button" className="filter-button" onClick={onClick}>
      {count ? t('필터 {count}', { count }) : t('필터')}
    </button>
  );
}

/** filter에 progress가 있으면 진행 상태와 기간도 보인다(목록). 캘린더는 사용자와 카테고리만 준다. */
export default function FilterPanel({ filter, onFilterChange, errors, open, onClose }) {
  const { data, error, reload } = useLoad('/api/filter-options');

  // 응답에 없는 선택은 지운다
  useEffect(() => {
    if (!data) return;
    const users = new Set(data.map((owner) => owner.userId));
    const categories = new Set(data.flatMap((owner) => owner.categories.map((c) => c.id)));
    const userIds = filter.userIds.filter((id) => users.has(id));
    const categoryIds = filter.categoryIds.filter((id) => categories.has(id));
    if (userIds.length < filter.userIds.length || categoryIds.length < filter.categoryIds.length) {
      onFilterChange({ ...filter, userIds, categoryIds });
    }
  }, [data, filter, onFilterChange]);

  const checkbox = (key, value, label, shared) => (
    <label key={value} className={shared ? 'check filter-shared' : 'check'}>
      <input
        type="checkbox"
        checked={filter[key].includes(value)}
        onChange={(e) => onFilterChange({
          ...filter,
          [key]: e.target.checked ? [...filter[key], value] : filter[key].filter((v) => v !== value),
        })}
      />
      {label}
    </label>
  );

  const clear = () => onFilterChange(Object.fromEntries(
    Object.entries(filter).map(([key, value]) => [key, Array.isArray(value) ? [] : '']),
  ));

  const content = data ? (
    <div className="filter-body">
      <fieldset>
        <legend>{t('사용자')}</legend>
        {data.map((owner, i) => checkbox('userIds', owner.userId, i ? owner.displayName : ownName(owner.displayName), i > 0))}
      </fieldset>
      <fieldset>
        <legend>{t('카테고리')}</legend>
        {data.map((owner, i) => (
          <fieldset key={owner.userId} className="filter-owner">
            <legend>{i ? owner.displayName : ownName(owner.displayName)}</legend>
            {owner.categories.map((c) => checkbox('categoryIds', c.id, categoryLabel(c.name), i > 0))}
          </fieldset>
        ))}
      </fieldset>
      {filter.progress && (
        <>
          <fieldset>
            <legend>{t('진행 상태')}</legend>
            {Object.entries(PROGRESS_LABELS).map(([value, label]) => checkbox('progress', value, label))}
          </fieldset>
          <fieldset>
            <legend>{t('기간')}</legend>
            {[['from', t('시작일')], ['to', t('종료일')]].map(([key, label]) => (
              <Field
                key={key}
                label={label}
                type="date"
                value={filter[key]}
                error={errors?.[key]}
                onChange={(e) => onFilterChange({ ...filter, [key]: e.target.value })}
              />
            ))}
          </fieldset>
        </>
      )}
      <button type="button" onClick={clear}>{t('필터 지우기')}</button>
    </div>
  ) : (
    <LoadStatus error={error} onRetry={reload} />
  );

  return (
    <>
      <aside className="filter-panel" aria-label={t('필터')}>
        <h2 className="filter-title">{t('필터')}</h2>
        {content}
      </aside>
      {open && (
        <Dialog title={t('필터')} onClose={onClose} onSubmit={(e) => e?.preventDefault()}>
          {content}
        </Dialog>
      )}
    </>
  );
}
