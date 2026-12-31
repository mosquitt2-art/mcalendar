import { t } from './i18n.js';

// 키 순서가 화면 표시 순서다
export const PROGRESS_LABELS = { overdue: t('기한 경과'), in_progress: t('진행 중'), not_started: t('시작 전'), completed: t('완료') };

export const REPEAT_LABELS = { none: t('없음'), daily: t('매일'), weekly: t('매주'), monthly: t('매월'), yearly: t('매년') };

export const SHARE_STATUS_LABELS = {
  requested: t('요청됨'), active: t('공유중'), rejected: t('거절됨'),
  canceled: t('취소됨'), stopped: t('중지됨'), unsubscribed: t('해지됨'),
};

// name[0]은 이모지 같은 보조 평면 글자를 반으로 자른다
export const firstLetter = (name) => [...name][0];

// 서버가 만든 이름이라 화면에서 옮긴다. '기본'은 다른 카테고리에 쓸 수 없는 이름이다(A-06, 07)
export const categoryLabel = (name) => (name === '기본' ? t('기본') : name);

/** 자신의 표시 이름 끝에 붙은 (나)를 옮긴다 */
export const ownName = (name) => name.replace(/\(나\)$/, () => t('(나)'));

export const SAVE_FAILED = t('저장하지 못했습니다. 다시 시도하세요.');

export const SORT_LABELS = { start_date: t('시작일자'), end_date: t('종료일자'), owner: t('소유자'), category: t('카테고리'), progress: t('진행 상태') };
