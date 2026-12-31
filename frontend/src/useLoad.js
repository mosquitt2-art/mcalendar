import { useCallback, useEffect, useState } from 'react';
import { request } from './api.js';

// url이 null이면 부르지 않는다. data와 error가 둘 다 없으면 불러오는 중이다
export function useLoad(url) {
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ignore = false;
    if (url !== null) {
      request('GET', url).then(
        (data) => ignore || setState({ url, data }),
        (error) => ignore || setState({ url, error }),
      );
    }
    return () => { ignore = true; };
  }, [url, attempt]);
  const reload = useCallback(() => {
    setState((s) => (s.error ? {} : s));
    setAttempt((n) => n + 1);
  }, []);
  const { data, error } = state.url === url ? state : {};
  return { data, error, reload };
}
