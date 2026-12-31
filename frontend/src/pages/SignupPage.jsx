import { Link, useNavigate } from 'react-router';
import { request } from '../api.js';
import Field from '../components/Field.jsx';
import { SAVE_FAILED } from '../labels.js';
import { useSave } from '../useSave.js';
import { t } from '../i18n.js';

export default function SignupPage() {
  const navigate = useNavigate();
  const { saving, error, save, formRef } = useSave();

  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    save(async () => {
      await request('POST', '/api/auth/signup', body);
      navigate('/login', { state: { signedUp: true } });
    });
  };

  return (
    <form className="auth" noValidate ref={formRef} onSubmit={submit}>
      <h1>{t('회원가입')}</h1>
      <Field label={t('로그인 식별자')} name="loginId" autoComplete="username" autoCapitalize="none" error={error?.fields?.loginId} />
      <Field label={t('비밀번호 (8자 이상)')} name="password" type="password" autoComplete="new-password" error={error?.fields?.password} />
      <Field label={t('이름')} name="name" autoComplete="name" error={error?.fields?.name} />
      <Field label={t('생년월일')} name="birthDate" type="date" autoComplete="bday" error={error?.fields?.birthDate} />
      {error && !error.fields && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
      <button type="submit" className="primary" disabled={saving}>{t('가입')}</button>
      <Link to="/login">{t('로그인')}</Link>
    </form>
  );
}
