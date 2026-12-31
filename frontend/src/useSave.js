import { useEffect, useRef, useState } from 'react';
import { isStale } from './api.js';

export function useSave(onStale) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState();
  // state는 다음 렌더링에야 바뀌어 연속 클릭을 막지 못한다
  const busy = useRef(false);
  const formRef = useRef(null);

  useEffect(() => {
    if (error?.fields) formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
  }, [error]);

  const save = async (action) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      if (onStale && isStale(e)) onStale(e.message);
      else setError(e);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return { saving, error, save, formRef };
}
