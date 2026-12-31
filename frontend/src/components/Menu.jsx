import { NavLink } from 'react-router';
import { logout } from '../api.js';
import { useSave } from '../useSave.js';
import { t } from '../i18n.js';

export default function Menu() {
  const { saving, error, save } = useSave();
  return (
    <header>
      <nav className="menu">
        <span className="menu-name">MCalendar</span>
        <NavLink to="/" end>{t('캘린더')}</NavLink>
        <NavLink to="/schedules">{t('목록')}</NavLink>
        <NavLink to="/categories">{t('카테고리')}</NavLink>
        <NavLink to="/shares">{t('공유')}</NavLink>
        <button type="button" className="menu-logout" disabled={saving} onClick={() => save(logout)}>{t('로그아웃')}</button>
      </nav>
      {error && <p className="save-error" role="alert">{t('로그아웃하지 못했습니다. 다시 시도하세요.')}</p>}
    </header>
  );
}
