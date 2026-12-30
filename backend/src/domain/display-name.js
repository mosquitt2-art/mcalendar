/** 만 나이. 2월 29일생은 평년에 3월 1일부터 는다 */
export function ageOn(birthDate, today) {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

export const ownDisplayName = (name) => `${name}(나)`;

/** 다른 사용자의 표시 이름(A-15). @returns {Map<number, string>} */
export function displayNames(users, today) {
  const people = new Map(users.map((u) => [u.id, u]));
  const labels = new Map([...people].map(([id, u]) => [id, `${u.name}(${ageOn(u.birthDate, today)})`]));
  const counts = new Map();
  for (const label of labels.values()) counts.set(label, (counts.get(label) ?? 0) + 1);
  return new Map([...labels].map(([id, label]) =>
    [id, counts.get(label) > 1 ? `${label} ${people.get(id).loginId}` : label]));
}
