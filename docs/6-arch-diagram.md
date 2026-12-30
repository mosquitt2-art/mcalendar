# MCalendar 기술 아키텍처 다이어그램

**현재 버전: 0.5** (2026-12-30)
**기준 문서:** [PRD](2-prd.md) v1.12, [프로젝트 구조 설계 원칙](5-project-principle.md) v0.11

> 큰 구조만 그린다. 세부 규칙은 기준 문서의 ID로 참조하며, 다르면 기준 문서가 우선한다.

## 버전 변경 이력

| 버전 | 일자 | 변경 내용 |
|---|---|---|
| 0.5 | 2026-12-30 | 기준 문서 버전 갱신(구조 설계 원칙 v0.11). 내용 변경 없음 |
| 0.4 | 2026-12-30 | 기준 문서 버전 갱신(구조 설계 원칙 v0.10). 다이어그램 변경 없음 |
| 0.3 | 2026-12-30 | 기준 문서 버전 갱신(PRD v1.12, 구조 설계 원칙 v0.9). 다이어그램 변경 없음 |
| 0.2 | 2026-12-30 | PostgreSQL을 백엔드 호스트에 배치 |
| 0.1 | 2026-12-30 | 최초 작성 |

## 1. 시스템 구성

```mermaid
flowchart LR
    B["브라우저<br>React 앱"]
    subgraph FH["프론트엔드 호스트"]
        W["웹 서버<br>정적 파일"]
    end
    subgraph BH["백엔드 호스트"]
        P["리버스 프록시"] --> E["Express"]
        E -->|"SQL"| DB[("PostgreSQL")]
    end
    BK["백업 장비"]
    B -->|"화면 파일, HTTPS"| W
    B -->|"API, HTTPS"| P
    DB -.->|"매일 백업"| BK
```

실선은 요청, 점선은 백업 데이터의 이동이다. 브라우저가 백엔드를 직접 호출한다(O-07, NFR-06~08).
PostgreSQL은 같은 호스트의 접속만 받는다. 백업 장비는 두 호스트와 다른 장비다.

## 2. 백엔드 계층

```mermaid
flowchart LR
    H["http<br>요청과 응답"] --> A["application<br>유스케이스"]
    A --> D["domain<br>업무 규칙"]
    I["infrastructure<br>DB, 해시, 토큰"] --> D
    I -.->|"저장소 구현"| A
```

실선은 import 방향이고, 점선은 import 없이 `application`이 정한 함수를 구현한다는 뜻이다(L-01, L-02).
`http`가 `domain`의 오류 종류를 import하는 것과, 모든 계층을 조립하는 `main.js`는 그림에서 생략했다.

## 3. 로그인, API 호출, 토큰 갱신

```mermaid
sequenceDiagram
    participant B as 브라우저
    participant S as 백엔드
    participant D as PostgreSQL

    Note over B,D: 로그인
    B->>S: 식별자, 비밀번호
    S->>D: 사용자 확인, 리프레시 토큰 해시 저장
    S-->>B: 액세스 토큰, 리프레시 토큰 쿠키

    Note over B,D: API 호출
    B->>S: 요청과 액세스 토큰
    S->>S: 토큰 검증
    S->>D: 권한 조건으로 조회, 변경
    S-->>B: 결과

    Note over B,D: 토큰 갱신
    B->>S: 만료된 액세스 토큰으로 요청
    S-->>B: 401
    B->>S: 갱신 요청과 쿠키
    S->>D: 리프레시 토큰 확인
    S-->>B: 새 액세스 토큰
    B->>S: 원래 요청 다시 보내기
```

실선은 요청이나 처리, 점선은 응답이다. DB의 응답은 생략했다(O-03, O-04, O-11, O-12).
갱신도 401이면 로그인 화면으로 보낸다. 페이지를 새로 열 때도 먼저 갱신을 요청한다.
