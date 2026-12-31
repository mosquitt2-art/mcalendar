import { weekday } from '../dates.js';
import { DayList, classes, dayClass } from './MonthView.jsx';

export default function WeekListView({ days, occurrences, onOpen }) {
  return (
    <div className="cal-week-list">
      {days.map((date) => (
        <section key={date} data-date={date}>
          <h2 className={classes('cal-list-date', dayClass(date))}>{Number(date.slice(8))} {weekday(date)}</h2>
          <DayList date={date} occurrences={occurrences} onOpen={onOpen} />
        </section>
      ))}
    </div>
  );
}
