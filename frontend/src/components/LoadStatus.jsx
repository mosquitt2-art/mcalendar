export default function LoadStatus({ error, onRetry }) {
  return (
    <div className={error ? 'status status-failed' : 'status'} role="status">
      <p>{error ? '불러오지 못했습니다.' : '불러오는 중입니다.'}</p>
      {error && <button type="button" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}
