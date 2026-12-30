// message는 고정 문구만 쓴다. 입력값을 넣지 않는다.
class DomainError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

/** 입력 오류(400). fields는 { 요청 필드: 오류 코드 } */
export class InputError extends DomainError {
  constructor(fields = {}) {
    super('입력 오류');
    this.fields = fields;
  }
}

/** 없거나 권한 없음(404) */
export class NotFoundError extends DomainError {
  constructor() {
    super('찾을 수 없음');
  }
}

/** 중복(fields 있음) 또는 이미 바뀜(409) */
export class ConflictError extends DomainError {
  constructor(fields = {}) {
    super('충돌');
    this.fields = fields;
  }
}

/** 로그인 필요(401) */
export class UnauthenticatedError extends DomainError {
  constructor() {
    super('로그인 필요');
  }
}
