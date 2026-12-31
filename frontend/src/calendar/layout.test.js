import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWeeks, onDate, durationMinutes, inAllDayRow, layoutBars, layoutDay, dropStart } from './layout.js';

let nextId = 0;
const occ = (startDate, endDate = startDate, startTime = null, endTime = null, title = '') =>
  ({ scheduleId: ++nextId, title, startDate, endDate, startTime, endTime });
const jan = (d) => `2027-01-${String(d).padStart(2, '0')}`;
const bar = (title, from, to = from) => occ(jan(from), jan(to), null, null, title);
const timed = (title, start, end, d = 15, endDay = d) => occ(jan(d), jan(endDay), start, end, title);

const week = [10, 11, 12, 13, 14, 15, 16].map(jan);

test('toWeeks는 7일씩 나눈다', () => {
  assert.deepEqual(toWeeks('2027-01-10', '2027-01-16'), [week]);
  const weeks = toWeeks('2026-12-27', '2027-02-06');
  assert.equal(weeks.length, 6);
  assert.ok(weeks.every((w) => w.length === 7));
  assert.equal(weeks[0][4], '2026-12-31');
  assert.equal(weeks[0][5], '2027-01-01');
  assert.equal(weeks[5][6], '2027-02-06');
});

test('onDate는 겹치는 회차를 종일, 전날 시작, 시작시간순으로 준다', () => {
  const late = timed('늦게', '15:00', '16:00');
  const first = timed('먼저', '09:00', '10:00');
  const same = timed('같은 시각', '09:00', '09:30');
  const overnight = timed('전날부터', '22:00', '02:00', 14, 15);
  const allDay = bar('종일', 15);
  const other = bar('다른 날', 16);
  const input = [late, first, other, overnight, same, allDay];
  assert.deepEqual(onDate(input, jan(15)).map((o) => o.title), ['종일', '전날부터', '먼저', '같은 시각', '늦게']);
  assert.equal(onDate(input, jan(15))[0], allDay, '원래 객체를 준다');
  assert.equal(input[0], late, '입력 배열은 그대로');
  assert.deepEqual(onDate(input, jan(13)), []);
  assert.deepEqual(onDate(input, jan(14)), [overnight]);
});

test('durationMinutes와 inAllDayRow는 1440분을 경계로 한다', () => {
  assert.equal(durationMinutes(timed('', '10:00', '11:30')), 90);
  assert.equal(durationMinutes(timed('', '22:00', '02:00', 15, 16)), 240);
  assert.equal(durationMinutes(timed('', '10:00', '10:00')), 0);
  assert.equal(inAllDayRow(bar('', 15)), true);
  assert.equal(inAllDayRow(timed('', '10:00', '10:00', 15, 16)), true);
  assert.equal(inAllDayRow(timed('', '10:00', '09:59', 15, 16)), false);
  assert.equal(inAllDayRow(timed('', '00:00', '23:59')), false);
});

const bars = (days, list, max) => {
  const r = layoutBars(days, list, max);
  return {
    bars: r.bars.map((b) => `${b.occurrence.title} ${b.lane} ${b.startCol}~${b.endCol}`).sort(),
    more: r.more.toSorted((a, b) => a.col - b.col).map(({ col, lane, count }) => ({ col, lane, count })),
  };
};

test('layoutBars: 긴 막대 아래에 겹치는 막대', () => {
  assert.deepEqual(bars(week, [bar('A', 10, 12), bar('B', 11)], 3), { bars: ['A 0 0~2', 'B 1 1~1'], more: [] });
});

test('layoutBars: 하루 3건은 모두, 4건은 2건과 더보기', () => {
  const three = ['a', 'b', 'c'].map((n) => bar(n, 14));
  assert.deepEqual(bars(week, three, 3), { bars: ['a 0 4~4', 'b 1 4~4', 'c 2 4~4'], more: [] });
  assert.deepEqual(bars(week, [...three, bar('d', 14)], 3), {
    bars: ['a 0 4~4', 'b 1 4~4'], more: [{ col: 4, lane: 2, count: 2 }],
  });
});

test('layoutBars: max를 생략하면 모두 보인다', () => {
  const r = bars(week, ['a', 'b', 'c', 'd'].map((n) => bar(n, 14)));
  assert.deepEqual(r, { bars: ['a 0 4~4', 'b 1 4~4', 'c 2 4~4', 'd 3 4~4'], more: [] });
});

test('layoutBars: 긴 것이 먼저이고 넘치는 날만 숨긴다', () => {
  const list = [bar('a', 11), bar('b', 11), bar('c', 11), bar('L', 10, 14)];
  assert.deepEqual(bars(week, list, 3), {
    bars: ['L 0 0~4', 'a 1 1~1'], more: [{ col: 1, lane: 2, count: 2 }],
  });
});

test('layoutBars: 일부 날만 숨은 막대는 보이는 구간만 그린다', () => {
  const list = [bar('L', 10, 13), bar('M', 11, 13), bar('N', 12, 14), bar('x', 12)];
  assert.deepEqual(bars(week, list, 3), {
    bars: ['L 0 0~3', 'M 1 1~3', 'N 2 3~4'], more: [{ col: 2, lane: 2, count: 2 }],
  });
});

test('layoutBars: 기간 밖은 빼고 잘린 쪽은 isStart, isEnd가 거짓', () => {
  const cut = bar('앞', 8, 12);
  const tail = bar('뒤', 15, 20);
  const r = layoutBars(week, [cut, tail, bar('밖', 3, 9), bar('밖', 17, 18)], 3);
  assert.equal(r.bars.length, 2);
  const get = (o) => r.bars.find((b) => b.occurrence === o);
  assert.deepEqual(
    [get(cut).startCol, get(cut).isStart, get(cut).endCol, get(cut).isEnd], [0, false, 2, true],
  );
  assert.deepEqual(
    [get(tail).startCol, get(tail).isStart, get(tail).endCol, get(tail).isEnd], [5, true, 6, false],
  );
});

test('layoutBars: 무작위 입력에서도 겹치지 않고 건수가 맞는다', () => {
  let seed = 20270113; // 고정 시드 (mulberry32)
  const random = (n) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) % n);
  };
  const date = (offset) => new Date(Date.UTC(2027, 0, 10 + offset)).toISOString().slice(0, 10);

  for (let round = 0; round < 3000; round += 1) {
    const list = Array.from({ length: random(12) }, () => {
      const start = random(16) - 5;
      return occ(date(start), date(start + random(random(2) ? 3 : 12)));
    });
    for (const max of [3, undefined]) {
      const { bars: result, more } = layoutBars(week, list, max);
      const context = () => JSON.stringify({ round, max, list: list.map((o) => [o.startDate, o.endDate]) });
      assert.equal(new Set(more.map((m) => m.col)).size, more.length, context());
      week.forEach((day, col) => {
        const total = list.filter((o) => o.startDate <= day && day <= o.endDate);
        const shown = result.filter((b) => b.startCol <= col && col <= b.endCol);
        const hidden = more.find((m) => m.col === col);
        assert.equal(shown.length + (hidden?.count ?? 0), total.length, context());
        assert.equal(shown.length, max && total.length > max ? max - 1 : total.length, context());
        assert.equal(new Set(shown.map((b) => b.occurrence)).size, shown.length, context());
        assert.ok(shown.every((b) => total.includes(b.occurrence)), context());
        const lanes = [...shown.map((b) => b.lane), ...(hidden ? [hidden.lane] : [])];
        assert.equal(new Set(lanes).size, lanes.length, context());
        assert.ok(lanes.every((l) => l >= 0 && (!max || l < max)), context());
      });
      for (const b of result) {
        assert.equal(b.isStart, week[b.startCol] === b.occurrence.startDate, context());
        assert.equal(b.isEnd, week[b.endCol] === b.occurrence.endDate, context());
      }
    }
  }
});

const day = (list, maxColumns, date = jan(15)) => {
  const r = layoutDay(date, list, maxColumns);
  return {
    blocks: r.blocks.map((b) => `${b.occurrence.title} ${b.top}-${b.bottom} ${b.column}/${b.columns}`).sort(),
    more: r.more.map(({ top, bottom, count }) => ({ top, bottom, count })),
  };
};
const only = (blocks) => ({ blocks, more: [] });

test('layoutDay: 겹치면 나란히, 끝=시작이면 겹치지 않는다', () => {
  assert.deepEqual(
    day([timed('A', '14:00', '15:00'), timed('B', '14:30', '16:00')]),
    only(['A 840-900 0/2', 'B 870-960 1/2']),
  );
  assert.deepEqual(
    day([timed('A', '14:00', '15:00'), timed('B', '15:00', '16:00')]),
    only(['A 840-900 0/1', 'B 900-960 0/1']),
  );
});

test('layoutDay: 열 수를 넘으면 첫 열만 남기고 하나로 묶는다', () => {
  const list = [timed('A', '10:00', '12:00'), timed('B', '10:00', '11:00'), timed('C', '10:30', '11:30')];
  assert.deepEqual(day(list, 2), { blocks: ['A 600-720 0/2'], more: [{ top: 600, bottom: 690, count: 2 }] });
  assert.deepEqual(day(list), only(['A 600-720 0/3', 'B 600-660 1/3', 'C 630-690 2/3']));
});

test('layoutDay: 이어져 겹쳐도 동시에 2건이면 모두 보인다', () => {
  const list = [timed('A', '09:00', '10:30'), timed('B', '10:00', '11:30'), timed('C', '11:00', '12:00')];
  assert.deepEqual(day(list, 2), only(['A 540-630 0/2', 'B 600-690 1/2', 'C 660-720 0/2']));
});

test('layoutDay: 자정에서 나눈다', () => {
  const o = timed('밤', '22:00', '02:00', 15, 16);
  assert.deepEqual(day([o]), only(['밤 1320-1440 0/1']));
  assert.deepEqual(day([o], undefined, jan(16)), only(['밤 0-120 0/1']));
  assert.equal(layoutDay(jan(16), [o]).blocks[0].occurrence, o);
  assert.deepEqual(day([o], undefined, jan(14)), only([]));
  assert.deepEqual(day([timed('', '22:00', '00:00', 15, 16)], undefined, jan(16)), only([]));
});

test('layoutDay: 짧은 일정은 25분 높이를 갖고 그 범위로 겹침을 판단한다', () => {
  assert.deepEqual(day([timed('0', '10:00', '10:00')]), only(['0 600-625 0/1']));
  assert.deepEqual(day([timed('끝', '23:50', '23:55')]), only(['끝 1415-1440 0/1']));
  assert.deepEqual(
    day([timed('A', '10:00', '10:10'), timed('B', '10:10', '10:20')]),
    only(['A 600-625 0/2', 'B 610-635 1/2']),
  );
  assert.deepEqual(
    day([timed('A', '10:00', '10:25'), timed('B', '10:25', '10:50')]),
    only(['A 600-625 0/1', 'B 625-650 0/1']),
  );
});

test('layoutDay: 종일과 24시간 이상은 그리지 않는다', () => {
  assert.deepEqual(day([bar('종일', 15), timed('하루', '10:00', '10:00', 15, 16)]), only([]));
  assert.deepEqual(day([timed('A', '10:00', '09:59', 15, 16)]), only(['A 600-1440 0/1']));
});

const drop = (o, grab, to) => dropStart(o, grab, to);
const at = (d, minutes = null) => ({ date: jan(d), minutes });
const start = (d, startTime) => ({ startDate: jan(d), startTime });

test('dropStart: 월뷰와 종일 줄은 날짜만 옮긴다', () => {
  const allDay = bar('', 10, 12);
  assert.deepEqual(drop(allDay, at(11), at(15)), start(14, null));
  assert.deepEqual(drop(allDay, at(11), at(15, 600)), start(14, null));
  const long = timed('', '10:00', '15:00', 1, 3);
  assert.deepEqual(drop(long, at(2), at(3, 600)), start(2, '10:00'));
});

test('dropStart: 시간 칸은 옮긴 만큼 더해 15분에 맞춘다', () => {
  const o = timed('', '14:00', '15:00');
  assert.deepEqual(drop(o, at(15, 870), at(14, 993)), start(14, '16:00'));
  assert.deepEqual(drop(o, at(15, 870), at(15, 877)), start(15, '14:00'), '7분은 내림');
  assert.deepEqual(drop(o, at(15, 870), at(15, 878)), start(15, '14:15'), '8분은 올림');
});

test('dropStart: 날짜를 넘어간다', () => {
  assert.deepEqual(drop(timed('', '22:00', '02:00', 15, 16), at(16, 60), at(16, 180)), start(16, '00:00'));
  assert.deepEqual(drop(timed('', '00:30', '01:30'), at(15, 60), at(15, 0)), start(14, '23:30'));
});

test('dropStart: 달력 밖과 시간 칸에서 종일 줄은 null', () => {
  const o = timed('', '14:00', '15:00');
  assert.equal(drop(o, at(15, 870), null), null);
  assert.equal(drop(o, at(15), null), null);
  assert.equal(drop(o, at(15, 870), at(14)), null);
});

test('dropStart: 1000~9999년 밖이면 null', () => {
  const last = occ('9999-12-31');
  assert.equal(drop(last, { date: '9999-12-30', minutes: null }, { date: '9999-12-31', minutes: null }), null);
  const first = occ('1000-01-01');
  assert.equal(drop(first, { date: '1000-01-02', minutes: null }, { date: '1000-01-01', minutes: null }), null);
  const late = occ('9999-12-31', '9999-12-31', '23:00', '23:30');
  assert.equal(drop(late, { date: '9999-12-31', minutes: 1380 }, { date: '9999-12-31', minutes: 1439 }), null);
});
