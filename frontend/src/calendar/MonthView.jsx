import { daysBetween, formatRange, formatTimes, isSunday, today, weekday } from '../dates.js';
import { categoryLabel, firstLetter } from '../labels.js';
import { layoutBars, onDate, toWeeks } from './layout.js';
import { t } from '../i18n.js';

export const classes = (...names) => names.filter(Boolean).join(' ');

/** 요일과 오늘에 따른 날짜 글자의 모양 */
export const dayClass = (date) =>
  classes(isSunday(date) && 'cal-sunday', date === today() && 'cal-is-today');

/** 이어지는 쪽의 모서리를 없앤다 */
export const barClass = ({ isStart, isEnd }) =>
  classes('cal-bar', !isStart && 'cal-from-before', !isEnd && 'cal-to-next');

/** 끌어 놓을 날짜인지. 일정 길이만큼의 칸이 해당한다 */
export const isDropDate = (drag, date) => {
  if (!drag?.newStart) return false;
  const offset = daysBetween(drag.newStart.startDate, date);
  return offset >= 0 && offset <= daysBetween(drag.occurrence.startDate, drag.occurrence.endDate);
};

/** 세 뷰가 함께 쓰는 일정 버튼 */
export function Occurrence({ occurrence, showTime, onOpen, onGrab, dragging, className, style }) {
  const { isMine, categoryName, title, ownerDisplayName, startTime, endTime } = occurrence;
  return (
    <button
      type="button"
      className={classes('cal-occurrence', isMine ? 'cal-own' : 'cal-shared', dragging && 'cal-dragging', className)}
      style={style}
      onClick={() => onOpen(occurrence)}
      onPointerDown={onGrab && ((event) => onGrab(event, occurrence))}
    >
      <span className="cal-title">{isMine && <b>{firstLetter(categoryLabel(categoryName))}</b>}{isMine && ' '}{title}</span>
      {!isMine && <>{' '}<span className="cal-owner">{ownerDisplayName}</span></>}
      {showTime && startTime !== null && <>{' '}<span className="cal-time">{startTime}~<wbr />{endTime}</span></>}
    </button>
  );
}

/** 360px에서 하루의 일정을 시간순으로 보여 주는 목록 */
export function DayList({ date, occurrences, onOpen }) {
  const items = onDate(occurrences, date);
  if (items.length === 0) return <p className="cal-none">{t('일정 없음')}</p>;
  return (
    <ul className="cal-list">
      {items.map((o) => (
        <li key={`${o.scheduleId} ${o.startDate}`}>
          <span className="cal-time">{formatTimes(o.startTime, o.endTime)}</span>
          <Occurrence occurrence={o} onOpen={onOpen} className="cal-line" />
        </li>
      ))}
    </ul>
  );
}

const placeAt = (lane, startCol, endCol = startCol) => ({
  gridRow: lane + 2, gridColumn: `${startCol + 1} / ${endCol + 2}`,
});

export default function MonthView({
  from, to, month, selected, occurrences, mobile, drag, onDay, onOpen, onMore, onGrab,
}) {
  const weeks = toWeeks(from, to);
  const cellClass = (date) => classes(
    'cal-cell',
    date.slice(0, 7) !== month.slice(0, 7) && 'cal-other-month',
    date === today() && 'cal-today',
    isDropDate(drag, date) && 'cal-drop',
  );

  // 열을 정하지 않으면 칸이 일정 막대를 피해 밀린다
  const mobileCell = (date, col) => (
    <button
      key={date}
      type="button"
      data-date={date}
      className={classes(cellClass(date), date === selected && 'cal-selected')}
      style={{ gridColumn: col + 1 }}
      aria-pressed={date === selected}
      aria-label={t('{date}, 일정 {count}건', { date: formatRange('day', date), count: onDate(occurrences, date).length })}
      onClick={() => onDay(date)}
    >
      <span className={dayClass(date)}>{Number(date.slice(8))}</span>
    </button>
  );
  // 키보드로는 날짜 버튼을, 마우스로는 칸 전체를 누른다. 버튼의 클릭도 칸에서 받는다
  const cell = (date, col) => (
    <div key={date} data-date={date} className={cellClass(date)} style={{ gridColumn: col + 1 }} onClick={() => onDay(date)}>
      <button type="button" className={classes('cal-date', dayClass(date))} aria-label={t('{date} 일정 등록', { date: formatRange('day', date) })}>
        {Number(date.slice(8))}
      </button>
    </div>
  );

  // 칸 너비에는 한 글자만 들어가므로 이어진 막대에도 날마다 적는다
  const mobileBar = (bar) => {
    const { occurrence: o, lane, startCol, endCol } = bar;
    return (
      <span
        key={`${o.scheduleId} ${o.startDate} ${startCol}`}
        aria-hidden="true"
        className={classes('cal-letters', o.isMine ? 'cal-own' : 'cal-shared', barClass(bar))}
        style={placeAt(lane, startCol, endCol)}
      >
        {Array.from({ length: endCol - startCol + 1 }, (_, i) => (
          <b key={i}>{firstLetter(o.isMine ? categoryLabel(o.categoryName) : o.ownerDisplayName)}</b>
        ))}
      </span>
    );
  };
  const bar = (item) => (
    <Occurrence
      key={`${item.occurrence.scheduleId} ${item.occurrence.startDate} ${item.startCol}`}
      occurrence={item.occurrence}
      onOpen={onOpen}
      onGrab={onGrab}
      dragging={drag?.occurrence === item.occurrence}
      className={barClass(item)}
      style={placeAt(item.lane, item.startCol, item.endCol)}
    />
  );

  return (
    <>
      <div className={classes('cal-month', mobile && 'cal-month-mobile')}>
        <div className="cal-weekdays">
          {weeks[0].map((date) => (
            <span key={date} className={isSunday(date) ? 'cal-sunday' : undefined}>{weekday(date)}</span>
          ))}
        </div>
        {weeks.map((days) => {
          const { bars, more } = layoutBars(days, occurrences, 3);
          return (
            <div key={days[0]} className="cal-week">
              {days.map(mobile ? mobileCell : cell)}
              {bars.map(mobile ? mobileBar : bar)}
              {more.map(({ col, lane, count }) => (mobile ? (
                <span key={col} aria-hidden="true" className="cal-more" style={placeAt(lane, col)}>+{count}</span>
              ) : (
                <button
                  key={col}
                  type="button"
                  className="cal-more"
                  style={placeAt(lane, col)}
                  aria-label={`${formatRange('day', days[col])} ${t('+{count}개', { count })}`}
                  onClick={() => onMore(days[col])}
                >
                  {t('+{count}개', { count })}
                </button>
              )))}
            </div>
          );
        })}
      </div>
      {mobile && (
        <section className="cal-selected-day">
          <h2>{formatRange('day', selected)}</h2>
          <DayList date={selected} occurrences={occurrences} onOpen={onOpen} />
        </section>
      )}
    </>
  );
}
