import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROGRESS_LABELS, REPEAT_LABELS, SHARE_STATUS_LABELS, SAVE_FAILED, SORT_LABELS, firstLetter } from './labels.js';

// entries 비교로 값과 함께 화면 표시 순서(키 순서)도 확인한다
const same = (actual, expected) => assert.deepEqual(Object.entries(actual), Object.entries(expected));

test('진행 상태 이름과 순서', () => {
  same(PROGRESS_LABELS, { overdue: '기한 경과', in_progress: '진행 중', not_started: '시작 전', completed: '완료' });
});

test('반복 이름과 순서', () => {
  same(REPEAT_LABELS, { none: '없음', daily: '매일', weekly: '매주', monthly: '매월', yearly: '매년' });
});

test('공유 상태 이름과 순서', () => {
  same(SHARE_STATUS_LABELS, {
    requested: '요청됨', active: '공유중', rejected: '거절됨', canceled: '취소됨', stopped: '중지됨', unsubscribed: '해지됨',
  });
});

test('firstLetter는 이모지를 쪼개지 않는다', () => {
  assert.equal(firstLetter('업무'), '업');
  assert.equal(firstLetter('🎉파티'), '🎉');
});

test('저장 실패 문구', () => {
  assert.equal(SAVE_FAILED, '저장하지 못했습니다. 다시 시도하세요.');
});

test('정렬 이름과 순서', () => {
  same(SORT_LABELS, { start_date: '시작일자', end_date: '종료일자', owner: '소유자', category: '카테고리', progress: '진행 상태' });
});
