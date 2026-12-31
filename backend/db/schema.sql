SET client_encoding = 'UTF8';

-- MCalendar 데이터베이스 스키마 (PostgreSQL 17)
-- 기준 문서: docs/7-erd.md v0.10. 괄호 안의 ID는 docs 문서의 규칙 번호다.
--
-- 빈 데이터베이스에 한 번만 실행한다. 이미 테이블이 있으면 오류로 멈추고 아무것도 바꾸지 않는다.
--   createdb -E UTF8 -T template0 mcalendar
--   psql -v ON_ERROR_STOP=1 -d mcalendar -f backend/db/schema.sql

BEGIN;

-- 사용자
CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  login_id      text    NOT NULL,  -- 로그인 식별자. 대소문자 구분 (A-20)
  password_hash text    NOT NULL,  -- salt와 scrypt 해시 (NFR-04, O-02)
  name          text    NOT NULL,
  birth_date    date    NOT NULL,  -- 나이 계산용 (A-15)

  CONSTRAINT users_login_id_key UNIQUE (login_id),
  CONSTRAINT users_login_id_check
    CHECK (char_length(login_id) BETWEEN 1 AND 50 AND login_id !~ '\s'),
  CONSTRAINT users_name_check
    CHECK (char_length(name) BETWEEN 1 AND 50)
);

-- 리프레시 토큰 (O-11)
CREATE TABLE refresh_tokens (
  token_hash bytea       PRIMARY KEY,  -- SHA-256 해시. 원문은 저장하지 않는다
  user_id    integer     NOT NULL,
  expires_at timestamptz NOT NULL,     -- 갱신해도 바꾸지 않는다 (A-21)

  CONSTRAINT refresh_tokens_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users (id)
);

-- 카테고리
CREATE TABLE categories (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id   integer NOT NULL,
  name       text    NOT NULL,
  is_default boolean NOT NULL DEFAULT false,  -- '기본' 카테고리 (A-06, N-05)

  CONSTRAINT categories_owner_id_name_key UNIQUE (owner_id, name),  -- A-07
  CONSTRAINT categories_id_owner_id_key UNIQUE (id, owner_id),      -- 복합 외래 키가 참조
  CONSTRAINT categories_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES users (id),
  CONSTRAINT categories_name_check
    CHECK (char_length(name) BETWEEN 1 AND 20)
);

-- 사용자마다 '기본'은 하나 (A-06)
CREATE UNIQUE INDEX categories_one_default_idx
  ON categories (owner_id) WHERE is_default;

-- 일정. 반복 일정도 한 행이며 회차는 저장하지 않는다 (BR-07, L-08)
CREATE TABLE schedules (
  id           integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id     integer  NOT NULL,
  category_id  integer  NOT NULL,
  title        text     NOT NULL,
  start_date   date     NOT NULL,  -- 반복이면 첫 회차의 날짜
  end_date     date     NOT NULL,
  start_time   time,               -- 시작·종료시간이 모두 NULL이면 종일 (N-04)
  end_time     time,
  repeat_type  text     NOT NULL DEFAULT 'none',
  repeat_day   smallint,           -- 반복 기준일의 일. 매월·매년만
  repeat_month smallint,           -- 반복 기준일의 월. 매년만
  repeat_until date,               -- 반복 종료일. NULL이면 계속 반복 (A-03)
  is_completed boolean  NOT NULL DEFAULT false,

  -- 일정과 카테고리의 소유자가 같아야 한다 (L-07)
  CONSTRAINT schedules_category_owner_fkey
    FOREIGN KEY (category_id, owner_id) REFERENCES categories (id, owner_id),
  CONSTRAINT schedules_title_check
    CHECK (char_length(title) BETWEEN 1 AND 100),
  CONSTRAINT schedules_time_pair_check
    CHECK ((start_time IS NULL) = (end_time IS NULL)),
  CONSTRAINT schedules_period_check
    CHECK (end_date > start_date
           OR (end_date = start_date AND (start_time IS NULL OR end_time >= start_time))),
  CONSTRAINT schedules_repeat_type_check
    CHECK (repeat_type IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  CONSTRAINT schedules_repeat_basis_check
    CHECK ((repeat_day IS NOT NULL) = (repeat_type IN ('monthly', 'yearly'))
           AND (repeat_month IS NOT NULL) = (repeat_type = 'yearly')),
  -- 기준일은 시작일자의 일과 같거나, 시작일자가 말일일 때만 더 크다 (A-04, 05, 19)
  CONSTRAINT schedules_repeat_day_check
    CHECK (repeat_day BETWEEN 1 AND 31
           AND (repeat_day = extract(day FROM start_date)
                OR (repeat_day > extract(day FROM start_date)
                    AND extract(day FROM start_date + 1) = 1))),
  CONSTRAINT schedules_repeat_month_check
    CHECK (repeat_month = extract(month FROM start_date)),
  CONSTRAINT schedules_repeat_until_check
    CHECK (repeat_until IS NULL
           OR (repeat_type <> 'none' AND repeat_until >= start_date))
);

-- 공유. 요청부터 종료까지 한 행으로 관리한다 (5.2)
CREATE TABLE shares (
  id            integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subscriber_id integer     NOT NULL,  -- 요청한 사용자 A
  owner_id      integer     NOT NULL,  -- 요청받은 사용자 B
  message       text        NOT NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  status        text        NOT NULL DEFAULT 'requested',

  CONSTRAINT shares_id_owner_id_key UNIQUE (id, owner_id),  -- 복합 외래 키가 참조
  CONSTRAINT shares_subscriber_id_fkey
    FOREIGN KEY (subscriber_id) REFERENCES users (id),
  CONSTRAINT shares_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES users (id),
  CONSTRAINT shares_not_self_check
    CHECK (subscriber_id <> owner_id),
  CONSTRAINT shares_message_check
    CHECK (char_length(message) BETWEEN 1 AND 200),
  CONSTRAINT shares_status_check
    CHECK (status IN ('requested', 'active', 'rejected', 'canceled', 'stopped', 'unsubscribed'))
);

-- 응답 전이나 공유 중의 중복 요청과, 취소한 뒤의 재요청을 막는다 (A-11, BR-18)
CREATE UNIQUE INDEX shares_one_open_idx
  ON shares (subscriber_id, owner_id)
  WHERE status IN ('requested', 'active', 'canceled');

-- 공유 카테고리. '기본'의 공유 금지는 DB가 아니라 백엔드가 지킨다 (BR-19, 7-erd.md 4장)
CREATE TABLE share_categories (
  share_id    integer NOT NULL,
  category_id integer NOT NULL,
  owner_id    integer NOT NULL,  -- 공유와 카테고리의 소유자가 같게 한다 (L-07)

  PRIMARY KEY (share_id, category_id),
  CONSTRAINT share_categories_share_owner_fkey
    FOREIGN KEY (share_id, owner_id) REFERENCES shares (id, owner_id),
  -- 카테고리를 삭제하면 공유에서 빠지고 공유 자체는 남는다 (BR-20, A-12)
  CONSTRAINT share_categories_category_owner_fkey
    FOREIGN KEY (category_id, owner_id) REFERENCES categories (id, owner_id)
    ON DELETE CASCADE
);

COMMIT;
