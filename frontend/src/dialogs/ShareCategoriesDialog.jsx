import { useState } from 'react';
import { Link } from 'react-router';
import { request } from '../api.js';
import Dialog from '../components/Dialog.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import { useLoad } from '../useLoad.js';
import { useSave } from '../useSave.js';
import { t } from '../i18n.js';

const TITLE = t('공유할 카테고리 선택');

function CategoriesForm({ share, categories, onClose, onSaved, onStale }) {
  const approving = share.status === 'requested';
  const [selected, setSelected] = useState(() => (approving ? [] : share.sharedCategories.map((c) => c.id)));
  const { saving, error, save, formRef } = useSave(onStale);
  const fieldError = error?.fields?.categoryIds;

  const toggle = (id) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const submit = (event) => {
    event?.preventDefault();
    save(async () => {
      await request(
        approving ? 'POST' : 'PUT',
        `/api/shares/${share.id}/${approving ? 'approve' : 'categories'}`,
        { categoryIds: selected },
      );
      onSaved();
    });
  };

  return (
    <Dialog
      title={TITLE}
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
      formRef={formRef}
      actions={(
        <button type="submit" className="primary" disabled={saving || !categories.length}>
          {approving ? t('승인') : t('저장')}
        </button>
      )}
    >
      <dl className="share-info">
        <dt>{t('요청자')}</dt>
        <dd>{share.displayName}</dd>
        <dt>{t('메시지')}</dt>
        <dd className="share-message">{share.message}</dd>
      </dl>
      {categories.length ? (
        <fieldset className="share-choices" aria-describedby={fieldError ? 'share-categories-error' : undefined}>
          <legend className="visually-hidden">{t('공유할 카테고리')}</legend>
          {categories.map((category) => (
            <label key={category.id} className="check">
              <input
                type="checkbox"
                checked={selected.includes(category.id)}
                onChange={() => toggle(category.id)}
                aria-invalid={fieldError ? true : undefined}
              />
              {category.name}
            </label>
          ))}
          {fieldError && <p id="share-categories-error" className="field-error">{fieldError}</p>}
          <p className="help">{t("'기본' 일정은 공유할 수 없습니다.")}</p>
        </fieldset>
      ) : (
        <p>
          {t('공유할 카테고리가 없습니다. 카테고리를 먼저 추가하세요.')}{' '}
          <Link to="/categories">{t('카테고리 추가')}</Link>
        </p>
      )}
    </Dialog>
  );
}

export default function ShareCategoriesDialog(props) {
  const { data, error, reload } = useLoad('/api/categories');
  if (!data) {
    return (
      <Dialog title={TITLE} onClose={props.onClose} onSubmit={(e) => e?.preventDefault()}>
        <LoadStatus error={error} onRetry={reload} />
      </Dialog>
    );
  }
  // 준비된 뒤 다른 컴포넌트로 바꿔야 첫 체크박스에 초점이 간다
  return <CategoriesForm {...props} categories={data.filter((c) => !c.isDefault)} />;
}
