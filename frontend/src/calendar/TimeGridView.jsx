import { useEffect, useRef } from 'react';
import { daysBetween, formatRange, today, weekday } from '../dates.js';
import { durationMinutes, inAllDayRow, layoutBars, layoutDay, toMinutes } from './layout.js';
import { Occurrence, barClass, classes, dayClass, isDropDate } from './MonthView.jsx';
import { t } from '../i18n.js';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const PX = 0.8; // 1시간 48px

/** 끌어 놓을 시간의 상자. 자정에서 자른다 */
function DropBox({ drag, date }) {
  if (!drag?.newStart || inAllDayRow(drag.occurrence)) return null;
  const start = toMinutes(drag.newStart.startTime) - daysBetween(drag.newStart.startDate, date) * 1440;
  const top = Math.max(0, start);
  const bottom = Math.min(1440, start + Math.max(25, durationMinutes(drag.occurrence)));
  return top < bottom && <div className="cal-drop-box" style={{ top: top * PX, height: (bottom - top) * PX }} />;
}

export default function TimeGridView({ days, occurrences, drag, onOpen, onMore, onGrab }) {
  const scroller = useRef(null);
  useEffect(() => { scroller.current.scrollTop = 8 * 60 * PX; }, []);

  const week = days.length > 1;
  const columns = { gridTemplateColumns: `48px repeat(${days.length}, minmax(0, 1fr))` };
  const { bars } = layoutBars(days, occurrences.filter(inAllDayRow));
  const lanes = Math.max(1, ...bars.map(({ lane }) => lane + 1));
  const dropsAllDay = drag && inAllDayRow(drag.occurrence);

  const block = ({ occurrence, top, bottom, column, columns: count }) => {
    const height = (bottom - top) * PX;
    const short = height < 48; // 제목, 소유자, 시간이 한 줄씩 들어가지 않는다
    return (
      <Occurrence
        key={`${occurrence.scheduleId} ${occurrence.startDate}`}
        occurrence={occurrence}
        showTime={occurrence.isMine || !short}
        onOpen={onOpen}
        onGrab={onGrab}
        dragging={drag?.occurrence === occurrence}
        className={classes('cal-block', short && 'cal-short')}
        style={{
          top: top * PX,
          // 공유받은 일정은 소유자가 잘리지 않도록 늘어날 수 있다
          [occurrence.isMine ? 'height' : 'minHeight']: height,
          left: `${(column / count) * 100}%`,
          width: `calc(${100 / count}% - 2px)`,
        }}
      />
    );
  };

  return (
    <div className="cal-time-grid">
      {week && (
        <div className="cal-time-row cal-time-head" style={columns}>
          <span />
          {days.map((date) => (
            <span key={date} className={dayClass(date)}>{Number(date.slice(8))} {weekday(date)}</span>
          ))}
        </div>
      )}
      <div className="cal-time-row cal-all-day" style={{ ...columns, gridTemplateRows: `repeat(${lanes}, auto) 1fr` }}>
        <span className="cal-hour">{t('종일')}</span>
        {days.map((date, col) => (
          <div
            key={date}
            data-date={date}
            className={classes('cal-column', date === today() && 'cal-today', dropsAllDay && isDropDate(drag, date) && 'cal-drop')}
            style={{ gridColumn: col + 2 }}
          />
        ))}
        {bars.map((bar) => (
          <Occurrence
            key={`${bar.occurrence.scheduleId} ${bar.occurrence.startDate}`}
            occurrence={bar.occurrence}
            showTime
            onOpen={onOpen}
            onGrab={onGrab}
            dragging={drag?.occurrence === bar.occurrence}
            className={barClass(bar)}
            style={{ gridRow: bar.lane + 1, gridColumn: `${bar.startCol + 2} / ${bar.endCol + 3}` }}
          />
        ))}
      </div>
      {/* 요일 줄과 종일 줄을 스크롤 밖에 둬야 그 아래 가려진 시간 칸이 잡히지 않는다 */}
      <div ref={scroller} className="cal-scroll" tabIndex={0} role="region" aria-label={t('시간별 일정')}>
        <div className="cal-hours" style={columns}>
          <div>
            {HOURS.map((hour) => <div key={hour} className="cal-hour">{t('{hour}시', { hour })}</div>)}
          </div>
          {days.map((date) => {
            const { blocks, more } = layoutDay(date, occurrences, week ? 2 : undefined);
            return (
              <div key={date} data-date={date} data-time="" className={classes('cal-column', date === today() && 'cal-today')}>
                {blocks.map(block)}
                {more.map(({ top, bottom, count }) => (
                  <button
                    key={top}
                    type="button"
                    className="cal-more cal-block-more"
                    style={{ top: top * PX, height: (bottom - top) * PX }}
                    aria-label={`${formatRange('day', date)} ${t('+{count}개', { count })}`}
                    onClick={() => onMore(date)}
                  >
                    {t('+{count}개', { count })}
                  </button>
                ))}
                <DropBox drag={drag} date={date} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
