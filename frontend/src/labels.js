// 키 순서가 화면 표시 순서다
export const PROGRESS_LABELS = { overdue: '기한 경과', in_progress: '진행 중', not_started: '시작 전', completed: '완료' };

export const REPEAT_LABELS = { none: '없음', daily: '매일', weekly: '매주', monthly: '매월', yearly: '매년' };

export const SHARE_STATUS_LABELS = {
  requested: '요청됨', active: '공유중', rejected: '거절됨',
  canceled: '취소됨', stopped: '중지됨', unsubscribed: '해지됨',
};

// name[0]은 이모지 같은 보조 평면 글자를 반으로 자른다
export const firstLetter = (name) => [...name][0];

export const SAVE_FAILED = '저장하지 못했습니다. 다시 시도하세요.';

export const SORT_LABELS = { start_date: '시작일자', end_date: '종료일자', owner: '소유자', category: '카테고리', progress: '진행 상태' };
