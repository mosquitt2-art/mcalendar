import { useState } from 'react';
import { request } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Field from '../components/Field.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import { SAVE_FAILED, categoryLabel } from '../labels.js';
import { useLoad } from '../useLoad.js';
import { useSave } from '../useSave.js';
import { t } from '../i18n.js';

// 줄마다 새로 만들어야 이전 줄의 오류가 남지 않는다
function RenameForm({ category, onStart, onSaved, onCancel, onStale }) {
  const { saving, error, save, formRef } = useSave(onStale);
  const submit = (e) => {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get('name');
    onStart();
    save(async () => {
      await request('PUT', `/api/categories/${category.id}`, { name });
      onSaved();
    });
  };
  return (
    <>
      {error && !error.fields && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
      <form className="category-form" noValidate ref={formRef} onSubmit={submit}>
        <Field label={t('카테고리 이름')} labelHidden name="name" defaultValue={category.name} autoFocus error={error?.fields?.name} />
        <button type="submit" disabled={saving}>{t('저장')}</button>
        <button type="button" disabled={saving} onClick={onCancel}>{t('취소')}</button>
      </form>
    </>
  );
}

export default function CategoriesPage() {
  const { data, error, reload } = useLoad('/api/categories');
  const [editing, setEditing] = useState(null);
  // 이름 변경을 닫은 뒤 키보드 초점을 돌려놓을 줄
  const [returnTo, setReturnTo] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState('');
  const add = useSave();

  const closeEdit = () => { setReturnTo(editing); setEditing(null); };
  const stale = (message) => {
    closeEdit();
    setDeleting(null);
    setNotice(message);
    reload();
  };

  const submitAdd = (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = new FormData(form).get('name');
    setNotice('');
    add.save(async () => {
      await request('POST', '/api/categories', { name });
      form.reset();
      reload();
    });
  };

  return (
    <div className="category">
      <h1>{t('카테고리')}</h1>
      {notice && <p className="notice" role="status">{notice}</p>}
      {add.error && !add.error.fields && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
      <form className="category-form" noValidate ref={add.formRef} onSubmit={submitAdd}>
        <Field label={t('새 카테고리 이름')} labelHidden name="name" placeholder={t('새 카테고리 이름')} error={add.error?.fields?.name} />
        <button type="submit" className="primary" disabled={add.saving}>{t('추가')}</button>
      </form>
      {!data ? <LoadStatus error={error} onRetry={reload} /> : (
        <ul className="category-list">
          {data.map((category) => (
            <li key={category.id}>
              {editing === category.id ? (
                <RenameForm
                  category={category}
                  onStart={() => setNotice('')}
                  onSaved={() => { closeEdit(); reload(); }}
                  onCancel={closeEdit}
                  onStale={stale}
                />
              ) : (
                <div className="category-row">
                  <span className="category-name">{categoryLabel(category.name)}</span>
                  {!category.isDefault && (
                    <>
                      <button
                        type="button"
                        aria-label={t('{name} 이름 변경', { name: category.name })}
                        autoFocus={returnTo === category.id}
                        onClick={() => { setNotice(''); setEditing(category.id); }}
                      >
                        {t('이름 변경')}
                      </button>
                      <button
                        type="button"
                        aria-label={t('{name} 삭제', { name: category.name })}
                        onClick={() => { setNotice(''); setDeleting(category); }}
                      >
                        {t('삭제')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDialog
          title={t("'{name}' 카테고리를 삭제할까요?", { name: deleting.name })}
          message={t("이 카테고리의 일정은 '기본'으로 옮겨지고 공유에서 빠집니다.")}
          actionLabel={t('삭제')}
          onConfirm={async () => {
            await request('DELETE', `/api/categories/${deleting.id}`);
            setDeleting(null);
            reload();
          }}
          onClose={() => setDeleting(null)}
          onStale={stale}
        />
      )}
    </div>
  );
}
