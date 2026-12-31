import { Link, useLocation } from 'react-router';
import { login } from '../api.js';
import Field from '../components/Field.jsx';
import { SAVE_FAILED } from '../labels.js';
import { useSave } from '../useSave.js';

export default function LoginPage({ expired }) {
  const signedUp = useLocation().state?.signedUp;
  const { saving, error, save, formRef } = useSave();

  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    save(() => login(body));
  };
  const failure = error?.status === 429
    ? '로그인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.'
    : error && !error.fields && SAVE_FAILED;

  return (
    <form className="auth" noValidate ref={formRef} onSubmit={submit}>
      <h1>MCalendar</h1>
      {signedUp && <p className="success" role="status">가입했습니다. 로그인하세요.</p>}
      {!signedUp && expired && <p className="notice" role="status">다시 로그인하세요.</p>}
      <Field label="로그인 식별자" name="loginId" autoComplete="username" autoCapitalize="none" error={error?.fields?.loginId} />
      <Field label="비밀번호" name="password" type="password" autoComplete="current-password" error={error?.fields?.password} />
      {failure && <p className="save-error" role="alert">{failure}</p>}
      <button type="submit" className="primary" disabled={saving}>로그인</button>
      <Link to="/signup">회원가입</Link>
    </form>
  );
}
