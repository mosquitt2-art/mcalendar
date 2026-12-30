#!/usr/bin/env bash
# 사용자 시나리오(docs/3-user-scenario.md) S-01~S-10을 curl로 실행하고 결과를 scenario-test-result.md에 쓴다.
# 실행: bash test/backend/scenario-test.sh   (필요: curl, Node.js, backend의 npm install과 .env, 테스트 DB)
# 테스트 DB(_test)를 비우고 쓴다. 개발 DB와 실행 중인 개발 서버(3000)는 쓰지 않는다. npm test와 동시에 실행하지 않는다.
set -uo pipefail
export LC_ALL=C.UTF-8

DIR=$(cd "$(dirname "$0")" && pwd)
PORT=${SCENARIO_PORT:-3100}
URL="http://127.0.0.1:$PORT"
LATER="http://127.0.0.1:$((PORT + 1))"
RESULT="$DIR/scenario-test-result.md"
TMP=$(mktemp -d)
PASSWORD='test-1234'
JOBS=()
declare -A TOKEN COOKIE LOGIN CAT ID
PASS=0; FAIL=0; DETAIL=''; FAILURES=''; NOW_S=''; STATUS=''

# ---------- 서버 ----------
SERVER=''
stop() { [ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null; rm -rf "$TMP"; }
trap stop EXIT
die() { echo "중단: $*" >&2; [ -s "$TMP/server.log" ] && tail -20 "$TMP/server.log" >&2; exit 2; }

curl -s -o "$TMP/x" "$URL/" && die "$PORT 포트를 이미 쓰고 있습니다. SCENARIO_PORT로 바꾸세요"
cd "$DIR/../../backend" || die 'backend 폴더가 없습니다'
SCENARIO_PORT=$PORT node --env-file=.env --import ./test/setup.js ../test/backend/scenario-server.mjs >"$TMP/server.log" 2>&1 &
SERVER=$!
for _ in $(seq 60); do
  grep -q '준비됨' "$TMP/server.log" && break
  kill -0 "$SERVER" 2>/dev/null || die '서버를 시작하지 못했습니다'
  sleep 0.25
done
grep -q '준비됨' "$TMP/server.log" || die '서버가 15초 안에 준비되지 않았습니다'

# ---------- 요청 ----------
# call <사용자|-> <메서드> <경로> [본문]   → STATUS, $TMP/body. GET이 아니면 본문을 생략해도 {}를 보낸다
call() {
  local args=(-sS -X "$2" -D "$TMP/headers" -w '\n%{http_code}') out
  [ "$1" != - ] && args+=(-H "Authorization: Bearer ${TOKEN[$1]}")
  [ -n "${WITH_COOKIE:-}" ] && args+=(-H "Cookie: refreshToken=$WITH_COOKIE")
  if [ "$2" = GET ]; then
    out=$(curl "${args[@]}" "${BASE:-$URL}$3") || die "curl 실패: $2 $3"
  else
    # 한글이 깨지지 않게 본문은 표준 입력으로 보낸다
    out=$(printf '%s' "${4:-{\}}" | curl "${args[@]}" -H 'Content-Type: application/json' --data-binary @- "${BASE:-$URL}$3") \
      || die "curl 실패: $2 $3"
  fi
  STATUS=${out##*$'\n'}
  # $(list A)처럼 하위 셸에서 불러도 q와 is가 볼 수 있게 파일로 남긴다
  printf '%s' "${out%$'\n'*}" >"$TMP/body"; printf '%s' "$2 $3" >"$TMP/request"
}
must() { call "$@"; [[ $STATUS == 2* ]] || die "$NOW_S 준비 실패: $2 $3 → $STATUS $(cat "$TMP/body")"; }
# q <JavaScript 식> [t]   응답 본문 d에서 값을 꺼낸다
q() {
  node -e '
    const d = JSON.parse(require("fs").readFileSync(0, "utf8")), t = process.argv[2];
    process.stdout.write(String(eval(process.argv[1])));' "$1" "${2:-}" <"$TMP/body" 2>/dev/null || printf '(응답을 읽지 못함)'
}

# ---------- 판정 ----------
cell() { local v=${1//|/\\|}; printf '%s' "${v//$'\n'/ }"; }
scenario() { NOW_S=$1; NAME=$2; DETAIL+=$'\n'"### $1 $2"$'\n\n| 단계 | 확인한 내용 | 마지막 요청 | 기대 | 실제 | 결과 |\n|---|---|---|---|---|---|\n'; }
finish() {
  echo "$NOW_S 통과 $PASS 실패 $FAIL"
  echo "$PASS $FAIL" >"$TMP/count"; printf '%s' "| $NOW_S | $NAME | $PASS | $FAIL |" >"$TMP/summary"
  printf '%s' "$DETAIL" >"$TMP/detail"; printf '%s' "$FAILURES" >"$TMP/failures"
}
# is <단계> <내용> <기대> <실제>
is() {
  local r=통과
  if [ "$3" == "$4" ]; then PASS=$((PASS + 1)); else
    FAIL=$((FAIL + 1)); r='**실패**'; FAILURES+="- $NOW_S $1: $2"$'\n'; echo "  실패 $NOW_S $1 $2 | 기대: $3 | 실제: $4"; fi
  DETAIL+="| $1 | $(cell "$2") | \`$(cell "$(cat "$TMP/request")")\` | $(cell "$3") | $(cell "$4") | $r |"$'\n'
}
# code <단계> <내용> <기대>   상태 코드 뒤에 오류가 붙은 입력란 이름을 붙여 비교한다(예: "400 title")
code() {
  local got=$STATUS
  [[ $STATUS == 4* ]] && got=$(q '[process.argv[2], ...Object.keys(d.fields ?? {})].join(" ")' "$STATUS")
  is "$1" "$2" "$3" "$got"
}

# ---------- 자주 쓰는 동작 ----------
person() { printf '{"loginId":"%s","password":"%s","name":"%s","birthDate":"%s"}' "$1" "$2" "$3" "$4"; }
login() { # <사용자> <식별자>
  must - POST /api/auth/login "{\"loginId\":\"$2\",\"password\":\"$PASSWORD\"}"
  TOKEN[$1]=$(q d.accessToken); LOGIN[$1]=$2
  COOKIE[$1]=$(sed -n 's/^[Ss]et-[Cc]ookie: refreshToken=\([^;]*\).*/\1/p' "$TMP/headers")
}
join() { must - POST /api/auth/signup "$(person "$2" "$PASSWORD" "$3" "$4")"; login "$1" "$2"; }
cats() { # 카테고리 ID를 CAT[사용자:이름]에 넣는다
  local name id; must "$1" GET /api/categories
  while IFS='=' read -r id name; do CAT[$1:$name]=$id; done < <(q 'd.map(c => c.id + "=" + c.name).join("\n") + "\n"')
}
# sched <제목> <시작일> <종료일> <시작시간|-> <종료시간|-> <카테고리 ID|-> [반복] [반복 종료일|-] [완료]
sched() {
  local v=("$@") i; for i in 3 4; do [ "${v[i]}" = - ] && v[i]=null || v[i]="\"${v[i]}\""; done
  local until=null; [ "${8:--}" != - ] && until="\"$8\""
  local cat=''; [ "$6" != - ] && cat="\"categoryId\":$6,"
  printf '{"title":"%s","startDate":"%s","endDate":"%s","startTime":%s,"endTime":%s,%s"repeatType":"%s","repeatUntil":%s,"isCompleted":%s}' \
    "$1" "$2" "$3" "${v[3]}" "${v[4]}" "$cat" "${7:-none}" "$until" "${9:-false}"
}
add() { local u=$1; shift; must "$u" POST /api/schedules "$(sched "$@")"; }
ids() { # 자신의 일정 ID를 ID[제목]에 넣는다
  local title id; must "$1" GET /api/schedules
  while IFS='=' read -r id title; do ID[$title]=$id; done < <(q 'd.filter(s => s.isMine).map(s => s.id + "=" + s.title).join("\n") + "\n"')
}
# 시나리오 1장의 A, B와 일정 7건
base() {
  join A "seoyeon$1" 이서연 1997-05-10; join B "minsu$1" 김민수 1994-03-15
  local u; for u in A B; do
    must $u POST /api/categories '{"name":"업무"}'; must $u POST /api/categories '{"name":"개인"}'; cats $u
  done
  add A '팀 회의' 2027-01-04 2027-01-04 10:00 11:00 "${CAT[A:업무]}" weekly 2027-01-25
  add A '분기 보고서' 2027-01-10 2027-01-12 - - "${CAT[A:업무]}"
  add A '치과' 2027-01-15 2027-01-15 14:00 15:00 "${CAT[A:기본]}"
  add A '월세 납부' 2027-01-31 2027-01-31 - - "${CAT[A:개인]}" monthly
  add B '고객 미팅' 2027-01-14 2027-01-14 13:00 14:00 "${CAT[B:업무]}"
  add B '가족 여행' 2027-01-16 2027-01-17 - - "${CAT[B:개인]}"
  add B '병원' 2027-01-18 2027-01-18 - - "${CAT[B:기본]}"
  ids A; ids B
}
list() { call "$1" GET "/api/schedules${2:+?$2}"; q 'd.map(s => s.title).join(", ")'; }
JAN='from=2027-01-01&to=2027-01-31'
# days <사용자> <제목> <기간>   그 일정의 회차. 하루면 "01-15 14:00~15:00", 여러 날이면 "01-10~01-12"
days() {
  call "$1" GET "/api/occurrences?$3"
  q 'd.filter(o => o.title === t).map(o => { const e = o.endDate, s = o.startDate;
    return s.slice(5) + (s !== e ? "~" + e.slice(5) : "") + (o.startTime ? " " + o.startTime + "~" + o.endTime : ""); }).join(", ")' "$2"
}
cal() { call "$1" GET "/api/occurrences?${2:-$JAN}"; q '[...new Set(d.map(o => o.title))].sort().join(", ")'; }
at() { [ "$2" = - ] && printf '{"startDate":"%s","startTime":null}' "$1" || printf '{"startDate":"%s","startTime":"%s"}' "$1" "$2"; }
# move <사용자> <일정 ID> <회차 날짜 시간> <새 날짜 시간> <첫 회차 날짜 시간>
move() { call "$1" POST "/api/schedules/$2/move" "{\"occurrenceStart\":$(at "$3" "$4"),\"newStart\":$(at "$5" "$6"),\"firstStart\":$(at "$7" "$8")}"; }
ask() { call "$1" POST /api/shares "{\"loginId\":\"${LOGIN[$2]}\",\"message\":\"${3:-프로젝트 일정을 맞추려고 합니다.}\"}"; }
top() { must "$1" GET /api/shares; q "d.$2[0]?.id"; } # 가장 최근 요청의 ID. <사용자> <received|sent>
share() { ask "$1" "$2"; SHARE=$(top "$2" received); must "$2" POST "/api/shares/$SHARE/approve" "{\"categoryIds\":[$3]}"; }
sent() { call "$1" GET /api/shares; q 'd.sent.map(s => s.displayName + " " + s.status).join(", ")'; }
long() { printf "$1%.0s" $(seq "$2"); }

dentist() { sched "${2:-치과}" "2027-01-$1" "2027-01-$1" 14:00 15:00 "${CAT[A:기본]}"; }
other() { # <단계> A가 B의 '고객 미팅'을 바꾸려 한다
  local p="/api/schedules/${ID[고객 미팅]}"
  call A PUT "$p" "$(sched 침입 2027-01-20 2027-01-20 - - "${CAT[A:기본]}")"; code "$1" 'A가 B의 일정을 수정한다' 404
  call A DELETE "$p"; code "$1" 'A가 B의 일정을 삭제한다' 404
  call A PUT "$p/completion" '{"isCompleted":true}'; code "$1" 'A가 B의 일정을 완료 표시한다' 404
  move A "${ID[고객 미팅]}" 2027-01-14 13:00 2027-01-20 13:00 2027-01-14 13:00; code "$1" 'A가 B의 일정을 옮긴다' 404
  call B GET "$p"; is "$1" 'B의 일정이 그대로다' '고객 미팅 2027-01-14 13:00 false' "$(q '[d.title, d.startDate, d.startTime, d.isCompleted].join(" ")')"
}
MINE='팀 회의, 분기 보고서, 치과, 월세 납부'; WITH='팀 회의, 분기 보고서, 고객 미팅, 치과, 월세 납부'
approve() { call "$1" POST "/api/shares/$SHARE/approve" "{\"categoryIds\":[$2]}"; }

# ---------- S-01 ----------
s01() {
scenario S-01 '가입하고 첫 일정을 등록한다'
signup() { call - POST /api/auth/signup "$(person "$@")"; }
signup newbie "$PASSWORD" 박하늘 2000-02-01; code 1 '가입한다' 204
login N newbie; call N GET /api/users/me; is 2 '가입한 정보로 로그인하면 앱을 쓸 수 있다' '박하늘(나)' "$(q d.displayName)"
call N GET /api/categories; is 1 "'기본' 카테고리가 하나 있다" 기본 "$(q 'd.map(c => c.name).join(", ")')"
call N POST /api/categories '{"name":"업무"}'; code 3 "'업무' 카테고리를 추가한다" 204
cats N; is 3 "'업무'를 고를 수 있다" '기본, 업무' "$(q 'd.map(c => c.name).join(", ")')"
call N POST /api/schedules "$(sched 워크숍 2027-01-20 2027-01-21 - - "${CAT[N:업무]}")"; code 4 "'워크숍'을 '업무'로 등록한다" 204
is 4 '목록에 한 건이 보인다' 워크숍 "$(list N)"
is 4 '캘린더의 이틀에 이어진다' 01-20~01-21 "$(days N 워크숍 "$JAN")"
call N GET "/api/occurrences?$JAN"; is 4 "캘린더에 '업무'로 표시된다" 업무 "$(q 'd[0].categoryName')"
call N POST /api/schedules "$(sched 장보기 2027-01-22 2027-01-22 - - -)"; code 5 "카테고리 없이 '장보기'를 등록한다" 204
list N >/dev/null; call N GET /api/schedules; is 5 "'기본' 카테고리로 저장된다" 기본 "$(q 'd.find(s => s.title === t).categoryName' 장보기)"
signup new1 test-12 박하늘 2000-02-01; code '예외 1' '비밀번호 7자' '400 password'
signup new1 "$PASSWORD" '' 2000-02-01; code '예외 1' '이름 없음' '400 name'
signup new1 "$PASSWORD" 박하늘 ''; code '예외 1' '생년월일 없음' '400 birthDate'
signup newbie "$PASSWORD" 다른이 2000-02-01; code '예외 1' '이미 쓰이는 식별자' '409 loginId'
signup new1 "$PASSWORD" "$(long 가 51)" 2000-02-01; code '예외 2' '이름 51자' '400 name'
signup "$(long a 51)" "$PASSWORD" 박하늘 2000-02-01; code '예외 2' '식별자 51자' '400 loginId'
signup 'new 1' "$PASSWORD" 박하늘 2000-02-01; code '예외 2' '식별자에 공백' '400 loginId'
signup Newbie other-5678 박하늘 2000-02-01; code '예외 3' '대소문자만 다른 식별자로 가입한다' 204
call - POST /api/auth/login "{\"loginId\":\"Newbie\",\"password\":\"$PASSWORD\"}"; code '예외 3' '서로 다른 계정이라 원래 비밀번호로 로그인되지 않는다' '400 password'
call N POST /api/categories '{"name":""}'; code '예외 4' '카테고리 이름이 비어 있음' '400 name'
call N POST /api/categories "{\"name\":\"$(long 가 21)\"}"; code '예외 4' '카테고리 이름 21자' '400 name'
call N POST /api/schedules "$(sched '' 2027-01-22 2027-01-22 - - -)"; code '예외 4' '일정 제목이 비어 있음' '400 title'
call N POST /api/schedules "$(sched "$(long 가 101)" 2027-01-22 2027-01-22 - - -)"; code '예외 4' '일정 제목 101자' '400 title'
call - POST /api/auth/login '{"loginId":"newbie","password":"wrong-5678"}'; code '예외 5' '틀린 비밀번호로 로그인되지 않는다' '400 password'
WITH_COOKIE=${COOKIE[N]} call - POST /api/auth/refresh; code '예외 6' '유지 기간 안에는 로그인이 유지된다' 200
BASE=$LATER WITH_COOKIE=${COOKIE[N]} call - POST /api/auth/refresh; code '예외 6' '그 사이에 사용했더라도 7일 뒤에는 다시 로그인해야 한다' 401
call N POST /api/categories '{"name":"업무"}'; code '예외 7' "'업무'를 한 번 더 추가한다" '409 name'
call N POST /api/schedules "$(sched 오류 2027-01-22 2027-01-21 - - -)"; code '예외 8' '종료일자가 시작일자보다 빠름' '400 endDate'
call N POST /api/schedules "$(sched 오류 2027-01-22 2027-01-22 15:00 14:00 -)"; code '예외 8' '종료시간이 시작시간보다 빠름' '400 endTime'
call N POST /api/schedules "$(sched 오류 2027-01-22 2027-01-22 15:00 - -)"; code '예외 8' '시작시간만 입력' '400 endTime'
is '예외 4, 8' '거부된 일정이 저장되지 않았다' '워크숍, 장보기' "$(list N)"
add N '회의 1' 2027-01-25 2027-01-25 10:00 11:00 -; call N POST /api/schedules "$(sched '회의 2' 2027-01-25 2027-01-25 10:30 11:30 -)"
code '예외 9' '시간이 겹치는 일정도 저장된다' 204
WITH_COOKIE=${COOKIE[N]} call - POST /api/auth/logout; code 6 '로그아웃한다' 204
WITH_COOKIE=${COOKIE[N]} call - POST /api/auth/refresh; code 6 '로그아웃한 뒤에는 로그인이 이어지지 않는다' 401
call - GET /api/schedules; code 6 '로그인하지 않으면 목록을 볼 수 없다' 401
call - GET "/api/occurrences?$JAN"; code 6 '로그인하지 않으면 캘린더를 볼 수 없다' 401
}

# ---------- S-02 ----------
s02() {
scenario S-02 '일정을 수정·완료·삭제한다'
base 02
is 1 "'기한 경과'로 거른다" '분기 보고서' "$(list A progress=overdue)"
call A PUT "/api/schedules/${ID[분기 보고서]}/completion" '{"isCompleted":true}'; code 2 "'분기 보고서'를 완료로 표시한다" 204
is 2 "'기한 경과'에서 사라진다" '' "$(list A progress=overdue)"
is 2 "'완료'에 보인다" '분기 보고서' "$(list A progress=completed)"
call A PUT "/api/schedules/${ID[분기 보고서]}/completion" '{"isCompleted":false}'; code 3 '완료 표시를 해제한다' 204
is 3 "다시 '기한 경과'에 보인다" '분기 보고서' "$(list A progress=overdue)"
call A PUT "/api/schedules/${ID[치과]}" "$(dentist 19)"; code 4 "'치과'를 1월 19일로 수정한다" 204
call A GET /api/schedules; is 4 '목록에 1월 19일로 보인다' 2027-01-19 "$(q 'd.find(s => s.title === t).startDate' 치과)"
is 4 '캘린더에 1월 19일로 보인다' '01-19 14:00~15:00' "$(days A 치과 "$JAN")"
call A DELETE "/api/schedules/${ID[치과]}"; code 5 "'치과'를 삭제한다" 204
is 5 '목록에서 사라진다' '팀 회의, 분기 보고서, 월세 납부' "$(list A)"
is 5 '캘린더에서 사라진다' '' "$(days A 치과 "$JAN")"
other '예외 1'
base 02e
must A PUT "/api/schedules/${ID[치과]}" "$(dentist 18 '치과 첫째 창')"; must A PUT "/api/schedules/${ID[치과]}" "$(dentist 20 '치과 둘째 창')"
call A GET "/api/schedules/${ID[치과]}"; is '예외 2' '두 창에서 차례로 저장하면 나중 내용이 남는다' '치과 둘째 창 2027-01-20' "$(q 'd.title + " " + d.startDate')"
must A DELETE "/api/schedules/${ID[치과]}"; call A PUT "/api/schedules/${ID[치과]}" "$(dentist 19)"
code '예외 3' '삭제한 일정을 다른 창에서 저장한다' 404
is '예외 3' '이미 변경된 내용이라고 안내한다' '이미 변경된 내용입니다. 새로 불러왔습니다.' "$(q d.message)"
}

# ---------- S-03 ----------
s03() {
scenario S-03 '반복 일정을 등록하고 관리한다'
base 03
is 1 "'팀 회의'가 4회 보인다" '01-04 10:00~11:00, 01-11 10:00~11:00, 01-18 10:00~11:00, 01-25 10:00~11:00' "$(days A '팀 회의' "$JAN")"
is 1 '목록에는 한 건만 보인다' '팀 회의, 분기 보고서, 치과, 월세 납부' "$(list A)"
meeting() { sched '팀 회의' "$1" "$1" "$2" "$3" "${CAT[A:업무]}" weekly 2027-01-25; }
call A GET "/api/schedules/${ID[팀 회의]}"; is 2 '어느 회차를 열어도 첫 회차의 날짜다' 2027-01-04 "$(q d.startDate)"
call A PUT "/api/schedules/${ID[팀 회의]}" "$(meeting 2027-01-04 11:00 12:00)"; code 2 '시간을 11:00~12:00로 수정한다' 204
is 2 '4회가 모두 바뀐다' '01-04 11:00~12:00, 01-11 11:00~12:00, 01-18 11:00~12:00, 01-25 11:00~12:00' "$(days A '팀 회의' "$JAN")"
rent="$(days A '월세 납부' "$JAN")"; for m in 02-01\&to=2027-02-28 03-01\&to=2027-03-31 04-01\&to=2027-04-30; do rent+=", $(days A '월세 납부' "from=2027-$m")"; done
call A GET '/api/occurrences?from=2027-04-01&to=2027-04-30'; is 3 "1~4월에 '월세 납부'가 말일에 보인다" '01-31, 02-28, 03-31, 04-30' "$rent"
call A DELETE "/api/schedules/${ID[팀 회의]}"; code 4 "'팀 회의'를 삭제한다" 204
is 4 '4회가 모두 사라진다' '' "$(days A '팀 회의' "$JAN")"
base 03e
call A POST /api/schedules "$(sched 출장 2027-01-20 2027-01-22 - - - daily)"; code '예외 1' '3일짜리 일정의 매일 반복' '400 repeatType'
call A POST /api/schedules "$(sched 야간 2027-01-20 2027-01-21 22:00 02:00 - daily 2027-01-22)"; code '예외 2' '22:00~다음 날 02:00의 매일 반복' 204
is '예외 2' '매일 보인다' '01-20~01-21 22:00~02:00, 01-21~01-22 22:00~02:00, 01-22~01-23 22:00~02:00' "$(days A 야간 "$JAN")"
call A POST /api/schedules "$(sched 오류 2027-01-20 2027-01-20 - - - weekly 2027-01-19)"; code '예외 3' '반복 종료일이 시작일자보다 빠름' '400 repeatUntil'
call A PUT "/api/schedules/${ID[팀 회의]}" "$(meeting 2027-01-05 10:00 11:00)"; code '예외 4' "'팀 회의'를 1월 5일로 수정한다" 204
is '예외 4' '1월 5, 12, 19일에 3회 보인다' '01-05 10:00~11:00, 01-12 10:00~11:00, 01-19 10:00~11:00' "$(days A '팀 회의' "$JAN")"
call A GET "/api/schedules/${ID[팀 회의]}"; is '예외 4' '반복 종료일은 그대로다' 2027-01-25 "$(q d.repeatUntil)"
call A PUT "/api/schedules/${ID[월세 납부]}" "$(sched '월세 납부' 2027-02-05 2027-02-05 - - "${CAT[A:개인]}" monthly)"; code '예외 5' "'월세 납부'를 2월 5일로 수정한다" 204
is '예외 5' '매월 5일에 반복한다' '02-05, 03-05' "$(days A '월세 납부' 'from=2027-02-01&to=2027-03-14')"
# 기준일 31일, 2월 28일 시작은 1월 31일에 시작한 반복의 2월 회차를 3월 31일로 옮겨 만든다
add A 말일 2027-01-31 2027-01-31 - - - monthly; ids A; move A "${ID[말일]}" 2027-02-28 - 2027-03-31 - 2027-01-31 -
is '예외 6' '(준비) 기준일 31일, 2월 28일 시작의 매월 반복' '02-28, 03-31' "$(days A 말일 'from=2027-02-20&to=2027-04-01')"
call A PUT "/api/schedules/${ID[말일]}" "$(sched 말일 2027-02-28 2027-02-28 - - "${CAT[A:기본]}" yearly)"; code '예외 6' '매년 반복으로 바꾼다' 204
is '예외 6' '윤년에도 2월 28일에 보인다' 02-28 "$(days A 말일 'from=2028-02-20&to=2028-03-05')"
add A 윤일 2028-02-29 2028-02-29 - - - yearly
is '예외 7' '2028년 2월 29일의 매년 반복이 2029년에는 2월 28일이다' 02-28 "$(days A 윤일 'from=2029-02-20&to=2029-03-05')"
}

# ---------- S-04 ----------
s04() {
scenario S-04 '목록에서 필요한 일정을 찾는다'
base 04
is 1 '시작일자순으로 보인다' '팀 회의, 분기 보고서, 치과, 월세 납부' "$(list A)"
is 2 '기간 1월 13~20일' '팀 회의, 치과' "$(list A 'from=2027-01-13&to=2027-01-20')"
is 3 '기간 1월 12~20일' '팀 회의, 분기 보고서, 치과' "$(list A 'from=2027-01-12&to=2027-01-20')"
is 4 '종료일자로 정렬' '분기 보고서, 치과, 팀 회의, 월세 납부' "$(list A sort=end_date)"
is 5 '진행 상태로 정렬' '분기 보고서, 팀 회의, 치과, 월세 납부' "$(list A sort=progress)"
is 6 '카테고리로 정렬' '월세 납부, 치과, 팀 회의, 분기 보고서' "$(list A sort=category)"
is 7 "'진행 중'과 '시작 전', 기간 1월 13~20일" '팀 회의, 치과' "$(list A 'progress=in_progress&progress=not_started&from=2027-01-13&to=2027-01-20')"
}

# ---------- S-05 ----------
s05() {
scenario S-05 '캘린더에서 일정을 보고 옮긴다'
base 05
is 1 "'분기 보고서'가 10~12일에 이어진다" 01-10~01-12 "$(days A '분기 보고서' "$JAN")"
is 1 "카테고리가 '업무'다" 업무 "$(q 'd.find(o => o.title === t).categoryName' '분기 보고서')"
is 2 '다음 달(2월)로 이동한다' '월세 납부' "$(cal A 'from=2027-02-01&to=2027-02-28')"
is 2 '이전 달(12월)로 이동한다' '' "$(cal A 'from=2026-12-01&to=2026-12-31')"
is 3 "주뷰에 '치과'가 보인다" '01-15 14:00~15:00' "$(days A 치과 'from=2027-01-10&to=2027-01-16')"
is 3 "일뷰에 '치과'가 보인다" '01-15 14:00~15:00' "$(days A 치과 'from=2027-01-15&to=2027-01-15')"
# 11일을 잡아 15일에 놓으면 4일 뒤이므로 새 시작은 14일이다
move A "${ID[분기 보고서]}" 2027-01-10 - 2027-01-14 - 2027-01-10 -; code 4 "'분기 보고서'를 4일 뒤로 옮긴다" 204
is 4 '1월 14~16일로 바뀐다' 01-14~01-16 "$(days A '분기 보고서' "$JAN")"
move A "${ID[팀 회의]}" 2027-01-18 10:00 2027-01-20 10:00 2027-01-04 10:00; code 6 "'팀 회의'의 18일 회차를 20일로 옮긴다" 204
is 6 '모든 회차가 수요일로 바뀌고 4회가 유지된다' '01-06 10:00~11:00, 01-13 10:00~11:00, 01-20 10:00~11:00, 01-27 10:00~11:00' "$(days A '팀 회의' "$JAN")"
move A "${ID[치과]}" 2027-01-15 14:00 2027-01-14 16:00 2027-01-15 14:00; code 7 "'치과'를 1월 14일 16:00으로 옮긴다" 204
is 7 '1월 14일 16:00~17:00으로 바뀐다' '01-14 16:00~17:00' "$(days A 치과 "$JAN")"
base 05e
add A 정산 2027-01-20 2027-01-20 - - - monthly; add A 출장 2027-01-19 2027-01-21 10:00 15:00 -; ids A
move A "${ID[정산]}" 2027-02-20 - 2027-03-05 - 2027-01-20 -; code '예외 1' '매월 반복의 2월 20일 회차를 3월 5일로 옮긴다' 204
is '예외 1' '2월 5일에 시작해 매월 5일에 반복한다' '02-05, 03-05' "$(days A 정산 'from=2027-02-01&to=2027-03-14')"
is '예외 1' '1월에는 보이지 않는다' '' "$(days A 정산 "$JAN")"
move A "${ID[분기 보고서]}" 2027-01-10 - 2027-01-14 09:00 2027-01-10 -; code '예외 2' '종일 일정에 시간을 넣어 옮길 수 없다' 400
move A "${ID[분기 보고서]}" 2027-01-10 - 2027-01-14 - 2027-01-10 -
is '예외 2' '날짜만 바뀌고 종일이 유지된다' 01-14~01-16 "$(days A '분기 보고서' "$JAN")"
move A "${ID[출장]}" 2027-01-19 10:00 2027-01-20 10:00 2027-01-19 10:00; code '예외 3' '24시간 이상인 일정을 하루 뒤로 옮긴다' 204
is '예외 3' '시간은 그대로다' '01-20~01-22 10:00~15:00' "$(days A 출장 "$JAN")"
must A PUT "/api/schedules/${ID[치과]}" "$(dentist 19)"
move A "${ID[치과]}" 2027-01-15 14:00 2027-01-14 16:00 2027-01-15 14:00; code '예외 5' '다른 창에서 바뀐 일정을 옛 화면에서 옮긴다' 409
is '예외 5' '옮겨지지 않고 1월 19일로 보인다' '01-19 14:00~15:00' "$(days A 치과 "$JAN")"
share A B "${CAT[B:업무]}"; is '예외 6' '(준비) 공유받은 일정이 보인다' '01-14 13:00~14:00' "$(days A '고객 미팅' "$JAN")"
move A "${ID[고객 미팅]}" 2027-01-14 13:00 2027-01-20 13:00 2027-01-14 13:00; code '예외 6' '공유받은 일정을 옮긴다' 404
is '예외 6' '옮겨지지 않는다' '01-14 13:00~14:00' "$(days B '고객 미팅' "$JAN")"
}

# ---------- S-06 ----------
s06() {
scenario S-06 '공유를 요청하고 승인받아 조회한다'
base 06
ask A B; code 1 'A가 B에게 공유를 요청한다' 204
is 1 "'요청됨' 상태가 된다" '김민수(32) requested' "$(sent A)"
is 1 'B의 일정은 아직 보이지 않는다' "$MINE" "$(list A)"
call B GET /api/shares; is 2 '받은 요청에 요청자와 메시지가 보인다' '이서연(29) 프로젝트 일정을 맞추려고 합니다.' "$(q 'd.received[0].displayName + " " + d.received[0].message')"
call B POST "/api/shares/$(q 'd.received[0].id')/approve" "{\"categoryIds\":[${CAT[B:업무]}]}"; code 3 "'업무'를 골라 승인한다" 204
is 3 "'공유중' 상태가 된다" '김민수(32) active' "$(sent A)"
is 4 "목록에 '고객 미팅'만 추가된다" "$WITH" "$(list A)"
is 4 '소유자가 표시되고 자신의 일정과 구분된다' '김민수(32) false' "$(q 'd.filter(s => s.title === t).map(s => s.ownerDisplayName + " " + s.isMine).join()' '고객 미팅')"
is 4 "캘린더에 '고객 미팅'만 추가된다" '고객 미팅, 분기 보고서, 월세 납부, 치과, 팀 회의' "$(cal A)"
call B POST /api/schedules "$(sched '제안 발표' 2027-01-21 2027-01-21 - - "${CAT[B:업무]}")"; code 5 "B가 '제안 발표'를 추가한다" 204
is 6 "A에게 '제안 발표'도 보인다" 01-21 "$(days A '제안 발표' "$JAN")"
is '단방향' 'A의 일정은 B에게 보이지 않는다' '고객 미팅, 가족 여행, 병원, 제안 발표' "$(list B)"
base 06e
bad() { call A POST /api/shares "{\"loginId\":\"$1\",\"message\":\"$2\"}"; }
bad nobody 요청; code '예외 1' '없는 식별자' '400 loginId'
bad MINSU06e 요청; code '예외 1' '대소문자가 다른 식별자' '400 loginId'
bad seoyeon06e 요청; code '예외 1' '자신의 식별자' '400 loginId'
bad minsu06e ''; code '예외 2' '메시지가 비어 있음' '400 message'
bad minsu06e "$(long 가 201)"; code '예외 2' '메시지 201자' '400 message'
is '예외 1, 2' '저장된 요청이 없다' '' "$(sent A)"
bad minsu06e "$(long 가 200)"; code '예외 2' '메시지 200자는 요청된다' 204
ask A B; code '예외 3' '응답 전에 다시 요청한다' '409 loginId'
SHARE=$(top B received)
approve B ''; code '예외 4' '카테고리를 고르지 않고 승인한다' '400 categoryIds'
approve B "${CAT[B:기본]}"; code '예외 4' "'기본'을 골라 승인한다" 404
join C "jiho06e" 최지호 1990-05-05; cats C
approve C "${CAT[C:기본]}"; code '예외 6' 'B가 아닌 사용자가 자신의 카테고리로 승인한다' 404
approve A "${CAT[B:업무]}"; code '예외 6' '요청한 A가 직접 승인한다' 404
is '예외 4, 6' "'요청됨' 그대로다" '김민수(32) requested' "$(sent A)"
approve B "${CAT[B:업무]}"; ask A B; code '예외 3' '공유 중에 다시 요청한다' '409 loginId'
other '예외 7'
ask A C; SHARE=$(top C received); approve C "${CAT[C:기본]}"; code '예외 5' "'기본'만 있는 사용자는 승인할 수 없다" 404
must C POST /api/categories '{"name":"업무"}'; cats C; approve C "${CAT[C:업무]}"; code '예외 5' '카테고리를 추가하면 승인할 수 있다' 204
# 이름과 나이가 같은 두 소유자
base 06n; join P sujin1 박수진 1990-05-05; join Q sujin2 박수진 1990-08-08
for u in P Q; do must $u POST /api/categories '{"name":"업무"}'; cats $u; add $u "일정 $u" 2027-01-20 2027-01-20 - - "${CAT[$u:업무]}"; share A $u "${CAT[$u:업무]}"; done
owners() { call A GET /api/schedules; q 'd.filter(s => !s.isMine).map(s => s.ownerDisplayName).join(", ")'; }
is '예외 8' '이름과 나이가 같은 두 소유자에 식별자가 표시된다' '박수진(36) sujin1, 박수진(36) sujin2' "$(owners)"
must P POST "/api/shares/$(top P received)/stop"
is '예외 8' '한 명과의 공유가 끝나도 그대로다' '박수진(36) sujin2' "$(owners)"
join R minsu2 김민수 1994-03-15; must A GET /api/shares; share A B "${CAT[B:업무]}"
call A GET /api/schedules; is '예외 9' '관계없는 가입자와 이름과 나이가 같으면 식별자 없이 표시된다' '김민수(32)' "$(q 'd.find(s => s.title === t).ownerDisplayName' '고객 미팅')"
}

# ---------- S-07 ----------
s07() {
scenario S-07 '요청이 거절되거나 요청을 취소한다'
base 07
ask A B; code 1 'A가 B에게 공유를 요청한다' 204
is 1 "'요청됨' 상태가 된다" '김민수(32) requested' "$(sent A)"
call B POST "/api/shares/$(top B received)/reject"; code 2 'B가 거절한다' 204
is 2 'A에게 B의 일정이 보이지 않는다' "$MINE" "$(list A)"
is 3 "상대와 '거절됨'이 보인다" '김민수(32) rejected' "$(sent A)"
ask A B '일정 조율이 필요합니다.'; code 4 '메시지를 고쳐 다시 요청한다' 204
is 4 '새 요청이 거절된 요청보다 위에 보인다' '김민수(32) requested, 김민수(32) rejected' "$(sent A)"
SHARE=$(top A sent); call A POST "/api/shares/$SHARE/cancel"; code 6 'A가 요청을 취소한다' 204
is 6 "'취소됨' 상태가 된다" '김민수(32) canceled, 김민수(32) rejected' "$(sent A)"
approve B "${CAT[B:업무]}"; code 6 'B는 취소된 요청을 승인할 수 없다' 409
ask A B; code 7 '취소한 상대에게 다시 요청할 수 없다' '409 loginId'
is 7 '이유를 안내한다' '요청을 취소한 상대에게는 다시 요청할 수 없습니다.' "$(q d.fields.loginId)"
base 07e; share A B "${CAT[B:업무]}"
call A POST "/api/shares/$SHARE/cancel"; code 예외 '이미 승인된 요청은 취소할 수 없다' 409
is 예외 "'공유중' 그대로다" '김민수(32) active' "$(sent A)"
}

# ---------- S-08 ----------
s08() {
scenario S-08 '자신과 상대의 일정을 골라 본다'
base 08; share A B "${CAT[B:업무]}"
must A GET /api/filter-options; UA=$(q 'd[0].userId'); UB=$(q 'd[1].userId')
is '시작 조건' '필터에 자신과 공유받은 카테고리만 나온다' '이서연(나): 기본, 개인, 업무 / 김민수(32): 업무' "$(q 'd.map(u => u.displayName + ": " + u.categories.map(c => c.name).join(", ")).join(" / ")')"
pick() { # <단계> <내용> <쿼리> <목록>
  is "$1" "$2 (목록)" "$4" "$(list A "$3")"
  is "$1" "$2 (1월 캘린더도 같은 일정)" "$(tr ',' '\n' <<<"$4" | sed 's/^ //' | sort | paste -sd, | sed 's/,/, /g')" "$(cal A "$JAN${3:+&$3}")"
}
pick 1 '아무것도 고르지 않음' '' "$WITH"
pick 2 '사용자 A' "userIds=$UA" "$MINE"
pick 3 '사용자 B' "userIds=$UB" '고객 미팅'
pick 4 '사용자 A, A의 업무' "userIds=$UA&categoryIds=${CAT[A:업무]}" '팀 회의, 분기 보고서'
pick 5 'A의 업무' "categoryIds=${CAT[A:업무]}" '팀 회의, 분기 보고서, 고객 미팅'
pick 6 '사용자 B, A의 업무' "userIds=$UB&categoryIds=${CAT[A:업무]}" '팀 회의, 분기 보고서, 고객 미팅'
}

# ---------- S-09 ----------
s09() {
scenario S-09 '공유 중에 카테고리를 바꾼다'
base 09; share A B "${CAT[B:업무]}"
shown() { call A GET /api/schedules; q 'd.filter(s => !s.isMine).map(s => s.title + "(" + s.categoryName + ")").join(", ")'; }
setcats() { call B PUT "/api/shares/$SHARE/categories" "{\"categoryIds\":[$1]}"; }
setcats "${CAT[B:개인]}"; code 1 "공유 카테고리를 '개인'으로 바꾼다" 204
is 1 "'고객 미팅'이 사라지고 '가족 여행'이 보인다" '가족 여행(개인)' "$(shown)"
call B PUT "/api/categories/${CAT[B:개인]}" '{"name":"가족"}'; code 2 "'개인'의 이름을 '가족'으로 바꾼다" 204
is 2 'A에게 바뀐 이름으로 계속 보인다' '가족 여행(가족)' "$(shown)"
call B DELETE "/api/categories/${CAT[B:개인]}"; code 3 "'가족' 카테고리를 삭제한다" 204
call B GET /api/schedules; is 3 "'가족 여행'이 B의 '기본'으로 옮겨진다" 기본 "$(q 'd.find(s => s.title === t).categoryName' '가족 여행')"
is 3 'A에게 보이지 않는다' '' "$(shown)"
is 3 "공유는 '공유중'으로 남는다" '김민수(32) active' "$(sent A)"
setcats "${CAT[B:업무]}"; code 4 "공유 카테고리로 '업무'를 고른다" 204
is 4 "'고객 미팅'이 다시 보인다" '고객 미팅(업무)' "$(shown)"
setcats ''; code '예외 1' '공유 카테고리를 모두 해제한다' '400 categoryIds'
setcats "${CAT[B:기본]}"; code '예외 1' "'기본'을 고른다" 404
is '예외 1' '공유 카테고리가 그대로다' '고객 미팅(업무)' "$(shown)"
call B PUT "/api/categories/${CAT[B:기본]}" '{"name":"일반"}'; code '예외 2' "'기본'의 이름을 바꾼다" 404
call B DELETE "/api/categories/${CAT[B:기본]}"; code '예외 2' "'기본'을 삭제한다" 404
must B POST /api/categories '{"name":"취미"}'; cats B
call B PUT "/api/categories/${CAT[B:취미]}" '{"name":"업무"}'; code '예외 3' '이미 있는 이름으로 바꾼다' '409 name'
call B GET /api/categories; is '예외 2, 3' '카테고리가 그대로다' '기본, 업무, 취미' "$(q 'd.map(c => c.name).join(", ")')"
}

# ---------- S-10 ----------
s10() {
scenario S-10 '공유를 끝내고 다시 요청한다'
base 10; share A B "${CAT[B:업무]}"
call B POST "/api/shares/$SHARE/stop"; code 1 'B가 공유를 중지한다' 204
is 1 "'고객 미팅'이 보이지 않는다" "$MINE" "$(list A)"
is 1 "보낸 요청이 '중지됨'이다" '김민수(32) stopped' "$(sent A)"
ask A B; code 2 'A가 다시 요청한다' 204
is 2 "새 요청이 '요청됨'이다" '김민수(32) requested, 김민수(32) stopped' "$(sent A)"
SHARE=$(top B received); approve B "${CAT[B:업무]}"; code 3 "B가 '업무'로 승인한다" 204
is 3 "'고객 미팅'이 다시 보인다" "$WITH" "$(list A)"
call A POST "/api/shares/$SHARE/unsubscribe"; code 4 'A가 구독을 해지한다' 204
is 4 "'해지됨' 상태가 된다" '김민수(32) unsubscribed, 김민수(32) stopped' "$(sent A)"
is 4 'B의 일정이 보이지 않는다' "$MINE" "$(list A)"
ask A B; code 4 '다시 요청할 수 있다' 204
}

# ---------- 실행 ----------
ALL=(01 02 03 04 05 06 07 08 09 10)
ROOT=$TMP
for n in "${ALL[@]}"; do
  mkdir "$ROOT/$n"
  # 시나리오마다 사용자가 달라 서로 영향을 주지 않으므로 동시에 실행한다
  ( trap - EXIT; TMP="$ROOT/$n"; "s$n"; finish ) &
  JOBS+=($!)
done
wait "${JOBS[@]}"
for n in "${ALL[@]}"; do
  [ -s "$ROOT/$n/count" ] || die "S-$n이 끝까지 실행되지 않았습니다"
  read -r p f <"$ROOT/$n/count"; PASS=$((PASS + p)); FAIL=$((FAIL + f))
done
gather() { for n in "${ALL[@]}"; do cat "$ROOT/$n/$1"; [ "$1" = summary ] && echo; done; }

# ---------- 결과 파일 ----------
{
  echo '# 사용자 시나리오 백엔드 API 테스트 결과'
  echo
  echo '> `test/backend/scenario-test.sh`가 만든 파일이다. 직접 고치지 않는다. 다시 실행하면 덮어쓴다.'
  echo
  echo "- **결과: 확인 $((PASS + FAIL))건 중 통과 ${PASS}건, 실패 ${FAIL}건**"
  echo "- 실행 시각: $(date '+%Y-%m-%d %H:%M'), 걸린 시간: ${SECONDS}초"
  echo "- 코드: \`$(git -C "$DIR" rev-parse --short HEAD)\`$([ -n "$(git -C "$DIR" status --porcelain -- ../../backend)" ] && echo ' + 커밋하지 않은 변경')"
  echo "- 기준: [사용자 시나리오](../../docs/3-user-scenario.md) $(sed -n 's/^\*\*현재 버전: \([0-9.]*\)\*\*.*/v\1/p' "$DIR/../../docs/3-user-scenario.md")"
  echo '- 환경: 백엔드 코드를 테스트 DB로 실행하고, 서버의 현재 시각을 시나리오 1장의 2027-01-13 10:00(한국)으로 고정했다. 요청은 모두 `curl`로 보냈다'
  echo '- 시나리오마다 새로 가입한 A(이서연)와 B(김민수)로 1장의 예시 데이터를 만들어 시작한다. 식별자 뒤에는 시나리오 번호를 붙였다'
  echo; echo '## 요약'; echo; echo '| ID | 시나리오 | 통과 | 실패 |'; echo '|---|---|---|---|'; gather summary
  echo; echo '## 실패한 항목'; echo; [ "$FAIL" -gt 0 ] && gather failures || echo '없음'
  echo; echo '## 확인하지 않은 항목'; echo
  echo '화면에서만 확인할 수 있어 프론트엔드 단계(FE-10)에서 확인한다.'; echo
  echo '- S-05 5단계와 예외 4: 반복 일정을 옮기기 전의 안내와 돌아가기'
  echo '- S-07 5단계: 요청을 취소하기 전의 안내'
  echo '- S-01, 05, 06의 카테고리 글자와 색 표시. API가 주는 카테고리와 소유자 값만 확인했다'
  echo '- S-03 예외 8: 한 회차만 바꾸는 API가 없다'
  echo '- S-11: 모바일 화면'
  echo; echo '## 상세 결과'; echo
  echo '"기대"와 "실제"의 숫자는 HTTP 상태 코드이고, 뒤의 이름은 오류 문구가 붙은 입력 필드다. 빈칸은 해당하는 것이 없다는 뜻이다.'
  gather detail
} >"$RESULT"
echo "통과 $PASS, 실패 $FAIL → $RESULT"
[ "$FAIL" -eq 0 ]
