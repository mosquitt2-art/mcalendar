import { useState } from 'react';
import { request } from '../api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import ShareCategoriesDialog from '../dialogs/ShareCategoriesDialog.jsx';
import ShareRequestDialog from '../dialogs/ShareRequestDialog.jsx';
import { SHARE_STATUS_LABELS } from '../labels.js';
import { useLoad } from '../useLoad.js';

// W-10 문구
const CONFIRMS = {
  reject: (name) => ({ title: `${name}의 요청을 거절할까요?`, message: '상대는 다시 요청할 수 있습니다.', actionLabel: '거절' }),
  cancel: (name) => ({ title: '공유 요청을 취소할까요?', message: `취소하면 ${name}에게 다시 요청할 수 없습니다.`, actionLabel: '요청 취소' }),
  stop: (name) => ({ title: `${name}에게 공유를 중지할까요?`, message: '상대는 내 일정을 더 볼 수 없습니다. 다시 공유하려면 상대가 요청해야 합니다.', actionLabel: '공유 중지' }),
  unsubscribe: (name) => ({ title: `${name}의 일정 구독을 해지할까요?`, message: '상대의 일정이 보이지 않습니다. 다시 보려면 새로 요청해야 합니다.', actionLabel: '구독 해지' }),
};

function ShareTable({ shares, actions }) {
  return (
    <table className="share-table">
      <thead>
        <tr>
          <th scope="col">상대</th>
          <th scope="col">메시지</th>
          <th scope="col">상태</th>
          <th scope="col">공유 카테고리</th>
          <td />
        </tr>
      </thead>
      <tbody>
        {shares.map((share) => (
          <tr key={share.id}>
            <td className="share-name"><span>{share.displayName}</span></td>
            <td className="share-message">{share.message}</td>
            <td className={`share-status share-status-${share.status}`}>{SHARE_STATUS_LABELS[share.status]}</td>
            {share.status === 'active' ? (
              <td className="share-categories share-active">
                <span className="share-categories-label">공유 카테고리: </span>
                <span>{share.sharedCategories.map((c) => c.name).join(', ') || '없음'}</span>
              </td>
            ) : <td className="share-categories share-inactive">-</td>}
            <td className="share-actions">{actions(share)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SharesPage() {
  const { data, error, reload } = useLoad('/api/shares');
  const [dialog, setDialog] = useState(null); // { type: 'request' } | { type: 'categories', share }
  const [confirm, setConfirm] = useState(null); // { share, action }
  const [notice, setNotice] = useState('');

  const close = () => { setDialog(null); setConfirm(null); };
  const saved = () => { close(); reload(); };
  const stale = (message) => { setNotice(message); saved(); };
  const openDialog = (next) => { setNotice(''); setDialog(next); };
  const button = (label, onClick) => <button type="button" onClick={onClick}>{label}</button>;
  const confirmButton = (label, share, action) =>
    button(label, () => { setNotice(''); setConfirm({ share, action }); });

  const receivedActions = (share) => {
    if (share.status === 'requested') {
      return <>{button('승인', () => openDialog({ type: 'categories', share }))}{confirmButton('거절', share, 'reject')}</>;
    }
    if (share.status === 'active') {
      return <>{button('카테고리 변경', () => openDialog({ type: 'categories', share }))}{confirmButton('공유 중지', share, 'stop')}</>;
    }
    return null;
  };
  const sentActions = (share) => {
    if (share.status === 'requested') return confirmButton('요청 취소', share, 'cancel');
    if (share.status === 'active') return confirmButton('구독 해지', share, 'unsubscribe');
    return null;
  };

  return (
    <>
      <div className="share-header">
        <h1>공유</h1>
        <button type="button" className="primary" onClick={() => openDialog({ type: 'request' })}>공유 요청</button>
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}

      {!data ? <LoadStatus error={error} onRetry={reload} /> : (
        <>
          <h2 className="share-group">받은 요청</h2>
          {data.received.length
            ? <ShareTable shares={data.received} actions={receivedActions} />
            : <p className="share-empty">받은 요청이 없습니다.</p>}
          <h2 className="share-group">보낸 요청</h2>
          {data.sent.length
            ? <ShareTable shares={data.sent} actions={sentActions} />
            : <p className="share-empty">보낸 요청이 없습니다.</p>}
        </>
      )}

      {dialog?.type === 'request' && <ShareRequestDialog onClose={close} onSaved={saved} />}
      {dialog?.type === 'categories' && (
        <ShareCategoriesDialog share={dialog.share} onClose={close} onSaved={saved} onStale={stale} />
      )}
      {confirm && (
        <ConfirmDialog
          {...CONFIRMS[confirm.action](confirm.share.displayName)}
          onConfirm={async () => {
            await request('POST', `/api/shares/${confirm.share.id}/${confirm.action}`);
            saved();
          }}
          onClose={close}
          onStale={stale}
        />
      )}
    </>
  );
}
