import { useState } from 'react';
import { request } from '../api.js';
import Dialog from '../components/Dialog.jsx';
import Field from '../components/Field.jsx';
import { useSave } from '../useSave.js';
import { t } from '../i18n.js';

export default function ShareRequestDialog({ onClose, onSaved }) {
  const [loginId, setLoginId] = useState('');
  const [message, setMessage] = useState('');
  const { saving, error, save, formRef } = useSave();
  const length = [...message.trim()].length; // 서버처럼 앞뒤 공백을 빼고, 이모지는 한 글자

  const submit = (event) => {
    event?.preventDefault();
    save(async () => {
      if (length > 200) {
        throw { status: 400, fields: { message: t('메시지는 200자까지 입력할 수 있습니다.') } };
      }
      await request('POST', '/api/shares', { loginId, message });
      onSaved();
    });
  };

  return (
    <Dialog
      title={t('공유 요청')}
      className="share-request"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
      formRef={formRef}
      actions={<button type="submit" className="primary" disabled={saving}>{t('요청')}</button>}
    >
      <Field
        label={t('상대의 로그인 식별자')}
        name="loginId"
        autoCapitalize="none"
        spellCheck={false}
        value={loginId}
        onChange={(e) => setLoginId(e.target.value)}
        error={error?.fields?.loginId}
        help={t('대소문자까지 정확히 입력하세요.')}
      />
      <Field
        label={t('메시지')}
        as="textarea"
        name="message"
        rows={3}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        error={error?.fields?.message}
        help={<span className="share-count">{length}/200</span>}
      />
    </Dialog>
  );
}
