SET client_encoding = 'UTF8';

-- schema.sql의 제약 검증. 기대와 다르면 오류로 멈추고, 끝나면 ROLLBACK해 데이터를 남기지 않는다.
-- 스키마를 적용한 테스트 데이터베이스에서 실행한다.
--   psql -v ON_ERROR_STOP=1 -d mcalendar_test -f backend/db/schema-check.sql

BEGIN;

-- 지정한 제약으로 거부되어야 통과한다
CREATE FUNCTION pg_temp.expect_reject(label text, expected text, statement text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  actual text;
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN integrity_constraint_violation THEN
    GET STACKED DIAGNOSTICS actual = CONSTRAINT_NAME;
    IF actual = expected THEN
      RETURN;
    END IF;
    RAISE EXCEPTION '%: % 대신 %이(가) 거부함', label, expected, actual;
  END;
  RAISE EXCEPTION '%: 거부되어야 하는데 저장됨', label;
END $$;

CREATE FUNCTION pg_temp.add_user(new_login_id text)
RETURNS integer LANGUAGE sql AS $$
  INSERT INTO users (login_id, password_hash, name, birth_date)
  VALUES (new_login_id, 'hash', '이름', '1994-05-10') RETURNING id
$$;

CREATE FUNCTION pg_temp.add_category(new_owner integer, new_name text, new_default boolean DEFAULT false)
RETURNS integer LANGUAGE sql AS $$
  INSERT INTO categories (owner_id, name, is_default)
  VALUES (new_owner, new_name, new_default) RETURNING id
$$;

CREATE FUNCTION pg_temp.add_share(new_subscriber integer, new_owner integer, new_message text DEFAULT '메시지')
RETURNS integer LANGUAGE sql AS $$
  INSERT INTO shares (subscriber_id, owner_id, message)
  VALUES (new_subscriber, new_owner, new_message) RETURNING id
$$;

DO $$
DECLARE
  a integer;
  b integer;
  a_default integer;
  a_work integer;
  b_default integer;
  b_work integer;
  share integer;
  ended text;
  schedule text;
  moved integer;
BEGIN
  -- 사용자 (A-20)
  a := pg_temp.add_user('Kim');
  b := pg_temp.add_user('kim');
  PERFORM pg_temp.add_user(repeat('x', 50));
  PERFORM pg_temp.expect_reject('식별자 중복', 'users_login_id_key', $q$SELECT pg_temp.add_user('Kim')$q$);
  PERFORM pg_temp.expect_reject('식별자 51자', 'users_login_id_check', $q$SELECT pg_temp.add_user(repeat('x', 51))$q$);
  PERFORM pg_temp.expect_reject('식별자 공백', 'users_login_id_check', $q$SELECT pg_temp.add_user('a b')$q$);
  PERFORM pg_temp.expect_reject('이름 51자', 'users_name_check', $q$INSERT INTO users (login_id, password_hash, name, birth_date) VALUES ('n', 'hash', repeat('가', 51), '1994-05-10')$q$);
  PERFORM pg_temp.expect_reject('없는 사용자의 토큰', 'refresh_tokens_user_id_fkey', $q$INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES ('\x00', -1, now())$q$);

  -- 카테고리 (A-06, 07, 20)
  a_default := pg_temp.add_category(a, '기본', true);
  a_work := pg_temp.add_category(a, '업무');
  b_default := pg_temp.add_category(b, '기본', true);
  b_work := pg_temp.add_category(b, '업무');
  PERFORM pg_temp.add_category(a, repeat('가', 20));
  PERFORM pg_temp.expect_reject('두 번째 기본', 'categories_one_default_idx', format('SELECT pg_temp.add_category(%s, %L, true)', a, '기본2'));
  PERFORM pg_temp.expect_reject('카테고리 이름 중복', 'categories_owner_id_name_key', format('SELECT pg_temp.add_category(%s, %L)', a, '업무'));
  PERFORM pg_temp.expect_reject('카테고리 이름 21자', 'categories_name_check', format('SELECT pg_temp.add_category(%s, %L)', a, repeat('가', 21)));
  PERFORM pg_temp.expect_reject('없는 사용자의 카테고리', 'categories_owner_id_fkey', $q$SELECT pg_temp.add_category(-1, '업무')$q$);

  -- 일정 (A-01, A-20, L-07)
  schedule := format('INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, start_time, end_time) VALUES (%s, ', a);
  EXECUTE schedule || format('%s, %L, %L, %L, NULL, NULL)', a_work, repeat('가', 100), '2027-01-10', '2027-01-12');
  EXECUTE schedule || format('%s, %L, %L, %L, %L, %L)', a_work, '자정 넘김', '2027-01-10', '2027-01-11', '22:00', '02:00');
  PERFORM pg_temp.expect_reject('시간 하나만', 'schedules_time_pair_check', schedule || format('%s, %L, %L, %L, %L, NULL)', a_work, '제목', '2027-01-10', '2027-01-10', '10:00'));
  PERFORM pg_temp.expect_reject('종료일자가 빠름', 'schedules_period_check', schedule || format('%s, %L, %L, %L, NULL, NULL)', a_work, '제목', '2027-01-10', '2027-01-09'));
  PERFORM pg_temp.expect_reject('종료시간이 빠름', 'schedules_period_check', schedule || format('%s, %L, %L, %L, %L, %L)', a_work, '제목', '2027-01-10', '2027-01-10', '11:00', '10:00'));
  PERFORM pg_temp.expect_reject('제목 101자', 'schedules_title_check', schedule || format('%s, %L, %L, %L, NULL, NULL)', a_work, repeat('가', 101), '2027-01-10', '2027-01-10'));
  PERFORM pg_temp.expect_reject('다른 사용자의 카테고리', 'schedules_category_owner_fkey', schedule || format('%s, %L, %L, %L, NULL, NULL)', b_work, '제목', '2027-01-10', '2027-01-10'));

  -- 반복: 시작일자, 유형, 기준일(일, 월), 반복 종료일 (A-03, 04, 05, 19)
  schedule := format('INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, repeat_type, repeat_day, repeat_month, repeat_until) VALUES (%s, %s, %L, ', a, a_work, '반복');
  EXECUTE schedule || $q$'2027-01-04', '2027-01-04', 'weekly', NULL, NULL, '2027-01-25')$q$;
  EXECUTE schedule || $q$'2027-02-28', '2027-02-28', 'monthly', 31, NULL, NULL)$q$;
  EXECUTE schedule || $q$'2028-02-29', '2028-02-29', 'yearly', 29, 2, NULL)$q$;
  PERFORM pg_temp.expect_reject('매월인데 기준일 없음', 'schedules_repeat_basis_check', schedule || $q$'2027-01-31', '2027-01-31', 'monthly', NULL, NULL, NULL)$q$);
  PERFORM pg_temp.expect_reject('매주인데 기준일 있음', 'schedules_repeat_basis_check', schedule || $q$'2027-01-04', '2027-01-04', 'weekly', 4, NULL, NULL)$q$);
  PERFORM pg_temp.expect_reject('기준일이 시작일자와 다름', 'schedules_repeat_day_check', schedule || $q$'2027-01-20', '2027-01-20', 'monthly', 25, NULL, NULL)$q$);
  PERFORM pg_temp.expect_reject('기준월이 시작일자와 다름', 'schedules_repeat_month_check', schedule || $q$'2027-01-20', '2027-01-20', 'yearly', 20, 2, NULL)$q$);
  PERFORM pg_temp.expect_reject('반복 종료일이 빠름', 'schedules_repeat_until_check', schedule || $q$'2027-01-04', '2027-01-04', 'weekly', NULL, NULL, '2027-01-03')$q$);
  PERFORM pg_temp.expect_reject('없는 반복 유형', 'schedules_repeat_type_check', schedule || $q$'2027-01-04', '2027-01-04', 'hourly', NULL, NULL, NULL)$q$);

  -- 공유 (A-11, BR-09, BR-18)
  PERFORM pg_temp.expect_reject('자신에게 요청', 'shares_not_self_check', format('SELECT pg_temp.add_share(%s, %s)', a, a));
  PERFORM pg_temp.expect_reject('메시지 0자', 'shares_message_check', format('SELECT pg_temp.add_share(%s, %s, %L)', a, b, ''));
  PERFORM pg_temp.expect_reject('메시지 201자', 'shares_message_check', format('SELECT pg_temp.add_share(%s, %s, %L)', a, b, repeat('가', 201)));
  PERFORM pg_temp.expect_reject('없는 구독자', 'shares_subscriber_id_fkey', format('SELECT pg_temp.add_share(-1, %s)', b));
  PERFORM pg_temp.expect_reject('없는 소유자', 'shares_owner_id_fkey', format('SELECT pg_temp.add_share(%s, -1)', a));
  share := pg_temp.add_share(a, b, repeat('가', 200));
  PERFORM pg_temp.expect_reject('없는 상태', 'shares_status_check', format('UPDATE shares SET status = %L WHERE id = %s', 'accepted', share));
  PERFORM pg_temp.expect_reject('요청됨에서 재요청', 'shares_one_open_idx', format('SELECT pg_temp.add_share(%s, %s)', a, b));
  FOREACH ended IN ARRAY ARRAY['rejected', 'stopped', 'unsubscribed'] LOOP
    UPDATE shares SET status = ended WHERE id = share;
    share := pg_temp.add_share(a, b);
  END LOOP;
  UPDATE shares SET status = 'active' WHERE id = share;
  PERFORM pg_temp.expect_reject('공유중에서 재요청', 'shares_one_open_idx', format('SELECT pg_temp.add_share(%s, %s)', a, b));

  -- 공유 카테고리: 소유자 B의 것만 (BR-10, L-07)
  INSERT INTO share_categories (share_id, category_id, owner_id) VALUES (share, b_work, b);
  PERFORM pg_temp.expect_reject('A의 카테고리를 공유', 'share_categories_category_owner_fkey', format('INSERT INTO share_categories (share_id, category_id, owner_id) VALUES (%s, %s, %s)', share, a_work, b));
  PERFORM pg_temp.expect_reject('공유의 소유자를 속임', 'share_categories_share_owner_fkey', format('INSERT INTO share_categories (share_id, category_id, owner_id) VALUES (%s, %s, %s)', share, a_work, a));

  -- 카테고리 삭제 (BR-20, A-12)
  INSERT INTO schedules (owner_id, category_id, title, start_date, end_date) VALUES (b, b_work, '고객 미팅', '2027-01-14', '2027-01-14');
  PERFORM pg_temp.expect_reject('일정이 남은 카테고리 삭제', 'schedules_category_owner_fkey', format('DELETE FROM categories WHERE id = %s', b_work));
  UPDATE schedules SET category_id = b_default WHERE category_id = b_work AND owner_id = b;
  GET DIAGNOSTICS moved = ROW_COUNT;
  DELETE FROM categories WHERE id = b_work;
  ASSERT moved = 1, '일정이 기본으로 옮겨지지 않음';
  ASSERT NOT EXISTS (SELECT FROM share_categories WHERE share_id = share), '공유 카테고리가 남아 있음';
  ASSERT EXISTS (SELECT FROM shares WHERE id = share AND status = 'active'), '공유가 사라지거나 상태가 바뀜';

  UPDATE shares SET status = 'canceled' WHERE id = share;
  PERFORM pg_temp.expect_reject('취소됨에서 재요청', 'shares_one_open_idx', format('SELECT pg_temp.add_share(%s, %s)', a, b));

  RAISE NOTICE '제약 검증 통과';
END $$;

ROLLBACK;
