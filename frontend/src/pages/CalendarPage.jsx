import { useState, useSyncExternalStore } from 'react';
import { request, withQuery } from '../api.js';
import { addDays, daysBetween, formatRange, shiftDate, today, viewRange } from '../dates.js';
import { SAVE_FAILED } from '../labels.js';
import { useLoad } from '../useLoad.js';
import { useSave } from '../useSave.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FilterPanel, { FilterButton } from '../components/FilterPanel.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import ScheduleDialog from '../dialogs/ScheduleDialog.jsx';
import { dropStart } from '../calendar/layout.js';
import MonthView from '../calendar/MonthView.jsx';
import TimeGridView from '../calendar/TimeGridView.jsx';
import WeekListView from '../calendar/WeekListView.jsx';
import { t } from '../i18n.js';

const VIEWS = { month: t('월'), week: t('주'), day: t('일') };
const PREVIOUS = { month: t('이전 달'), week: t('이전 주'), day: t('이전 날') };
const NEXT = { month: t('다음 달'), week: t('다음 주'), day: t('다음 날') };

const narrow = window.matchMedia('(width < 768px)');
const subscribe = (onChange) => {
  narrow.addEventListener('change', onChange);
  return () => narrow.removeEventListener('change', onChange);
};

/** 마우스가 가리키는 날짜와 0시부터의 분. 시간 칸이 아니면 분은 null, 달력 밖이면 null */
const locate = ({ clientX, clientY }) => {
  const el = document.elementsFromPoint(clientX, clientY).find((e) => e.matches('[data-date]'));
  if (!el) return null;
  const minutes = (clientY - el.getBoundingClientRect().top) / 0.8; // 1시간 48px
  return { date: el.dataset.date, minutes: 'time' in el.dataset ? Math.min(1439, Math.max(0, minutes)) : null };
};

export default function CalendarPage({ filter, onFilterChange }) {
  const mobile = useSyncExternalStore(subscribe, () => narrow.matches);
  // month는 보이는 달의 1일이다. 앞뒤 달의 날짜를 골라도 달이 바뀌지 않도록 date와 나눈다
  const [{ view, date, month }, setPlace] = useState(() => {
    const now = today();
    return { view: 'month', date: now, month: shiftDate('month', now, 0) };
  });
  const [dialog, setDialog] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [drag, setDrag] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const shown = view === 'month' ? month : date;
  const { from, to } = viewRange(view, shown);
  const { data, error, reload } = useLoad(withQuery('/api/occurrences', { from, to, ...filter }));

  const stale = (message) => {
    setDialog(null);
    setNotice(message);
    reload();
  };
  const { saving, error: moveError, save } = useSave(stale);

  const go = (nextView, nextDate) => {
    if (nextDate === null || viewRange(nextView, nextDate) === null) return;
    setPlace({ view: nextView, date: nextDate, month: shiftDate('month', nextDate, 0) });
  };
  const open = (next) => {
    setNotice('');
    setDialog(next);
  };
  const onOpen = ({ scheduleId }) => open({ scheduleId });

  const move = ({ occurrence, newStart }) => {
    setNotice('');
    const { scheduleId, startDate, startTime, firstStart } = occurrence;
    save(async () => {
      await request('POST', `/api/schedules/${scheduleId}/move`, {
        occurrenceStart: { startDate, startTime }, newStart, firstStart,
      });
      reload();
    });
  };

  const onGrab = (event, occurrence) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !occurrence.isMine || saving) return;
    const grab = locate(event);
    if (!grab) return;
    const { clientX, clientY } = event;
    const listeners = new AbortController();
    let dragging = false;
    let canceled = false;
    const listen = (type, handler) => window.addEventListener(type, handler, { signal: listeners.signal });
    const end = () => {
      listeners.abort();
      setDrag(null);
    };
    const target = (e) => dropStart(occurrence, grab, locate(e));

    listen('pointermove', (e) => {
      if (e.buttons === 0) {
        end();
        return;
      }
      if (canceled) return;
      dragging ||= Math.hypot(e.clientX - clientX, e.clientY - clientY) > 4;
      if (dragging) setDrag({ occurrence, newStart: target(e) });
    });
    listen('pointercancel', end);
    listen('blur', end);
    // 마우스를 놓을 때까지 기다려야 그때의 클릭으로 W-05가 열리지 않는다
    listen('keydown', (e) => {
      if (e.key !== 'Escape') return;
      canceled = true;
      setDrag(null);
    });
    listen('pointerup', (e) => {
      end();
      if (!dragging) return;
      const stopClick = (click) => click.stopPropagation();
      window.addEventListener('click', stopClick, { capture: true });
      setTimeout(() => window.removeEventListener('click', stopClick, { capture: true }), 0);
      if (canceled) return;
      const newStart = target(e); // 휠로 스크롤하면 pointermove가 오지 않아 다시 구한다
      if (!newStart || (newStart.startDate === occurrence.startDate && newStart.startTime === occurrence.startTime)) return;
      if (occurrence.repeatType === 'none') move({ occurrence, newStart });
      else setConfirm({ occurrence, newStart });
    });
  };

  const views = () => {
    const common = { occurrences: data, onOpen };
    const mouse = { drag, onGrab, onMore: (day) => go('day', day) };
    if (view === 'month') {
      return (
        <MonthView
          {...common}
          {...mouse}
          from={from}
          to={to}
          month={month}
          selected={date}
          mobile={mobile}
          onDay={(day) => (mobile ? setPlace({ view, date: day, month }) : open({ date: day }))}
        />
      );
    }
    const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
    return view === 'week' && mobile
      ? <WeekListView {...common} days={days} />
      : <TimeGridView {...common} {...mouse} days={days} />;
  };

  return (
    <div className="with-filter">
      <FilterPanel filter={filter} onFilterChange={onFilterChange} open={filterOpen} onClose={() => setFilterOpen(false)} />
      <div className="cal">
        <div className="toolbar cal-toolbar">
          <div className="cal-nav">
            <button type="button" aria-label={PREVIOUS[view]} onClick={() => go(view, shiftDate(view, shown, -1))}>&lt;</button>
            <h1 aria-live="polite">{formatRange(view, shown)}</h1>
            <button type="button" aria-label={NEXT[view]} onClick={() => go(view, shiftDate(view, shown, 1))}>&gt;</button>
          </div>
          <div className="cal-views" role="group" aria-label={t('보기')}>
            {Object.entries(VIEWS).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={key === view} onClick={() => go(key, date)}>{label}</button>
            ))}
          </div>
          <FilterButton filter={filter} onClick={() => setFilterOpen(true)} />
          <button
            type="button"
            className="primary cal-add"
            onClick={() => open({ date: view === 'day' || (view === 'month' && mobile) ? date : today() })}
          >
            {t('일정 등록')}
          </button>
        </div>
        {moveError && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {data ? views() : <LoadStatus error={error} onRetry={reload} />}
      </div>
      {dialog && (
        <ScheduleDialog
          {...dialog}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); reload(); }}
          onStale={stale}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={t("'{title}' 일정을 옮길까요?", { title: confirm.occurrence.title })}
          message={t('지난 회차를 포함한 모든 회차가 함께 이동합니다.')}
          actionLabel={t('이동')}
          danger={false}
          onClose={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); move(confirm); }}
        />
      )}
    </div>
  );
}
