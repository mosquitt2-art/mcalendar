import { useEffect, useId, useRef } from 'react';
import { SAVE_FAILED } from '../labels.js';
import { t } from '../i18n.js';

// 부모가 렌더링하면 열리고 빼면 닫힌다
export default function Dialog({ title, onClose, onSubmit, saving, error, formRef, actions, closeButton = true, className, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const opener = document.activeElement;
    ref.current.showModal();
    ref.current.querySelector('input, select, textarea')?.focus();
    // close()를 부르면 늦게 온 close 이벤트가 새로 연 대화상자를 닫을 수 있다
    return () => opener?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className={className ? `dialog ${className}` : 'dialog'}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); if (!saving) onClose(); }}
      onClose={onClose}
    >
      <form noValidate ref={formRef} onSubmit={(e) => { e.preventDefault(); onSubmit?.(e); }}>
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          {closeButton && <button type="button" disabled={saving} onClick={onClose}>{t('닫기')}</button>}
        </div>
        {children}
        {error && !error.fields && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
        {actions && <div className="dialog-actions">{actions}</div>}
      </form>
    </dialog>
  );
}
