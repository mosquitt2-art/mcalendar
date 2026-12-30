// 오류 코드를 swagger.yaml의 문구로 바꾸는 유일한 곳이다.
import { ConflictError, InputError, NotFoundError, UnauthenticatedError } from '../domain/errors.js';

const FIELD_MESSAGES = {
  required: '필수 입력 항목입니다.',
  invalid_format: '형식이 올바르지 않습니다.',
  login_id_has_space: '로그인 식별자에는 공백을 쓸 수 없습니다.',
  login_id_too_long: '로그인 식별자는 50자까지 입력할 수 있습니다.',
  password_too_short: '비밀번호는 8자 이상이어야 합니다.',
  user_name_too_long: '이름은 50자까지 입력할 수 있습니다.',
  birth_date_not_past: '생년월일을 확인하세요.',
  category_name_too_long: '카테고리 이름은 20자까지 입력할 수 있습니다.',
  title_too_long: '제목은 100자까지 입력할 수 있습니다.',
  time_pair_required: '시작시간과 종료시간을 모두 입력하거나 모두 비우세요.',
  end_before_start: '종료는 시작보다 빠를 수 없습니다.',
  repeat_until_before_start: '반복 종료일은 시작일자보다 빠를 수 없습니다.',
  daily_too_long: '매일 반복은 24시간을 넘을 수 없습니다.',
  weekly_too_long: '매주 반복은 7일을 넘을 수 없습니다.',
  monthly_too_long: '매월 반복은 28일을 넘을 수 없습니다.',
  yearly_too_long: '매년 반복은 365일을 넘을 수 없습니다.',
  message_too_long: '메시지는 200자까지 입력할 수 있습니다.',
  period_end_before_start: '종료일은 시작일보다 빠를 수 없습니다.',
  period_too_long: '42일까지 조회할 수 있습니다.',
  invalid_credentials: '로그인 식별자 또는 비밀번호가 맞지 않습니다.',
  login_id_taken: '이미 사용 중인 로그인 식별자입니다.',
  category_name_taken: '이미 있는 카테고리입니다.',
  category_required: '카테고리를 하나 이상 선택하세요.',
  user_not_found: '해당 사용자를 찾을 수 없습니다.',
  self_request: '자신에게는 요청할 수 없습니다.',
  already_requested: '이미 요청했습니다. 응답을 기다려 주세요.',
  already_active: '이미 공유받고 있습니다.',
  canceled_before: '요청을 취소한 상대에게는 다시 요청할 수 없습니다.',
};

const INVALID_INPUT = '입력 내용을 확인하세요.';
const ALREADY_CHANGED = '이미 변경된 내용입니다. 새로 불러왔습니다.';

function describe(error) {
  if (error instanceof InputError) {
    const invalidCredentials = error.fields.password === 'invalid_credentials';
    return [400, invalidCredentials ? FIELD_MESSAGES.invalid_credentials : INVALID_INPUT];
  }
  if (error instanceof UnauthenticatedError) return [401, '다시 로그인하세요.'];
  // URIError는 /api/schedules/%zz 같은 경로
  if (error instanceof NotFoundError || error instanceof URIError) return [404, ALREADY_CHANGED];
  if (error instanceof ConflictError) {
    const [code] = Object.values(error.fields);
    return [409, code ? FIELD_MESSAGES[code] : ALREADY_CHANGED];
  }
  if (error?.status === 415) return [415, 'JSON 형식의 요청만 받습니다.'];
  if (error?.status >= 400 && error.status < 500) return [400, INVALID_INPUT];
  return [500, '서버 오류가 발생했습니다.'];
}

export function toErrorResponse(error) {
  const [status, message] = describe(error);
  const fields = Object.entries(error?.fields ?? {}).map(([name, code]) => [name, FIELD_MESSAGES[code]]);
  return {
    status,
    body: fields.length ? { message, fields: Object.fromEntries(fields) } : { message },
  };
}
