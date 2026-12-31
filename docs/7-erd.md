# MCalendar ERD

**현재 버전: 0.13** (2026-12-31)
**기준 문서:** [도메인 정의서](1-domain-definition.md) v0.9, [PRD](2-prd.md) v1.15, [프로젝트 구조 설계 원칙](5-project-principle.md) v0.19

> 테이블 구조의 기준 문서다. 이 문서로 만든 DDL은 [backend/db/schema.sql](../backend/db/schema.sql)이다. 둘이 다르면 이 문서가 우선한다. 규칙의 내용은 기준 문서의 ID로 참조하며, 다르면 기준 문서가 우선한다. 기준 문서에 없는 선택에는 `[가정]`을 붙이고, 미결 사항은 `EQ-xx`로 적는다. 2장의 표와 3장의 SQL은 2026-12-30에 PostgreSQL 17.5 엔진(PGlite)에서 오류 없이 적용되고, 제약이 의도대로 허용·거부하는 것을 확인했다. 같은 날 로컬 서버에 설치한 PostgreSQL 17.12에서도 적용하고 [제약 검증](../backend/db/schema-check.sql)을 통과했다.

## 버전 변경 이력

| 버전 | 일자 | 변경 내용 |
|---|---|---|
| 0.13 | 2026-12-31 | 기준 문서 버전 갱신. 내용 변경 없음 |
| 0.12 | 2026-12-31 | 기준 문서 버전 갱신. 내용 변경 없음 |
| 0.11 | 2026-12-31 | 기준 문서 버전 갱신. 내용 변경 없음 |
| 0.10 | 2026-12-31 | 기준 문서 버전 갱신(구조 설계 원칙 v0.16). 테이블과 제약 변경 없음 |
| 0.9 | 2026-12-31 | 기준 문서 버전 갱신(구조 설계 원칙 v0.15). 테이블과 제약 변경 없음 |
| 0.8 | 2026-12-31 | 기준 문서 버전 갱신(구조 설계 원칙 v0.14). 테이블과 제약 변경 없음 |
| 0.7 | 2026-12-30 | 기준 문서 버전 갱신(구조 설계 원칙 v0.13). 테이블과 제약 변경 없음 |
| 0.6 | 2026-12-30 | 기준 문서 버전 갱신(구조 설계 원칙 v0.12). 테이블과 제약 변경 없음 |
| 0.5 | 2026-12-30 | 승인과 공유 카테고리 변경의 잠금 순서를 카테고리 → 공유로 변경(BE-10). 공유를 먼저 잠그면 카테고리 삭제와 교착이 생기는 것을 실행해 확인함. 기준 문서 버전 갱신(구조 설계 원칙 v0.11). 테이블과 제약 변경 없음. 4장 |
| 0.4 | 2026-12-30 | `schema.sql`을 `backend/db/`로 이동(DB-02), 기준 문서 버전 갱신(구조 설계 원칙 v0.10), PostgreSQL 17 서버에서 실행한 결과 반영. 테이블과 제약 변경 없음 |
| 0.3 | 2026-12-30 | 기준 문서 버전 갱신(도메인 정의서 v0.9, PRD v1.12, 구조 설계 원칙 v0.9), `schema.sql`의 현재 위치와 요청 일시·생년월일 설명 수정. 테이블과 제약 변경 없음 |
| 0.2 | 2026-12-30 | 미결 사항(EQ-01·02) 확정. 테이블과 제약은 바뀌지 않음 |
| 0.1 | 2026-12-30 | 최초 작성 |

## 1. ERD

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "로그인"
    users ||--|{ categories : "소유"
    categories ||--o{ schedules : "분류"
    users ||--o{ shares : "구독자(A)"
    users ||--o{ shares : "소유자(B)"
    shares ||--o{ share_categories : "공유 대상"
    categories ||--o{ share_categories : "공유됨"

    users {
        integer id PK "사용자 ID"
        text login_id UK "로그인 식별자"
        text password_hash "비밀번호 해시"
        text name "이름"
        date birth_date "생년월일"
    }
    refresh_tokens {
        bytea token_hash PK "리프레시 토큰 해시"
        integer user_id FK "사용자"
        timestamptz expires_at "만료 시각"
    }
    categories {
        integer id PK "카테고리 ID"
        integer owner_id FK "소유자"
        text name "이름"
        boolean is_default "기본 카테고리 여부"
    }
    schedules {
        integer id PK "일정 ID"
        integer owner_id FK "소유자"
        integer category_id FK "카테고리"
        text title "제목"
        date start_date "시작일자"
        date end_date "종료일자"
        time start_time "시작시간"
        time end_time "종료시간"
        text repeat_type "반복 유형"
        smallint repeat_day "반복 기준일의 일"
        smallint repeat_month "반복 기준일의 월"
        date repeat_until "반복 종료일"
        boolean is_completed "완료 여부"
    }
    shares {
        integer id PK "공유 ID"
        integer subscriber_id FK "구독자(A)"
        integer owner_id FK "소유자(B)"
        text message "요청 메시지"
        timestamptz requested_at "요청 일시"
        text status "공유 상태"
    }
    share_categories {
        integer share_id PK, FK "공유"
        integer category_id PK, FK "카테고리"
        integer owner_id FK "소유자(B)"
    }
```

- 선 하나가 외래 키 하나다. `schedules`와 `share_categories`의 외래 키는 `owner_id`를 포함한 복합 키다(3.2).
- 일정의 소유자는 카테고리를 거쳐 `users`에 연결되므로 `schedules`에서 `users`로 가는 외래 키를 따로 두지 않는다 `[가정]`.
- 여러 열을 묶은 유일 제약은 그림에 표시하지 않고 3장에 적는다.

## 2. 테이블별 열

`id`는 모두 `GENERATED ALWAYS AS IDENTITY`다. `bigint`는 `pg`가 문자열로 읽으므로 NFR-05 규모에 충분한 `integer`를 쓴다 `[가정]`. 길이는 `varchar(n)` 대신 3.1의 CHECK로 제한한다 `[가정]`.

### users (사용자)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `id` | integer | 불가 | 자동 증가 | PK. 액세스 토큰의 `sub`(O-03) |
| `login_id` | text | 불가 | 없음 | UK. 1~50자, 공백 금지, 대소문자 구분. 입력한 그대로 저장하고 비교한다. A-20, N-08 |
| `password_hash` | text | 불가 | 없음 | salt와 scrypt 해시를 한 문자열로 저장 `[가정]`. NFR-04, O-02 |
| `name` | text | 불가 | 없음 | 1~50자. A-20 |
| `birth_date` | date | 불가 | 없음 | 나이 계산용. A-15 |

### refresh_tokens (리프레시 토큰)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `token_hash` | bytea | 불가 | 없음 | PK. SHA-256 결과 32바이트. 원문은 저장하지 않음. O-11 |
| `user_id` | integer | 불가 | 없음 | FK → `users`. 갱신할 때 `sub`를 정하는 데 필요 |
| `expires_at` | timestamptz | 불가 | 없음 | 로그인 시각 + 유효 기간. 갱신해도 바꾸지 않음. A-21, O-11 |

### categories (카테고리)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `id` | integer | 불가 | 자동 증가 | PK |
| `owner_id` | integer | 불가 | 없음 | FK → `users` |
| `name` | text | 불가 | 없음 | 1~20자, 소유자 안에서 유일. A-07, A-20 |
| `is_default` | boolean | 불가 | `false` | '기본' 카테고리 여부. A-06, N-05 |

### schedules (일정)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `id` | integer | 불가 | 자동 증가 | PK |
| `owner_id` | integer | 불가 | 없음 | 복합 FK의 일부. 권한 조건에 씀. BR-02, L-06 |
| `category_id` | integer | 불가 | 없음 | 복합 FK의 일부. 고르지 않으면 서버가 '기본'의 ID를 넣음. BR-03 |
| `title` | text | 불가 | 없음 | 1~100자. A-01, A-20 |
| `start_date` | date | 불가 | 없음 | 반복이면 첫 회차의 시작일자. BR-05, P-04 |
| `end_date` | date | 불가 | 없음 | 반복이면 첫 회차의 종료일자. BR-05, P-04 |
| `start_time` | time | 가능 | 없음 | 종일이면 NULL. A-01, N-04 |
| `end_time` | time | 가능 | 없음 | 종일이면 NULL. A-01, N-04 |
| `repeat_type` | text | 불가 | `'none'` | `none`, `daily`, `weekly`, `monthly`, `yearly`. BR-06 |
| `repeat_day` | smallint | 가능 | 없음 | 1~31. 매월·매년에만 값이 있음. A-04, A-05, A-19 |
| `repeat_month` | smallint | 가능 | 없음 | 1~12. 매년에만 값이 있음. A-04, A-05, A-19 |
| `repeat_until` | date | 가능 | 없음 | 없으면 계속 반복. 반복이 없으면 항상 NULL. A-03 |
| `is_completed` | boolean | 불가 | `false` | BR-17 |

### shares (공유)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `id` | integer | 불가 | 자동 증가 | PK |
| `subscriber_id` | integer | 불가 | 없음 | FK → `users`. 요청한 A |
| `owner_id` | integer | 불가 | 없음 | FK → `users`. 요청받은 B |
| `message` | text | 불가 | 없음 | 1~200자. BR-09, A-11 |
| `requested_at` | timestamptz | 불가 | `now()` | 받은 요청과 보낸 요청의 정렬 기준. FR-18, N-03 |
| `status` | text | 불가 | `'requested'` | `requested`, `active`, `rejected`, `canceled`, `stopped`, `unsubscribed`. 5.2 |

### share_categories (공유 카테고리)

| 열 | 타입 | NULL | 기본값 | 설명, 관련 규칙 |
|---|---|---|---|---|
| `share_id` | integer | 불가 | 없음 | PK의 일부, 복합 FK의 일부 |
| `category_id` | integer | 불가 | 없음 | PK의 일부, 복합 FK의 일부 |
| `owner_id` | integer | 불가 | 없음 | 두 복합 FK가 함께 쓰는 B의 ID. 공유와 카테고리의 소유자가 같게 함 `[가정]`. L-07 |

## 3. 제약과 인덱스

2장의 열, NULL 여부, 기본값, 기본 키로 테이블을 만든 뒤 아래를 순서대로 적용한다. `schema.sql`에서는 `CREATE TABLE` 안에 넣어도 된다. 제약 이름은 저장소가 위반 오류를 구분할 때 쓴다(N-08).

### 3.1 CHECK

```sql
ALTER TABLE users
  ADD CONSTRAINT users_login_id_check
    CHECK (char_length(login_id) BETWEEN 1 AND 50 AND login_id !~ '\s'),
  ADD CONSTRAINT users_name_check
    CHECK (char_length(name) BETWEEN 1 AND 50);

ALTER TABLE categories
  ADD CONSTRAINT categories_name_check
    CHECK (char_length(name) BETWEEN 1 AND 20);

ALTER TABLE schedules
  ADD CONSTRAINT schedules_title_check
    CHECK (char_length(title) BETWEEN 1 AND 100),
  ADD CONSTRAINT schedules_time_pair_check
    CHECK ((start_time IS NULL) = (end_time IS NULL)),
  ADD CONSTRAINT schedules_period_check
    CHECK (end_date > start_date
           OR (end_date = start_date AND (start_time IS NULL OR end_time >= start_time))),
  ADD CONSTRAINT schedules_repeat_type_check
    CHECK (repeat_type IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  ADD CONSTRAINT schedules_repeat_basis_check
    CHECK ((repeat_day IS NOT NULL) = (repeat_type IN ('monthly', 'yearly'))
           AND (repeat_month IS NOT NULL) = (repeat_type = 'yearly')),
  ADD CONSTRAINT schedules_repeat_day_check
    CHECK (repeat_day BETWEEN 1 AND 31
           AND (repeat_day = extract(day FROM start_date)
                OR (repeat_day > extract(day FROM start_date)
                    AND extract(day FROM start_date + 1) = 1))),
  ADD CONSTRAINT schedules_repeat_month_check
    CHECK (repeat_month = extract(month FROM start_date)),
  ADD CONSTRAINT schedules_repeat_until_check
    CHECK (repeat_until IS NULL
           OR (repeat_type <> 'none' AND repeat_until >= start_date));

ALTER TABLE shares
  ADD CONSTRAINT shares_not_self_check
    CHECK (subscriber_id <> owner_id),
  ADD CONSTRAINT shares_message_check
    CHECK (char_length(message) BETWEEN 1 AND 200),
  ADD CONSTRAINT shares_status_check
    CHECK (status IN ('requested', 'active', 'rejected', 'canceled', 'stopped', 'unsubscribed'));
```

| 제약 | 막는 것 | 규칙 |
|---|---|---|
| `users_login_id_check`, `users_name_check`, `categories_name_check`, `schedules_title_check` | 빈 값, 길이 초과, 식별자의 공백 | A-01, 07, 20 |
| `schedules_time_pair_check` | 시간을 하나만 입력 | A-01, N-04 |
| `schedules_period_check` | 종료가 시작보다 빠름. 같은 시각은 허용 | A-01 |
| `schedules_repeat_type_check`, `schedules_repeat_basis_check` | 없는 반복 유형, 반복 유형과 맞지 않는 기준일 | BR-06, A-04 |
| `schedules_repeat_day_check` | 1~31 밖의 값, 시작일자와 어긋난 기준일. 기준일은 시작일자의 일과 같거나, 시작일자가 말일일 때만 더 크다 `[가정]` | A-04, 05, 19 |
| `schedules_repeat_month_check` | 시작일자의 월과 다른 기준월. 따라서 범위는 1~12다 `[가정]` | A-04, 05, 19 |
| `schedules_repeat_until_check` | 시작일자보다 빠른 반복 종료일, 반복 없는 일정의 반복 종료일 | A-03 |
| `shares_not_self_check`, `shares_message_check`, `shares_status_check` | 자신에게 요청, 0자나 201자 메시지, 없는 상태 | A-11, BR-09, 5.2 |

기준일이 NULL이면 `schedules_repeat_day_check`와 `schedules_repeat_month_check`는 통과하고, NULL 여부는 `schedules_repeat_basis_check`가 검사한다.

### 3.2 유일 제약과 외래 키

```sql
ALTER TABLE users
  ADD CONSTRAINT users_login_id_key UNIQUE (login_id);

ALTER TABLE categories
  ADD CONSTRAINT categories_owner_id_name_key UNIQUE (owner_id, name),
  ADD CONSTRAINT categories_id_owner_id_key UNIQUE (id, owner_id),
  ADD CONSTRAINT categories_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES users (id);

CREATE UNIQUE INDEX categories_one_default_idx
  ON categories (owner_id) WHERE is_default;

ALTER TABLE shares
  ADD CONSTRAINT shares_id_owner_id_key UNIQUE (id, owner_id),
  ADD CONSTRAINT shares_subscriber_id_fkey
    FOREIGN KEY (subscriber_id) REFERENCES users (id),
  ADD CONSTRAINT shares_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES users (id);

CREATE UNIQUE INDEX shares_one_open_idx
  ON shares (subscriber_id, owner_id)
  WHERE status IN ('requested', 'active', 'canceled');

ALTER TABLE refresh_tokens
  ADD CONSTRAINT refresh_tokens_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users (id);

ALTER TABLE schedules
  ADD CONSTRAINT schedules_category_owner_fkey
    FOREIGN KEY (category_id, owner_id) REFERENCES categories (id, owner_id);

ALTER TABLE share_categories
  ADD CONSTRAINT share_categories_share_owner_fkey
    FOREIGN KEY (share_id, owner_id) REFERENCES shares (id, owner_id),
  ADD CONSTRAINT share_categories_category_owner_fkey
    FOREIGN KEY (category_id, owner_id) REFERENCES categories (id, owner_id)
    ON DELETE CASCADE;
```

| 제약 | 막는 것 | 규칙 |
|---|---|---|
| `users_login_id_key` | 로그인 식별자 중복 | FR-01, N-08 |
| `categories_owner_id_name_key` | 한 사용자 안의 카테고리 이름 중복 | A-07, N-08 |
| `categories_one_default_idx` | 사용자별 '기본'이 둘 이상 | A-06, N-08 |
| `shares_one_open_idx` | 응답 전이나 공유 중의 중복 요청, 취소한 뒤의 재요청 | A-11, BR-18, N-08 |
| `schedules_category_owner_fkey` | 다른 사용자의 카테고리에 넣은 일정, 일정이 남아 있는 카테고리의 삭제 | L-07, BR-20 |
| `share_categories_share_owner_fkey`, `share_categories_category_owner_fkey` | 승인자 B의 것이 아닌 카테고리의 공유 | L-07, BR-10 |

`categories_id_owner_id_key`와 `shares_id_owner_id_key`는 복합 외래 키가 참조하려면 필요하다.

**삭제할 때의 동작**

- **카테고리:** 한 트랜잭션에서 아래 순서로 처리한다(BR-20, N-09). `share_categories`의 행은 `ON DELETE CASCADE`로 함께 지워지고 `shares`의 행은 남는다(A-12).
  1. `is_default = false`이고 소유자가 맞는 행을 `SELECT ... FOR UPDATE`로 잠근다. 없으면 404다. 잠그지 않으면 그 사이에 등록된 일정 때문에 삭제가 외래 키 오류로 실패할 수 있다.
  2. 일정의 `category_id`를 '기본'의 ID로 바꾼다.
  3. 카테고리를 지운다.
- **사용자, 공유:** 지우는 기능이 없으므로 기본 동작(`NO ACTION`)을 둔다. 끝난 공유도 남긴다(FR-18).

### 3.3 인덱스

기본 키, 유일 제약, 위의 부분 유일 인덱스가 만드는 것만 쓴다. NFR-05 규모에서 `schedules`는 약 10,000행이라 전체를 읽어도 부담이 작다고 보고 조회용 인덱스를 두지 않는다 `[가정]`. 목록이 느려지면 실행 계획을 확인하고 `schedules (owner_id)`와 `schedules (category_id)`부터 추가한다.

## 4. DB 밖에서 정하는 것

**저장하지 않는 값:** 회차(L-08), 진행 상태와 나이(L-10), 종일 여부(N-04), 마지막 회차의 종료일자(`lastEndDate`), 표시 이름(N-12), 액세스 토큰과 리프레시 토큰의 원문(O-03, O-11).

**애플리케이션에서 지키는 규칙**

| 규칙 | 지키는 방법 |
|---|---|
| 모든 사용자에게 '기본'이 있음 (A-06) | 가입과 같은 트랜잭션에서 이름이 `기본`인 카테고리를 만든다(N-09). DB는 둘 이상만 막는다 |
| '기본'의 이름 변경·삭제 금지 (BR-20) | `UPDATE`와 삭제의 조건에 `is_default = false`를 넣는다 |
| '기본'은 공유 불가 (BR-19, A-06) | 승인·변경 트랜잭션의 처음에 고른 카테고리 중 B의 `is_default = false`인 행을 `SELECT ... FOR KEY SHARE`로 잠그고, 행 수가 고른 수와 다르면 404로 끝낸다. 조회 조건에서도 '기본'을 뺀다(L-05). DB 제약으로도 막으려면 `is_default`를 `share_categories`에 복사해야 하는데, 이 값은 바뀌지 않고 두 곳에서 이미 거르므로 두지 않는다 |
| 승인·변경 때 카테고리 하나 이상 (A-12) | 입력에서 검사한다. 카테고리를 삭제해 0개가 되는 것은 허용되므로 DB 제약으로 막지 않는다 |
| 공유 상태의 전이와 당사자 (5.2) | 현재 상태와 당사자를 조건에 넣은 `UPDATE` 한 문장으로 바꾼다(N-07) |
| 공유 카테고리는 '공유중'일 때만 변경 (BR-21) | 위와 같이 카테고리를 먼저 잠근 뒤, 소유자와 `status = 'active'` 조건으로 `shares` 행을 `UPDATE`(값은 그대로)해 잠그고 교체한다. 바뀐 행이 없으면 진행하지 않는다. `shares`를 먼저 잠그면 같은 카테고리의 삭제와 교착이 생긴다 |
| 끝난 공유의 일정은 보이지 않음 (5.2) | `share_categories`의 행을 지우지 않고, 조회 조건에서 `status = 'active'`를 확인한다(L-05) |
| 반복 한 회차의 길이 (A-16) | `domain/validation.js` |
| 앞뒤 공백 제거 (N-11), 시각 00:00~23:59, 생년월일은 어제까지, 비밀번호 8자 이상 | `domain/validation.js`. PostgreSQL의 `time`은 `24:00`도 받으므로 입력에서 막는다 |
| 만료된 리프레시 토큰 정리 (O-11) | 로그인할 때 그 사용자의 만료된 행을 지운다 |

## 5. 미결 사항

현재 없음. EQ-01~02는 2026-12-30에 권장안으로 확정해 PRD 8.1에 기록했다. 다음 미결 사항은 EQ-03부터 번호를 붙인다.
