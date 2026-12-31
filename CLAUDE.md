# MCalendar

카테고리별 일정 관리와 요청·승인 방식의 일정 공유를 제공하는 웹 앱.

## 문서

작업과 관련된 문서만 골라 읽는다.

| 문서명 | 파일 | 내용 | 읽을 때 |
|---|---|---|---|
| 도메인 정의서 | [1-domain-definition.md](docs/1-domain-definition.md) | 용어, 엔티티, 업무 규칙(`BR`, `A`), 일정·공유 상태, 유스케이스(`UC`) | 업무 규칙을 확인하거나 바꿀 때 |
| PRD | [2-prd.md](docs/2-prd.md) | 기능 요구사항과 인수 기준(`FR`), 비기능 요구사항(`NFR`), 개발 순서, 범위 제외, 결정 사항 | 기능을 구현하거나 완료를 판단할 때 |
| 사용자 시나리오 | [3-user-scenario.md](docs/3-user-scenario.md) | 예시 데이터와 단계별 기대 결과(`S`) | 테스트를 작성하거나 동작을 확인할 때 |
| 와이어프레임 | [4-wireframe.md](docs/4-wireframe.md) | 화면 배치와 동작(`W`), 상태·오류 문구 | 화면을 만들 때 |
| 프로젝트 구조 설계 원칙 | [5-project-principle.md](docs/5-project-principle.md) | 레이어·네이밍·테스트·보안 원칙(`P`, `L`, `N`, `T`, `O`), 환경 변수, 디렉토리 구조 | 코드를 작성하기 전 |
| 기술 아키텍처 다이어그램 | [6-arch-diagram.md](docs/6-arch-diagram.md) | 시스템 구성, 백엔드 계층, 인증 흐름 다이어그램 | 전체 구조를 파악할 때 |
| ERD | [7-erd.md](docs/7-erd.md) | 테이블과 열, 제약과 인덱스 SQL, DB 밖에서 지키는 규칙 | DB 스키마나 저장소 코드를 작성할 때 |
| DDL | [schema.sql](backend/db/schema.sql) | ERD로 만든 데이터베이스 생성 SQL | 데이터베이스를 만들 때 |
| 실행 계획 | [8-plan.md](docs/8-plan.md) | DB → 백엔드 → 프론트엔드 순서의 Task(`DB`, `BE`, `FE`)별 수행 작업, 완료 조건, 선행 Task | 다음 작업을 정하거나 Task 완료를 확인할 때 |
| 스타일 가이드 | [9-style.md](docs/9-style.md) | 색·글꼴 토큰, 글자와 간격, 요소와 화면별 모양 | 화면을 만들거나 스타일을 고칠 때 |
| API 명세 | [swagger.yaml](backend/swagger.yaml) | API 경로, 요청·응답 필드, 상태 코드와 오류 문구(OpenAPI) | API를 만들거나 화면에서 호출할 때 |

- 문서끼리 다르면 번호가 앞선 문서가 우선한다. `schema.sql`과 `swagger.yaml`은 번호가 있는 문서를 따른다.
- 문서를 고치면 버전과 변경 이력을 갱신하고, 그 문서를 참조하는 뒤 번호 문서의 기준 문서 버전도 맞춘다.
