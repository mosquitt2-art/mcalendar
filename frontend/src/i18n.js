import en from './en.js';

export const LANGUAGES = { ko: '한국어', en: 'English' };

// 브라우저를 닫거나 로그아웃해도 남는다. Node 테스트에는 저장소가 없을 수 있다
const saved = globalThis.localStorage?.getItem('language');
export const language = Object.hasOwn(LANGUAGES, saved ?? '') ? saved : 'ko';

/** 다시 불러와야 이미 만들어진 문구까지 모두 바뀐다 */
export function changeLanguage(next) {
  localStorage.setItem('language', next);
  location.reload();
}

/** 한국어 문구가 키다. 서버가 준 문구도 옮기며, 사전에 없으면 한국어 그대로 보인다 */
export function t(ko, params = {}) {
  const text = language === 'en' && Object.hasOwn(en, ko) ? en[ko] : ko;
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name]);
}
