import { useEffect, useState } from 'react';
import { request } from '../api.js';
import { useLoad } from '../useLoad.js';
import { useSave } from '../useSave.js';
import { formatFullPeriod } from '../dates.js';
import { PROGRESS_LABELS, REPEAT_LABELS, categoryLabel } from '../labels.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Dialog from '../components/Dialog.jsx';
import Field from '../components/Field.jsx';
import LoadStatus from '../components/LoadStatus.jsx';
import { t } from '../i18n.js';

const noSubmit = (e) => e?.preventDefault();

/** scheduleId가 없으면 등록이며 date를 시작·종료일자에 채운다. */
export default function ScheduleDialog({ scheduleId, date, onClose, onSaved, onStale }) {
  const categories = useLoad('/api/categories');
  const detail = useLoad(scheduleId ? `/api/schedules/${scheduleId}` : null);
  const schedule = detail.data;

  useEffect(() => {
    if (detail.error?.status === 404) onStale(detail.error.message);
  }, [detail.error, onStale]);

  if (schedule?.isMine === false) return <ScheduleView schedule={schedule} onClose={onClose} />;

  if (!categories.data || (scheduleId && !schedule)) {
    return (
      <Dialog title={scheduleId ? t('일정') : t('일정 등록')} onClose={onClose} onSubmit={noSubmit}>
        <LoadStatus
          error={detail.error ?? categories.error}
          onRetry={() => {
            categories.reload();
            detail.reload();
          }}
        />
      </Dialog>
    );
  }

  return (
    <ScheduleForm
      schedule={schedule}
      date={date}
      categories={categories.data}
      onClose={onClose}
      onSaved={onSaved}
      onStale={onStale}
    />
  );
}

function ScheduleForm({ schedule, date, categories, onClose, onSaved, onStale }) {
  const [values, setValues] = useState(() => ({
    title: schedule?.title ?? '',
    startDate: schedule?.startDate ?? date,
    startTime: schedule?.startTime ?? '',
    endDate: schedule?.endDate ?? date,
    endTime: schedule?.endTime ?? '',
    categoryId: schedule?.categoryId ?? categories.find((c) => c.isDefault).id,
    repeatType: schedule?.repeatType ?? 'none',
    repeatUntil: schedule?.repeatUntil ?? '',
    isCompleted: schedule?.isCompleted ?? false,
  }));
  const [confirming, setConfirming] = useState(false);
  const { saving, error, save, formRef } = useSave(onStale);
  // 반복 안내와 삭제 문구는 입력값이 아니라 저장된 값으로 정한다
  const repeating = schedule && schedule.repeatType !== 'none';
  const url = schedule && `/api/schedules/${schedule.id}`;

  const field = (name) => ({
    name,
    value: values[name],
    error: error?.fields?.[name],
    onChange: (e) => setValues({ ...values, [name]: e.target.value }),
  });

  const submit = (event) => {
    event?.preventDefault();
    save(async () => {
      // 일부만 입력한 날짜·시간은 ''로 와서 종일로 저장될 수 있다
      const bad = [...formRef.current.elements].find((el) => el.validity?.badInput);
      if (bad) throw { status: 400, fields: { [bad.name]: t('형식이 올바르지 않습니다.') } };
      const { isCompleted, ...input } = values;
      const body = {
        ...input,
        startDate: input.startDate || null,
        startTime: input.startTime || null,
        endDate: input.endDate || null,
        endTime: input.endTime || null,
        categoryId: Number(input.categoryId),
        repeatUntil: input.repeatType === 'none' ? null : input.repeatUntil || null,
      };
      if (schedule) await request('PUT', url, { ...body, isCompleted });
      else await request('POST', '/api/schedules', body);
      onSaved();
    });
  };

  return (
    <>
      <Dialog
        title={schedule ? t('일정 수정') : t('일정 등록')}
        className="schedule-dialog"
        onClose={onClose}
        onSubmit={submit}
        saving={saving}
        error={error}
        formRef={formRef}
        actions={(
          <>
            {schedule && (
              <button type="button" className="danger" disabled={saving} onClick={() => setConfirming(true)}>
                {t('삭제')}
              </button>
            )}
            <button type="submit" className="primary" disabled={saving}>{t('저장')}</button>
          </>
        )}
      >
        {repeating && <p>{t('반복 일정입니다. 수정과 삭제는 모든 회차에 적용됩니다.')}</p>}
        <Field label={t('제목')} {...field('title')} />
        <div className="schedule-row">
          <Field label={t('시작')} type="date" {...field('startDate')} />
          <Field label={t('시작시간')} labelHidden type="time" {...field('startTime')} />
        </div>
        <div className="schedule-row">
          <Field label={t('종료')} type="date" {...field('endDate')} />
          <Field label={t('종료시간')} labelHidden type="time" {...field('endTime')} />
        </div>
        <p className="help schedule-help">{t('시간을 비우면 종일 일정입니다.')}</p>
        <Field label={t('카테고리')} as="select" {...field('categoryId')}>
          {categories.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c.name)}</option>)}
        </Field>
        <Field label={t('반복')} as="select" {...field('repeatType')}>
          {Object.entries(REPEAT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Field>
        {values.repeatType !== 'none' && (
          <Field label={t('반복 종료일')} type="date" help={t('비우면 계속 반복합니다.')} {...field('repeatUntil')} />
        )}
        {schedule && (
          <label className="check schedule-done">
            <input
              type="checkbox"
              checked={values.isCompleted}
              onChange={(e) => setValues({ ...values, isCompleted: e.target.checked })}
            />
            {t('완료')}
          </label>
        )}
      </Dialog>
      {confirming && (
        <ConfirmDialog
          title={t("'{title}' 일정을 삭제할까요?", { title: schedule.title })}
          message={repeating
            ? t('지난 회차를 포함한 모든 회차가 삭제되며 복구할 수 없습니다.')
            : t('삭제한 일정은 복구할 수 없습니다.')}
          actionLabel={t('삭제')}
          onConfirm={async () => {
            await request('DELETE', url);
            onSaved();
          }}
          onClose={() => setConfirming(false)}
          onStale={onStale}
        />
      )}
    </>
  );
}

function ScheduleView({ schedule, onClose }) {
  const rows = [
    [t('제목'), schedule.title],
    [t('소유자'), schedule.ownerDisplayName],
    [t('기간'), formatFullPeriod(schedule)],
    [t('카테고리'), categoryLabel(schedule.categoryName)],
    [t('반복'), REPEAT_LABELS[schedule.repeatType]],
    ...(schedule.repeatType === 'none' ? [] : [[t('반복 종료일'), schedule.repeatUntil ?? t('없음')]]),
    [t('진행 상태'), PROGRESS_LABELS[schedule.progress]],
  ];
  return (
    <Dialog title={t('일정')} className="schedule-dialog" onClose={onClose} onSubmit={noSubmit}>
      <dl className="schedule-view">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
