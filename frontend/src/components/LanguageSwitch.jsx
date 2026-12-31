import { LANGUAGES, changeLanguage, language } from '../i18n.js';

// 읽을 수 없는 언어에서도 찾을 수 있도록 언어 이름은 옮기지 않는다
export default function LanguageSwitch() {
  return (
    <div role="group" aria-label="언어 / Language">
      {Object.entries(LANGUAGES).map(([code, name]) => (
        <button
          key={code}
          type="button"
          lang={code}
          className="link-button"
          aria-pressed={code === language}
          onClick={() => { if (code !== language) changeLanguage(code); }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
