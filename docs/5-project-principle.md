# MCalendar 프로젝트 구조 설계 원칙

**현재 버전: 0.4** (2026-12-30)
**기준 문서:** [도메인 정의서](1-domain-definition.md) v0.6, [PRD](2-prd.md) v1.7, [사용자 시나리오](3-user-scenario.md) v0.5, [와이어프레임](4-wireframe.md) v0.4

> 코드를 어디에 두고 무엇을 지켜야 하는지 정한다. 규칙의 내용은 기준 문서의 ID로 참조하며, 다르면 기준 문서가 우선한다. DB 스키마 상세, API 목록, 배포 절차는 별도 아키텍처 문서에서 다룬다. 이 문서에서 임의로 정한 내용은 `[가정]` 또는 `RA-xx`, 실행해 확인하지 못한 내용은 `[확인 필요]`, 미결 사항은 `RQ-xx`로 적는다.
>
> 각 원칙은 코드 리뷰에서 "지켰는가"를 예/아니오로 답한다. 어겨야 할 이유가 생기면 코드보다 이 문서를 먼저 고친다.

## 버전 변경 이력

| 버전 | 일자 | 변경 내용 |
|---|---|---|
| 0.4 | 2026-12-30 | 백엔드에 Clean Architecture 적용. P-01, L-01·02·04~06·08·09·13·14, N-02·07~10·12·14, T-01·02, O-01·03, 6.2, 6.3, RA-02·11 |
| 0.3 | 2026-12-30 | 미결 사항(RQ-01~07) 확정. N-06, O-03·07, 오류 응답 표, RA-01 수정, RA-10 추가 |
| 0.2 | 2026-12-30 | `client`, `server`를 `frontend`, `backend`로 바꾸고 각각 독립 프로젝트로 분리. L-03, T-07, O-01·07·10, 6장, RA-06·09 |
| 0.1 | 2026-12-30 | 최초 작성 |

## 1. 공통 최상위 원칙

프론트엔드, 백엔드, DB에 모두 적용한다. 2~5장의 원칙은 여기서 나오며 `근거` 열에 연결을 적는다. 원칙끼리 부딪치면 P-02~05가 P-01보다 우선한다.

| ID | 원칙 | 관련 항목 |
|---|---|---|
| P-01 | **필요한 것만 만든다.** 새 의존성, 폴더, 테이블, 설정값마다 필요한 이유를 FR·NFR·규칙 ID로 댈 수 있다. "나중을 위한" 코드가 없다. 백엔드 계층은 L-01의 네 개로 고정하고 더 늘리지 않는다 | PRD 3, 7장 |
| P-02 | **업무 규칙은 서버 한 곳에만 있다.** 회차, 진행 상태, 나이, 필터·정렬, 드래그 결과는 서버가 계산하고, 화면은 받은 결과를 그린다 | BR-07, 13, 5.1, A-04, 05, 08~10, 15 |
| P-03 | **서버는 기본으로 거부한다.** 화면을 거치지 않은 요청도 로그인, 소유자, 공유 범위를 검사하며, 허용한 데이터만 응답에 넣는다 | NFR-03, BR-01, 02, 10, 19 |
| P-04 | **날짜는 시점이 아니라 글자다.** 일정의 날짜와 시간은 한국 표준시의 `YYYY-MM-DD`, `HH:MM` 문자열로 DB에서 화면까지 그대로 전달하고, 시간대를 변환하지 않는다 | A-01, 02 |
| P-05 | **무결성은 DB가 마지막으로 지킨다.** 중복, 소유 관계, 상태 전이는 조회 후 판단에 맡기지 않고 제약과 조건부 변경으로 막는다 | A-06, 07, 11, BR-18, 5.2 |
| P-06 | **환경과 데이터를 코드에서 분리한다.** 환경마다 다른 값은 환경 변수에만, 사용자 데이터는 PostgreSQL에만 있다 | NFR-04, 06, 08 |

## 2. 의존성·레이어 원칙

```mermaid
flowchart LR
    subgraph frontend[frontend: React]
        P[pages, dialogs, calendar] --> A[api.js]
    end
    subgraph backend[backend: Express]
        H[http] --> U[application]
        U --> D[domain]
        I[infrastructure] --> D
        I -.->|ports.js 구현| U
    end
    A -->|/api, JSON| H
    I --> DB[(PostgreSQL)]
```

백엔드의 화살표는 import 방향이며 항상 안쪽(`domain`)을 향한다. 점선은 import가 아니라, `application`이 정한 저장소 함수를 `infrastructure`가 구현한다는 뜻이다. 실행할 때의 연결은 `main.js`가 맡는다.

| 계층 | 맡는 일 | import할 수 있는 것 |
|---|---|---|
| `domain` | 업무 규칙. 순수 함수와 오류 종류 | `domain` |
| `application` | 유스케이스. 저장소에서 읽고, `domain`으로 판단하고, 저장한다 | `application`, `domain` |
| `infrastructure` | PostgreSQL, 비밀번호 해시, 환경 변수 | `infrastructure`, `domain`, 외부 패키지 |
| `http` | Express 라우트, 쿠키, 상태 코드, 문구 | `http`, `application`, `domain/errors.js`, `express` |
| `main.js` | 위 계층을 조립하고 서버를 시작한다 | 모두 |

| ID | 원칙 | 근거 |
|---|---|---|
| L-01 | 백엔드는 Clean Architecture의 네 계층(`domain`, `application`, `infrastructure`, `http`)으로 나눈다. import는 위 표에 있는 방향으로만 한다. ESLint `no-restricted-imports`로 검사해 어기면 `npm run lint`가 실패한다 | P-01, P-02 |
| L-02 | `domain`과 `application`은 Express, `pg`, 환경 변수, 현재 시각을 직접 쓰지 않는다. 저장소, 비밀번호 해시와 세션 토큰 함수, 현재 시각(`now`)은 `main.js`가 인자로 넣어 준다. DI 라이브러리는 쓰지 않는다 | P-02 |
| L-03 | `frontend`와 `backend`는 독립 프로젝트다. 서로의 파일을 import하지 않고 `/api`의 HTTP와 JSON으로만 연결하며, 한쪽 폴더만 있어도 설치, 검사, 테스트, 실행이 된다. 공용 패키지를 만들지 않는다. 날짜 문자열 계산(`dates.js`)만 양쪽에 따로 두고, 여기에 업무 규칙을 넣지 않는다 | P-02 |
| L-04 | 로그인 검사는 `http/app.js`에서 `/api` 전체에 한 번 건다. 그 앞에 두는 API는 가입과 로그인뿐이다 | P-03 |
| L-05 | 일정과 필터용 카테고리를 조회하는 저장소 함수(목록, 캘린더, 상세)는 모두 `postgres/visibility.js`의 조건을 쓴다. 조건은 "내 것이거나, '공유중'인 공유에 포함된 '기본' 아닌 카테고리"이며 SQL에서 거른다. 가져온 뒤 다른 계층이나 화면에서 빼지 않는다 | P-03 |
| L-06 | 일정과 카테고리를 수정·삭제하는 저장소 함수는 소유자 ID를 반드시 인자로 받고, SQL의 `WHERE`에 `owner_id`로 넣는다. 로그인한 사용자가 누구인지는 세션에서만 얻고, 요청 본문이나 주소로 받은 값을 쓰지 않는다. 볼 수 없거나 고칠 수 없는 대상에는 모두 404로 답한다 | P-03 |
| L-07 | 요청으로 받은 카테고리 ID가 일정 소유자 또는 승인자 B의 것인지 확인한다. 일정과 카테고리의 소유자 일치는 DB 외래 키로도 막는다 | P-03, P-05 |
| L-08 | 회차는 `domain/recurrence.js`에서만 계산하고 DB에 저장하지 않는다. n번째 회차는 앞 회차가 아니라 **첫 회차와 반복 기준일에서 바로** 구한다(1/31 → 2/28 → 3/31). 회차를 펼치는 함수는 항상 조회 기간을 받는다 | P-02 |
| L-09 | 목록과 캘린더는 같은 필터 함수를 쓴다. 보이는 일정을 SQL로 가져온 뒤 회차, 진행 상태, 필터, 정렬은 `domain`에서 처리한다. NFR-05 규모를 전제로 한 방식이며, 목록이 느려지면 다시 정한다 | P-02 |
| L-10 | 진행 상태와 나이는 저장하지 않고 조회할 때 계산한다 | P-02 |
| L-11 | 화면에서 `fetch`는 `api.js`에서만 부른다. 저장한 뒤에는 결과를 추측해 고치지 않고 다시 조회한다 | P-02 |
| L-12 | 서버 상태를 담는 전역 저장소를 쓰지 않는다. W-03과 W-04가 함께 쓰는 사용자·카테고리 선택만 `App.jsx`에 두고, 나머지 상태는 쓰는 화면에 둔다 | P-01 |
| L-13 | 라우트는 요청에서 값을 꺼내 유스케이스 하나를 부르고 결과를 응답으로 바꾸기만 한다. 라우트에 SQL이나 업무 규칙이 없고, 저장소를 직접 부르지 않는다. 단순 조회도 유스케이스를 거친다 | P-02 |
| L-14 | 유스케이스는 클래스나 기능별 파일로 쪼개지 않고, 주제별 파일의 함수로 둔다. 저장소 함수의 이름, 인자, 결과는 `application/ports.js`에 JSDoc으로만 적는다. 구현이 하나뿐이므로 추상 클래스를 만들지 않고, 계층 사이에 모양이 같은 객체를 옮겨 담는 변환기도 두지 않는다 | P-01 |

## 3. 코드·네이밍 원칙

### 3.1 코드

| ID | 원칙 | 근거 |
|---|---|---|
| N-01 | 일정 날짜를 `new Date('2027-01-15')`처럼 읽거나 `toISOString()`으로 만들지 않는다. 날짜 계산은 `dates.js`의 함수로만 하고, 그 안에서는 `Date.UTC`와 `getUTC*`만 쓴다 | P-04 |
| N-02 | `postgres/db.js`에서 PostgreSQL `date`는 문자열 그대로, `time`은 `HH:MM`으로 읽도록 지정한다. `pg`는 기본값으로 `date`를 서버 시간대의 `Date`로 바꾸므로 이 설정이 없으면 날짜가 밀린다 | P-04 |
| N-03 | "오늘"과 "지금"은 `dates.js`에서 `Asia/Seoul`로 구한다. 브라우저나 서버의 시간대를 쓰지 않는다. 요청 일시처럼 실제 시점인 값만 `timestamptz`로 저장한다 | P-04 |
| N-04 | 종일 여부는 따로 저장하지 않는다. 시작시간과 종료시간이 모두 `null`이면 종일이다 | P-04 |
| N-05 | '기본' 카테고리는 이름이 아니라 `isDefault`로 판단한다 | P-03 |
| N-06 | 변경 요청은 "며칠 옮겨라", "뒤집어라"가 아니라 결과값을 보낸다. 완료는 `isCompleted: true/false`, 드래그는 옮긴 회차의 원래 시작과 새 시작을 보낸다. 드래그는 화면이 본 첫 회차의 시작도 함께 보내 `WHERE`에 넣고, 달라졌으면 409로 답해 두 번 옮겨지지 않게 한다. 일정 수정은 이 비교를 하지 않고 나중에 저장한 내용을 남긴다(A-22) | P-05 |
| N-07 | 허용된 전이(5.2)와 당사자는 `domain/share.js`에 한 번만 적고, 저장소가 이를 인자로 받아 바꾼다. 공유 상태는 `UPDATE ... WHERE id, 당사자, 현재 상태`의 한 문장으로 바꾸고, 바뀐 행이 없으면 진행하지 않는다. 먼저 조회해 판단한 뒤 바꾸지 않는다 | P-05 |
| N-08 | 같은 A→B의 '요청됨'·'공유중'·'취소됨'은 합쳐서 하나만 있도록 부분 유일 인덱스로 막는다(A-11, BR-18). 사용자별 '기본' 하나, 카테고리 이름, 로그인 식별자의 중복도 유일 제약으로 막고, 저장소가 위반 오류를 `domain/errors.js`의 오류로 바꿔 던진다 | P-05 |
| N-09 | 함께 성공해야 하는 변경은 저장소 함수 하나로 만들고 그 안에서 한 트랜잭션으로 묶는다: 가입과 '기본' 생성, 승인과 카테고리 지정, 공유 카테고리 교체, 카테고리 삭제와 일정 이동. 유스케이스는 트랜잭션을 다루지 않는다 | P-05 |
| N-10 | 입력 규칙은 서버의 `domain/validation.js`에서 검사하고 입력란별 오류 코드를 던진다. 코드를 문구(와이어프레임 4.2)로 바꾸는 곳은 `http/messages.js`뿐이다. 화면은 받은 문구를 표시한다. 화면에서 직접 검사하는 것은 보내기 전에 표시해야 하는 W-08 메시지 글자 수뿐이다 | P-02 |
| N-11 | 글자 수와 첫 글자는 `[...value]`로 센다. `value.length`는 이모지를 둘로 세어 PostgreSQL `char_length`와 달라진다. 제목, 이름, 카테고리 이름, 메시지는 앞뒤 공백을 지운 뒤 검사한다 `[가정]` | P-05 |
| N-12 | 다른 사용자의 정보와 일정은 보낼 필드를 하나씩 적어 응답한다. `SELECT *` 결과를 그대로 보내지 않는다. 생년월일은 응답에 없고, 로그인 식별자는 A-15의 경우에만 들어간다. 표시 이름은 `domain/display-name.js`에서만 만든다 | P-03 |

오류 응답은 `{ "message": "...", "fields": { "title": "..." } }` 하나로 통일한다. `fields`는 입력 오류일 때만 넣는다 `[가정]`.

| 상태 코드 | 쓰는 경우 | 화면 처리 |
|---|---|---|
| 400 | 입력 오류, 로그인 정보가 틀림 | 입력란 아래에 문구 |
| 401 | 로그인하지 않았거나 풀림 | `api.js`가 W-01로 보냄 |
| 404 | 없거나 권한이 없음 | "이미 변경된 내용" 문구 후 다시 조회 |
| 409 | 중복, 이미 바뀐 상태 | 중복이면 서버 문구, 아니면 404와 같음 |
| 429 | 로그인 시도가 너무 많음. 리버스 프록시가 답하므로 본문이 JSON이 아닐 수 있다(NFR-09) | `api.js`가 상태 코드만 보고 W-01에 문구를 표시 |
| 500 | 그 밖의 오류. 내부 내용은 보내지 않음 | 저장·불러오기 실패 문구 |

### 3.2 표기 규칙

| ID | 대상 | 규칙 | 예 |
|---|---|---|---|
| N-13 | DB 테이블, 열 | snake_case, 테이블은 복수형 | `schedules.start_date` |
| N-14 | JavaScript, JSON | camelCase. DB 결과의 이름 변환은 `postgres/db.js` 한 곳에서만 한다 | `startDate` |
| N-15 | 상태·유형 값 | DB, JSON, 코드에서 같은 소문자 snake_case 문자열을 쓴다. 한국어 이름은 화면의 `labels.js`에만 둔다 | `not_started` |
| N-16 | 파일 | React 컴포넌트는 PascalCase `.jsx`, 훅은 `use`로 시작하는 camelCase, 나머지는 kebab-case `.js` | `SharePage.jsx`, `display-name.js` |
| N-17 | API 경로 | `/api/` 뒤에 복수 명사 | `/api/schedules` |

### 3.3 도메인 용어 대응표

N-18: 아래 용어는 표의 식별자만 쓴다. `event`, `todo`, `calendarItem`, `friend` 같은 다른 이름을 섞지 않는다. DB 열 이름은 식별자를 snake_case로 바꾼 것이다.

| 용어 | 식별자 | 비고 |
|---|---|---|
| 사용자 | `user` | 테이블은 `users` |
| 로그인 식별자 / 이름 / 생년월일 / 나이 | `loginId` / `name` / `birthDate` / `age` | 나이는 저장하지 않음 |
| 일정 | `schedule` | |
| 제목 | `title` | |
| 시작일자 / 종료일자 | `startDate` / `endDate` | 반복이면 첫 회차의 날짜 |
| 시작시간 / 종료시간 | `startTime` / `endTime` | 종일이면 `null` |
| 회차 | `occurrence` | 저장하지 않음 |
| 카테고리 / 기본 카테고리 | `category` / `isDefault` | |
| 반복 유형 | `repeatType` | `none`, `daily`, `weekly`, `monthly`, `yearly` |
| 반복 기준일 | `repeatDay`, `repeatMonth` | 매월은 일, 매년은 월·일. 말일 처리로 시작일자의 일과 다를 수 있어 따로 저장한다(A-04, 05) |
| 반복 종료일 | `repeatUntil` | `endDate`와 혼동하지 않는다 |
| 마지막 회차의 종료일자 | `lastEndDate` | 저장하지 않음. 계속 반복하면 `null` |
| 완료 여부 | `isCompleted` | 저장함 |
| 진행 상태 | `progress` | 저장하지 않음. `not_started` 시작 전, `in_progress` 진행 중, `overdue` 기한 경과, `completed` 완료 |
| 공유 | `share` | 요청과 공유를 나누지 않는다. `request`라는 테이블이나 객체를 만들지 않는다(5.2) |
| 소유자 / 구독자 | `owner` / `subscriber` | 공유에서는 B / A. 코드에 `userA`, `userB`를 쓰지 않는다 |
| 요청 메시지 / 요청 일시 | `message` / `requestedAt` | |
| 공유 카테고리 | `sharedCategories` | 테이블은 `share_categories` |
| 공유 상태 | `status` | `requested` 요청됨, `active` 공유중, `rejected` 거절됨, `canceled` 취소됨(A), `stopped` 중지됨(B), `unsubscribed` 해지됨(A) |

## 4. 테스트·품질 원칙

| ID | 원칙 | 근거 |
|---|---|---|
| T-01 | `domain`의 규칙은 기준 문서의 예시 날짜를 그대로 쓴 단위 테스트가 있다. 최소 대상: A-04, 05, 08, 10, 15, 16, 19와 5.1의 경계(시작 시점, 종료일자 다음 날 0시) | P-02 |
| T-02 | 다음은 실제 PostgreSQL을 쓰는 API 테스트로 확인한다. DB를 가짜로 바꾸지 않는다. 유스케이스도 이 테스트로 함께 확인하며, 가짜 저장소를 쓰는 테스트를 따로 두지 않는다<br>• 로그인 없이, 로그아웃 뒤에 조회·변경 불가<br>• 다른 사용자의 일정 수정·삭제·완료·이동 불가<br>• '기본'과 공유하지 않은 카테고리가 목록·캘린더·상세·필터 항목에 없음<br>• 중지·해지·카테고리 변경·카테고리 삭제 뒤에 보이지 않음<br>• B가 아닌 사용자의 승인·거절, 다른 사용자의 카테고리 지정 불가 | P-03 |
| T-03 | 공유의 허용된 전이(5.2)와 금지된 전이를 모두 시험하고, 같은 요청 두 개와 승인·취소를 동시에 보내 하나만 성공하는지 확인한다 | P-05 |
| T-04 | 테스트는 `test/setup.js`에서 프로세스 시간대를 `America/New_York`으로 바꿔 실행한다. 한국 시간대에서만 통과하는 코드를 걸러 낸다 | P-04 |
| T-05 | 테스트는 DB 이름이 `_test`로 끝나지 않으면 실행을 멈춘다. 같은 DB를 쓰므로 파일을 하나씩 실행한다(`--test-concurrency=1`) | P-06 |
| T-06 | 화면 자동 테스트는 두지 않는다. 화면을 만들 때마다 관련 시나리오(S-xx)를 너비 360px와 1280px에서 직접 확인한다. 계산이 있는 `calendar/layout.js`만 단위 테스트를 둔다 | P-01 |
| T-07 | FR은 인수 기준을 모두 확인해야 끝난 것으로 본다. 커밋 전에 `frontend`에서 `npm run lint`, `npm test`, `npm run build`가, `backend`에서 `npm run lint`, `npm test`가 통과한다. 버그를 고치면 재현하는 테스트를 하나 남긴다 | P-01 |

## 5. 설정·보안·운영 원칙

| ID | 원칙 | 근거 |
|---|---|---|
| O-01 | 백엔드의 환경 변수는 `infrastructure/config.js`에서만 읽고, 필요한 값이 없으면 서버를 시작하지 않는다. 프론트엔드의 환경 변수는 개발용 백엔드 주소 하나뿐이며 `vite.config.js`에서만 읽는다. `.env`는 프로젝트마다 따로 두고 커밋하지 않으며, 항목 이름만 각 `.env.example`에 둔다. 비밀값에 `VITE_`를 붙이지 않는다(브라우저에 공개됨) | P-06, NFR-06 |
| O-02 | 비밀번호는 `infrastructure/password.js`에서 Node.js `crypto.scrypt`와 사용자별 salt로 해시하고 `timingSafeEqual`로 비교한다. 8자 검사는 서버가 한다. 로그인 실패 문구는 식별자와 비밀번호 중 무엇이 틀렸는지 알려 주지 않는다 | P-03, NFR-04 |
| O-03 | 세션은 DB에 둔다. 로그인할 때마다 `crypto.randomBytes(32)`로 새 토큰을 만들고 DB에는 SHA-256 해시만 저장한다. 로그아웃하면 행을 지운다. 세션은 로그인한 때부터 7일 뒤 만료되고 연장하지 않으며(A-21), 만료 여부는 쿠키가 아니라 서버가 DB의 값으로 검사한다. 토큰을 `localStorage`에 두지 않는다 | P-03, BR-01 |
| O-04 | 세션 쿠키는 `HttpOnly`, `SameSite=Lax`, 운영 환경에서는 `Secure`다. GET은 데이터를 바꾸지 않고, 변경 API는 JSON 본문만 받으며, CORS를 열지 않는다 | P-03, NFR-07 |
| O-05 | SQL 값은 `$1` 매개변수로만 넣고, 화면에서 `dangerouslySetInnerHTML`을 쓰지 않는다 | P-03 |
| O-06 | `/api` 응답은 `Cache-Control: no-store`다. 로그아웃하면 페이지를 새로 불러와 메모리에 남은 일정을 지운다 | P-03, FR-01 |
| O-07 | `frontend`와 `backend`는 따로 실행하지만 브라우저에는 같은 주소로 보인다. 개발에서는 Vite가 `/api`를 백엔드로 전달한다. 운영에서는 리버스 프록시가 `frontend/dist`의 파일을 제공하고 `/api`를 백엔드로 전달한다. 화면 주소로 바로 들어오면 `index.html`을 돌려준다. HTTPS와 HTTP 전환, 로그인 시도 제한(NFR-09)도 리버스 프록시가 맡는다. Express는 화면 파일을 제공하지 않는다 `[가정]` | P-06, NFR-07 |
| O-08 | 앱 서버의 디스크에 사용자 데이터를 쓰지 않는다. DB 백업 하나로 모두 복원된다 | P-06, NFR-08 |
| O-09 | 로그는 표준 출력에 남긴다. 비밀번호, 쿠키, 요청 본문, 일정 제목, 공유 메시지는 남기지 않는다 | P-03 |
| O-10 | 테이블 구조는 `backend/db/schema.sql` 하나로 관리한다. 첫 배포 뒤에는 이 파일로 다시 만들지 않고, 백업한 다음 변경 SQL을 따로 적용하고 저장소에 남긴다 | P-06, NFR-08 |

## 6. 디렉토리 구조

저장소는 하나이고, `frontend`와 `backend`는 각자 `package.json`, 잠금 파일, 환경 변수, 실행 명령을 가진 독립 프로젝트다. 루트에는 `package.json`과 npm workspaces를 두지 않는다. 트리에 없는 폴더(`services`, `controllers`, `utils`, `hooks`, `types`, `shared`)는 만들지 않는다.

```text
mcalendar/
├─ docs/                 기준 문서
├─ frontend/             프론트엔드 프로젝트 (6.1)
└─ backend/              백엔드 프로젝트 (6.2)
```

각 폴더에서 `npm install`한 뒤 따로 실행한다.

| 프로젝트 | 개발 | 검사 | 운영 |
|---|---|---|---|
| `frontend` | `npm run dev` (Vite 개발 서버) | `npm run lint`, `npm test` | `npm run build`로 `dist/`를 만들어 리버스 프록시가 제공 |
| `backend` | `npm run dev` (`node --watch`) | `npm run lint`, `npm test` | `npm start` |

화면은 백엔드 없이도 실행되지만, 데이터를 보려면 백엔드도 실행해야 한다. 백엔드는 PostgreSQL만 있으면 실행된다.

### 6.1 프론트엔드

```text
frontend/
├─ package.json                   의존성, 실행 명령(dev, lint, test, build)
├─ package-lock.json
├─ vite.config.js                 빌드, 개발용 /api 전달
├─ eslint.config.js               정적 검사
├─ .env.example                   개발용 백엔드 주소
├─ index.html
├─ dist/                          빌드 결과, 커밋하지 않음
└─ src/
   ├─ main.jsx                    시작점
   ├─ App.jsx                     주소별 화면, 로그인 확인, 필터 선택 보관
   ├─ api.js                      서버 호출, 오류와 401 처리
   ├─ dates.js                    오늘(한국), 날짜 더하기, 표시 형식
   ├─ labels.js                   상태·반복의 한국어 이름, 카테고리 첫 글자
   ├─ useLoad.js                  조회와 불러오는 중·실패·다시 시도 (W-03, 04, 06, 07)
   ├─ styles.css                  전체 스타일, 768px 배치 전환
   ├─ pages/                      주소가 있는 화면
   │  ├─ LoginPage.jsx            W-01
   │  ├─ SignupPage.jsx           W-02
   │  ├─ CalendarPage.jsx         W-03 도구 줄, 뷰 전환, 드래그 저장
   │  ├─ SchedulesPage.jsx        W-04
   │  ├─ CategoriesPage.jsx       W-06
   │  └─ SharesPage.jsx           W-07
   ├─ calendar/                   W-03의 뷰
   │  ├─ MonthView.jsx            월뷰 (1280px, 360px)
   │  ├─ TimeGridView.jsx         주뷰(1280px), 일뷰
   │  ├─ WeekListView.jsx         주뷰 (360px)
   │  ├─ layout.js                막대, 겹침, +N개 배치 계산
   │  └─ layout.test.js
   ├─ dialogs/                    화면 위에 여는 대화상자
   │  ├─ ScheduleDialog.jsx       W-05 등록·수정·조회
   │  ├─ ShareRequestDialog.jsx   W-08
   │  ├─ ShareCategoriesDialog.jsx  W-09 승인·변경
   │  └─ ConfirmDialog.jsx        W-10
   └─ components/                 둘 이상의 화면이 쓰는 요소만
      ├─ Menu.jsx                 상단 메뉴, 로그아웃
      ├─ FilterPanel.jsx          W-03, 04 필터
      ├─ Dialog.jsx               대화상자 공통 틀 (HTML dialog)
      └─ Field.jsx                이름표, 입력란, 오류 문구
```

- `calendar/`는 서버가 펼쳐 준 회차를 배치만 한다. 회차나 이동 결과를 계산하지 않는다(P-02).
- 드래그는 `pointerType`이 `mouse`일 때만 시작한다(FR-23).

### 6.2 백엔드

```text
backend/
├─ package.json                    의존성, 실행 명령(dev, lint, test, start)
├─ package-lock.json
├─ eslint.config.js                정적 검사, 계층 import 방향 (L-01)
├─ .env.example                    DB 접속 정보 등 환경 변수 이름
├─ db/
│  └─ schema.sql                   테이블, 제약, 인덱스
├─ src/
│  ├─ main.js                      조립: 저장소와 유스케이스 연결, 서버 시작
│  ├─ domain/                      업무 규칙 (순수 함수)
│  │  ├─ dates.js                  한국 날짜·시각 변환, 날짜 더하기, 말일 처리
│  │  ├─ recurrence.js             회차, 기간 겹침, 드래그 이동
│  │  ├─ progress.js               진행 상태
│  │  ├─ filter-sort.js            필터 결합과 정렬
│  │  ├─ share.js                  공유 상태의 허용된 전이와 당사자
│  │  ├─ display-name.js           나이, 표시 이름
│  │  ├─ validation.js             입력 규칙, 반복 길이 제한
│  │  └─ errors.js                 입력 오류, 없음, 충돌, 로그인 필요
│  ├─ application/                 유스케이스
│  │  ├─ ports.js                  저장소·비밀번호·토큰 함수의 약속 (JSDoc)
│  │  ├─ account.js                가입, 로그인, 로그아웃, 세션 확인, 내 정보
│  │  ├─ categories.js             조회, 추가, 이름 변경, 삭제
│  │  ├─ schedules.js              등록, 수정, 삭제, 완료, 이동, 목록, 캘린더, 상세
│  │  └─ shares.js                 조회, 요청, 취소, 승인, 거절, 변경, 중지, 해지
│  ├─ infrastructure/              외부 기술
│  │  ├─ config.js                 환경 변수 읽기와 확인
│  │  ├─ password.js               비밀번호 해시와 비교, 세션 토큰 생성
│  │  └─ postgres/
│  │     ├─ db.js                  연결, 날짜·시간 형식, 이름 변환, 트랜잭션
│  │     ├─ visibility.js          볼 수 있는 일정·카테고리의 SQL 조건 (L-05)
│  │     ├─ user-repository.js     사용자, 세션
│  │     ├─ category-repository.js
│  │     ├─ schedule-repository.js
│  │     └─ share-repository.js
│  └─ http/                        웹 요청과 응답
│     ├─ app.js                    공통 처리 순서, 라우트 연결
│     ├─ session.js                세션 쿠키, 로그인 검사
│     ├─ messages.js               오류를 상태 코드와 문구로 변환
│     └─ routes/
│        ├─ account.js
│        ├─ categories.js
│        ├─ schedules.js
│        └─ shares.js
└─ test/
   ├─ setup.js                     시간대 변경, 테스트 DB 확인과 초기화
   ├─ domain/                      단위 테스트
   └─ api/                         권한, 노출, 공유 전이 테스트
```

예: 일정 수정은 `http/routes/schedules.js` → `application/schedules.js` → `domain/validation.js`로 검사 → `schedule-repository.js`가 소유자 조건으로 저장하는 순서로 처리한다.

### 6.3 FR 배치 확인

모든 FR과 화면이 위 구조에 들어간다.

`application`, `http/routes`, 저장소는 이름이 같은 파일끼리 짝을 이루므로 백엔드 열에는 주제와 주로 쓰는 `domain` 파일만 적는다.

| FR | 프론트엔드 | 백엔드 주제 | `domain` |
|---|---|---|---|
| FR-01 | W-01, 02, `Menu` | account (저장소는 user) | `validation` |
| FR-02, 25 | W-06, 05 | categories | `validation` |
| FR-03~05 | W-05, 04, 10 | schedules | `validation`, `progress` |
| FR-06, 07 | W-05, 04, 03 | schedules | `recurrence`, `validation` |
| FR-08~11 | W-04, `FilterPanel` | schedules, `visibility` | `filter-sort`, `progress`, `recurrence` |
| FR-12~15 | W-03, `calendar/`, `FilterPanel` | schedules, `visibility` | `recurrence`, `filter-sort` |
| FR-16, 17 | W-03, 10 | schedules | `recurrence` |
| FR-18~20, 22, 24 | W-07~10 | shares | `share`, `validation`, `display-name` |
| FR-21 | W-03~05 | schedules, `visibility` | `display-name` |
| FR-23 | `styles.css`, 모든 화면 | 없음 | 없음 |

## 7. 가정과 미결 사항

### 7.1 기술 선택 가정

2026-12-30에 Windows의 Node.js 26.15.1에서 Express 5.3.0, `pg` 8.23.1, Vite 8.4.6, `react-router` 8.5.5, React 19를 함께 설치해 서버 응답과 화면 빌드가 되는 것을 확인했다. PostgreSQL 17 연결과 배포할 Linux 서버에서의 실행은 아직 확인하지 않았으며, 연결은 1일차 개발 환경 단계에서, Linux는 배포 전에 확인한다.

| ID | 선택 | 이유 | 버린 대안 |
|---|---|---|---|
| RA-01 | JavaScript(ES 모듈), 정적 검사는 ESLint | 타입 설정과 빌드 단계가 없다 | TypeScript: 2일을 목표로 하는 1인 개발에 타입 작성이 더해진다. 규칙 오류는 T-01~03으로 잡는다. RQ-01로 확정 |
| RA-02 | Express 5, `pg` | 비동기 오류를 Express가 받고, SQL을 직접 써 권한 조건이 보인다 | ORM: 부분 유일 인덱스와 조건부 변경은 어차피 SQL로 쓴다 |
| RA-03 | Vite, `react-router` 8 (React 19.2.7 이상 필요) | 빌드 도구가 필요하고, 주소로 바로 들어오는 화면이 6개다 | 직접 만든 라우터: 뒤로 가기와 링크 처리를 다시 만들게 된다 |
| RA-04 | 테스트는 Node.js 내장 `node:test`와 `fetch` | 의존성이 없다 | Vitest, supertest |
| RA-05 | 세션을 직접 만든 DB 테이블로 관리 | 임의의 토큰을 조회할 뿐이라 짧고, 서명 비밀키가 필요 없다 | `express-session`: 저장소까지 의존성 2개가 는다. JWT: 로그아웃 즉시 무효화하기 어렵다 |
| RA-06 | 백엔드 환경 변수는 Node.js `--env-file`, 프론트엔드는 Vite의 `loadEnv` | 내장 기능이다 | dotenv |
| RA-07 | 날짜 계산은 `Date.UTC`로 만든 짧은 함수 | 필요한 계산이 날짜 더하기와 말일 처리뿐이다 | 날짜 라이브러리: 불필요. Temporal: 모든 대상 브라우저의 지원을 확인하지 못했다 `[확인 필요]` |
| RA-08 | 스타일은 CSS 파일 하나, 대화상자와 입력은 HTML 기본 요소 | 와이어프레임 2장이 기본 요소를 전제로 한다 | UI 라이브러리 |
| RA-09 | 한 저장소에 독립 프로젝트 두 개. 독립 프로젝트는 사용자가 지정했고, 저장소를 하나로 둔 것은 가정이다 | 문서와 양쪽 코드를 한 커밋으로 맞출 수 있다 | npm workspaces: 루트 설정에 묶여 독립 실행이 깨진다 |
| RA-10 | 캘린더 화면(W-03)은 직접 만든다. RQ-02로 확정 | 회차와 이동을 서버가 계산하므로 배치와 드래그만 만들면 된다 | 캘린더 라이브러리: 와이어프레임의 배치(+N개, 360px, 자정을 넘는 일정)에 맞추는 일도 적지 않다 |
| RA-11 | 백엔드는 Clean Architecture(사용자 지정). 계층은 네 개로 하고, 유스케이스는 주제별 파일로 묶는다 | 업무 규칙이 Express와 PostgreSQL에 묶이지 않고, 의존 방향을 자동으로 검사할 수 있다 | `routes`와 `rules` 두 층(0.3까지의 안): 파일은 적지만 라우트가 SQL에 묶인다 |

### 7.2 미결 사항

현재 없음. RQ-01~07은 2026-12-30에 권장안으로 확정해 PRD 8.1에 기록했다. 다음 미결 사항은 RQ-08부터 번호를 붙인다.
