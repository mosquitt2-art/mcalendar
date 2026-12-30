import { lastEndDate } from './recurrence.js';

/** 5.1의 진행 상태. now는 한국 시간 { date, time } */
export function scheduleProgress(schedule, now) {
  if (schedule.isCompleted) return 'completed';
  if (`${now.date} ${now.time}` < `${schedule.startDate} ${schedule.startTime ?? '00:00'}`) {
    return 'not_started';
  }
  const end = lastEndDate(schedule);
  return end !== null && now.date > end ? 'overdue' : 'in_progress';
}
