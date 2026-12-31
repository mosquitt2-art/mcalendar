// bind를 써야 콘솔에 log.js가 아닌 호출한 위치가 찍힌다
export const createLog = (enabled) => (enabled ? console.info.bind(console, '[mcalendar]') : () => {});

// Node에는 import.meta.env가 없다
export const log = createLog(import.meta.env?.DEV);
