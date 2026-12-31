import { useSave } from '../useSave.js';
import Dialog from './Dialog.jsx';
import { t } from '../i18n.js';

// 성공한 뒤 닫는 일은 onConfirm이 한다
export default function ConfirmDialog({ title, message, actionLabel, danger = true, onConfirm, onClose, onStale }) {
  const { saving, error, save, formRef } = useSave(onStale);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      onSubmit={() => save(onConfirm)}
      saving={saving}
      error={error}
      formRef={formRef}
      closeButton={false}
      className="dialog-confirm"
      actions={(
        <>
          <button type="button" disabled={saving} onClick={onClose}>{t('돌아가기')}</button>
          <button type="submit" disabled={saving} className={danger ? 'danger-solid' : 'primary'}>{actionLabel}</button>
        </>
      )}
    >
      <p>{message}</p>
    </Dialog>
  );
}
