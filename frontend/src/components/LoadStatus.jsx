import { t } from '../i18n.js';

export default function LoadStatus({ error, onRetry }) {
  return (
    <div className={error ? 'status status-failed' : 'status'} role="status">
      <p>{error ? t('불러오지 못했습니다.') : t('불러오는 중입니다.')}</p>
      {error && <button type="button" onClick={onRetry}>{t('다시 시도')}</button>}
    </div>
  );
}
