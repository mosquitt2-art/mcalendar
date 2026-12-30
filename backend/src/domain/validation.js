import { daysBetween, isDate, isTime, minutesBetween } from './dates.js';
import { InputError, NotFoundError } from './errors.js';

// 규칙은 정리한 값이나 Bad(오류 코드)를 돌려준다.
class Bad {
  constructor(code) {
    this.code = code;
  }
}
const required = new Bad('required');
const invalid = new Bad('invalid_format');

const blank = (v) => v === undefined || v === null || v === '';
const isString = (v) => typeof v === 'string' && !v.includes('\0');
const length = (v) => [...v].length;

const text = (max, tooLong) => (v) => {
  if (v === undefined || v === null) return required;
  if (!isString(v)) return invalid;
  const trimmed = v.trim();
  if (!trimmed) return required;
  return length(trimmed) > max ? new Bad(tooLong) : trimmed;
};

const date = (v) => {
  if (blank(v)) return required;
  return isDate(v) ? v : invalid;
};

// 생략만 required. null은 '없음'이다.
const nullable = (valid) => (v) => {
  if (v === undefined) return required;
  return v === null || valid(v) ? v : invalid;
};

const oneOf = (values) => (v) => {
  if (blank(v)) return required;
  return values.includes(v) ? v : invalid;
};

function parse(input, rules) {
  const value = {};
  const fields = {};
  for (const [key, rule] of Object.entries(rules)) {
    const result = rule(input[key]);
    if (result instanceof Bad) fields[key] = result.code;
    else value[key] = result;
  }
  return { value, fields };
}

const inIdRange = (id) => id >= 1 && id <= 2147483647;

function done({ value, fields }) {
  if (Object.keys(fields).length) throw new InputError(fields);
  return value;
}

export function validateSignup(input, today) {
  return done(parse(input, {
    loginId: (v) => {
      if (blank(v)) return required;
      if (!isString(v)) return invalid;
      if (/\s/.test(v)) return new Bad('login_id_has_space');
      return length(v) > 50 ? new Bad('login_id_too_long') : v;
    },
    password: (v) => {
      if (blank(v)) return required;
      if (typeof v !== 'string') return invalid;
      return length(v) < 8 ? new Bad('password_too_short') : v;
    },
    name: text(50, 'user_name_too_long'),
    birthDate: (v) => {
      const result = date(v);
      return result === v && v >= today ? new Bad('birth_date_not_past') : result;
    },
  }));
}

export const validateCategoryName = (input) =>
  done(parse(input, { name: text(20, 'category_name_too_long') }));

export const validateShareRequest = (input) =>
  done(parse(input, {
    loginId: (v) => {
      if (blank(v)) return required;
      return isString(v) ? v : invalid;
    },
    message: text(200, 'message_too_long'),
  }));

// A-16: 반복 유형별 한 회차의 최대 일수
const REPEAT_LIMIT = { daily: 1, weekly: 7, monthly: 28, yearly: 365 };
const REPEAT_TYPES = ['none', ...Object.keys(REPEAT_LIMIT)];

const SCHEDULE_RULES = {
  title: text(100, 'title_too_long'),
  startDate: date,
  endDate: date,
  startTime: nullable(isTime),
  endTime: nullable(isTime),
  repeatType: oneOf(REPEAT_TYPES),
  repeatUntil: nullable(isDate),
};

function validateSchedule(input, extraRules) {
  const { value, fields } = parse(input, { ...SCHEDULE_RULES, ...extraRules });
  const ok = (...keys) => keys.every((key) => !fields[key]);
  const { startDate, endDate, startTime, endTime, repeatType, repeatUntil } = value;

  if (ok('startTime', 'endTime') && (startTime === null) !== (endTime === null)) {
    fields[startTime === null ? 'startTime' : 'endTime'] = 'time_pair_required';
  }
  if (ok('startDate', 'endDate') && endDate < startDate) fields.endDate = 'end_before_start';
  if (ok('startDate', 'endDate', 'startTime', 'endTime')
    && startDate === endDate && startTime !== null && endTime < startTime) {
    fields.endTime = 'end_before_start';
  }
  if (ok('startDate', 'repeatType', 'repeatUntil')
    && repeatType !== 'none' && repeatUntil !== null && repeatUntil < startDate) {
    fields.repeatUntil = 'repeat_until_before_start';
  }
  if (ok('startDate', 'endDate', 'startTime', 'endTime', 'repeatType') && repeatType !== 'none') {
    const limit = REPEAT_LIMIT[repeatType];
    const tooLong = startTime === null
      ? daysBetween(startDate, endDate) + 1 > limit
      : minutesBetween(startDate, startTime, endDate, endTime) > limit * 1440;
    if (tooLong) fields.repeatType = `${repeatType}_too_long`;
  }
  if (repeatType === 'none' && ok('repeatUntil')) value.repeatUntil = null;

  done({ value, fields });
  // 범위를 벗어난 ID는 없는 ID와 같다. SQL에 넣으면 500이 된다.
  if (value.categoryId !== null && !inIdRange(value.categoryId)) {
    throw new NotFoundError();
  }
  return value;
}

const integer = (v) => (Number.isInteger(v) ? v : invalid);

export const validateNewSchedule = (input) =>
  validateSchedule(input, { categoryId: (v) => (v === undefined ? null : integer(v)) });

export const validateScheduleUpdate = (input) =>
  validateSchedule(input, {
    categoryId: (v) => (blank(v) ? required : integer(v)),
    isCompleted: (v) => {
      if (blank(v)) return required;
      return typeof v === 'boolean' ? v : invalid;
    },
  });

// 쿼리 값은 undefined, 문자열, 문자열 배열이다.
const list = (valid, convert = (v) => v) => (v) => {
  if (v === undefined) return [];
  const values = [v].flat();
  return values.every(valid) ? values.map(convert) : invalid;
};
const ids = list((v) => typeof v === 'string' && /^-?\d+$/.test(v), Number);

const PROGRESS = ['overdue', 'in_progress', 'not_started', 'completed'];
const SORTS = ['start_date', 'end_date', 'owner', 'category', 'progress'];

function comparePeriod({ value, fields }, maxDays = Infinity) {
  const { from, to } = value;
  if (from && to) {
    if (to < from) fields.to = 'period_end_before_start';
    else if (daysBetween(from, to) + 1 > maxDays) fields.to = 'period_too_long';
  }
  return done({ value, fields });
}

export function validateScheduleQuery(query) {
  const optionalDate = (v) => {
    if (v === undefined) return null;
    return isDate(v) ? v : invalid;
  };
  return comparePeriod(parse(query, {
    userIds: ids,
    categoryIds: ids,
    progress: list((v) => PROGRESS.includes(v)),
    from: optionalDate,
    to: optionalDate,
    sort: (v) => {
      if (v === undefined) return 'start_date';
      return SORTS.includes(v) ? v : invalid;
    },
  }));
}

export const validateOccurrenceQuery = (query) =>
  comparePeriod(parse(query, { userIds: ids, categoryIds: ids, from: date, to: date }), 42);

export const validateLogin = (input) => {
  // 식별자의 \0은 SQL에 넣으면 500이 된다
  const rule = (valid) => (v) => {
    if (blank(v)) return required;
    return valid(v) ? v : invalid;
  };
  return done(parse(input, {
    loginId: rule(isString),
    password: rule((v) => typeof v === 'string'),
  }));
};

export function validateCompletion({ isCompleted }) {
  if (typeof isCompleted !== 'boolean') throw new InputError();
  return { isCompleted };
}

export function validateMove(input) {
  const points = [input.occurrenceStart, input.newStart, input.firstStart];
  if (!points.every((p) => isDate(p?.startDate) && (p.startTime === null || isTime(p.startTime)))
    || new Set(points.map((p) => p.startTime === null)).size > 1) {
    throw new InputError();
  }
  const [occurrenceStart, newStart, firstStart] =
    points.map(({ startDate, startTime }) => ({ startDate, startTime }));
  return { occurrenceStart, newStart, firstStart };
}

export function validateCategoryIds(input) {
  const value = done(parse(input, {
    categoryIds: (v) => {
      if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return new Bad('category_required');
      return Array.isArray(v) && v.every(Number.isInteger) && new Set(v).size === v.length ? v : invalid;
    },
  }));
  if (!value.categoryIds.every(inIdRange)) throw new NotFoundError();
  return value;
}

/** 경로의 ID. ID는 1부터라 0은 어떤 행과도 맞지 않는다 */
export const toId = (value) => (/^\d+$/.test(value) && inIdRange(Number(value)) ? Number(value) : 0);
