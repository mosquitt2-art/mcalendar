import { useState } from 'react';
import { request, withQuery } from '../api.js';
import { useLoad } from '../useLoad.js';
import { useSave } from '../useSave.js';
import { formatPeriod, formatTimes, today } from '../dates.js';
import { PROGRESS_LABELS, REPEAT_LABELS, SAVE_FAILED, SORT_LABELS, categoryLabel, ownName } from '../labels.js';
import Field from '../components/Field.jsx';
import FilterPanel, { FilterButton } from '../components/FilterPanel.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import ScheduleDialog from '../dialogs/ScheduleDialog.jsx';
import { t } from '../i18n.js';

// 연도를 입력하는 중의 0002-.. 로는 조회하지 않는다
const complete = (date) => (date >= '1000' ? date : '');

export default function SchedulesPage({ filter, onFilterChange }) {
  const [own, setOwn] = useState({ progress: [], from: '', to: '' });
  const [sort, setSort] = useState('start_date');
  const [dialog, setDialog] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [toggled, setToggled] = useState(null);

  const all = { ...filter, ...own };
  const { data, error, reload } = useLoad(withQuery('/api/schedules', {
    ...all, from: complete(own.from), to: complete(own.to), sort,
  }));

  const changeFilter = ({ userIds, categoryIds, ...rest }) => {
    onFilterChange({ userIds, categoryIds });
    setOwn(rest);
  };
  const stale = (message) => {
    setDialog(null);
    setNotice(message);
    reload();
  };
  const { saving, error: saveError, save } = useSave(stale);
  const open = (next) => {
    setNotice('');
    setDialog(next);
  };
  const toggle = (id, isCompleted) => {
    if (saving) return;
    setNotice('');
    save(async () => {
      setToggled({ data, id, isCompleted });
      try {
        await request('PUT', `/api/schedules/${id}/completion`, { isCompleted });
      } catch (e) {
        setToggled(null);
        throw e;
      }
      reload();
    });
  };

  const filtered = Object.values(all).some((value) => value.length > 0);
  let content;
  if (error?.fields) {
    content = Object.values(error.fields).map((message) => <p key={message} className="status">{message}</p>);
  } else if (!data) {
    content = <LoadStatus error={error} onRetry={reload} />;
  } else if (data.length === 0) {
    content = <p className="status">{filtered ? t('조건에 맞는 일정이 없습니다.') : t('일정이 없습니다.')}</p>;
  } else {
    content = (
      <table className="list-table">
        <thead>
          <tr>
            {[t('완료'), t('제목'), t('기간'), t('시간'), t('반복'), t('카테고리'), t('소유자'), t('상태')].map((name) => (
              <th key={name} scope="col">{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((s) => (
            <tr key={s.id}>
              <td className="list-done">
                {s.isMine && (
                  <label className="check">
                    <input
                      type="checkbox"
                      aria-label={t('{title} 완료', { title: s.title })}
                      checked={toggled?.data === data && toggled.id === s.id ? toggled.isCompleted : s.isCompleted}
                      onChange={(e) => toggle(s.id, e.target.checked)}
                    />
                  </label>
                )}
              </td>
              <td className={s.isCompleted ? 'list-title list-completed' : 'list-title'}>
                <button type="button" className="link-button" onClick={() => open({ scheduleId: s.id })}>
                  {s.title}
                </button>
              </td>
              <td className="list-date">{formatPeriod(s.startDate, s.lastEndDate)}</td>
              <td className="list-date">{formatTimes(s.startTime, s.endTime)}</td>
              <td className={s.repeatType === 'none' ? 'list-repeat list-none' : 'list-repeat'}>
                {s.repeatType === 'none' ? '-' : REPEAT_LABELS[s.repeatType]}
              </td>
              <td className="list-category"><span>{categoryLabel(s.categoryName)}</span></td>
              <td className={s.isMine ? 'list-owner' : 'list-owner list-shared'}><span>{s.isMine ? ownName(s.ownerDisplayName) : s.ownerDisplayName}</span></td>
              <td className={`list-progress list-${s.progress}`}>{PROGRESS_LABELS[s.progress]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <div className="with-filter">
      <FilterPanel
        filter={all}
        onFilterChange={changeFilter}
        errors={error?.fields}
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
      />
      <div className="list-content">
        <div className="toolbar list-toolbar">
          <FilterButton filter={all} onClick={() => setFilterOpen(true)} />
          <div className="list-sort">
            <Field label={t('정렬')} as="select" value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.entries(SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Field>
          </div>
          <button type="button" className="primary list-add" onClick={() => open({ date: today() })}>{t('일정 등록')}</button>
        </div>
        {saveError && <p className="save-error" role="alert">{SAVE_FAILED}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {content}
      </div>
      {dialog && (
        <ScheduleDialog
          {...dialog}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            reload();
          }}
          onStale={stale}
        />
      )}
    </div>
  );
}
