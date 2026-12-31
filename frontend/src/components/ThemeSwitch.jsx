import { useState } from 'react';
import { t } from '../i18n.js';

const THEMES = { system: t('시스템'), light: t('라이트'), dark: t('다크') };

// 저장한 값은 첫 화면이 깜박이지 않도록 index.html이 먼저 적용한다
export default function ThemeSwitch() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') ?? 'system');

  const change = (next) => {
    localStorage.setItem('theme', next);
    document.documentElement.dataset.theme = next;
    setTheme(next);
  };

  return (
    <div role="group" aria-label={t('화면 색')}>
      {Object.entries(THEMES).map(([value, name]) => (
        <button key={value} type="button" className="link-button" aria-pressed={value === theme} onClick={() => change(value)}>
          {name}
        </button>
      ))}
    </div>
  );
}
