import { useId } from 'react';

export default function Field({ label, error, help, labelHidden, as: Tag = 'input', ...props }) {
  const id = useId();
  const describedBy = [error && `${id}error`, help && `${id}help`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id} className={labelHidden ? 'visually-hidden' : undefined}>{label}</label>
      <Tag
        max={props.type === 'date' ? '9999-12-31' : undefined}
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {error && <p className="field-error" id={`${id}error`}>{error}</p>}
      {help && <p className="help" id={`${id}help`}>{help}</p>}
    </div>
  );
}
