import React, { useId } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { IngestionFieldDef, IngestionSchema } from '../data/ingestionSchemas';

interface IngestionDynamicFormProps {
  schema: IngestionSchema;
  values: Record<string, string | number | boolean | null | undefined>;
  onChange: (key: string, value: string | boolean) => void;
  errors?: Record<string, string>;
  confidence?: Record<string, 'high' | 'review'>;
  disabled?: boolean;
  touchFriendly?: boolean;
  columns?: 1 | 2;
}

export function IngestionDynamicForm({
  schema,
  values,
  onChange,
  errors = {},
  confidence,
  disabled = false,
  touchFriendly = false,
  columns = 2,
}: IngestionDynamicFormProps) {
  const formId = useId();
  const baseInputClass = `w-full rounded-xl border bg-white dark:bg-[#141619] text-sm text-[#111317] dark:text-white placeholder:text-[#8E929C] transition-colors focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35 disabled:opacity-55 ${
    touchFriendly ? 'min-h-[44px] px-3.5 py-2.5' : 'h-10 px-3'
  }`;

  const renderField = (field: IngestionFieldDef) => {
    const inputId = `${formId}-${field.key}`;
    const rawVal = values[field.key];
    const stringVal = rawVal === undefined || rawVal === null ? '' : String(rawVal);
    const errorMsg = errors[field.key];
    const conf = confidence?.[field.key];
    const isFullWidth = field.type === 'textarea' || field.key === 'title' || field.key === 'name';
    const borderClass = errorMsg
      ? 'border-rose-500 dark:border-rose-400'
      : conf === 'review' && stringVal !== ''
        ? 'border-amber-500/70 dark:border-amber-400/60'
        : 'border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20';

    if (field.type === 'boolean') {
      const checked = rawVal === true || rawVal === 'true' || rawVal === '1' || rawVal === 1;
      return (
        <div
          key={field.key}
          className={`${columns === 2 && isFullWidth ? 'sm:col-span-2' : ''} flex flex-col justify-end`}
        >
          <label
            htmlFor={inputId}
            className={`flex items-center justify-between gap-3 rounded-xl border ${borderClass} bg-white dark:bg-[#141619] px-3.5 cursor-pointer ${
              touchFriendly ? 'min-h-[44px] py-2' : 'h-10'
            }`}
          >
            <span className="text-sm text-[#111317] dark:text-white flex items-center gap-1.5">
              <span>{field.label}</span>
              {field.required && <span className="text-[#EA580C]">*</span>}
            </span>
            <input
              id={inputId}
              type="checkbox"
              checked={checked}
              disabled={disabled}
              onChange={(e) => onChange(field.key, e.target.checked)}
              className="w-4 h-4 accent-[#EA580C] rounded cursor-pointer"
            />
          </label>
          {errorMsg && (
            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>
      );
    }

    return (
      <div
        key={field.key}
        className={columns === 2 && isFullWidth ? 'sm:col-span-2' : undefined}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-slate-700 dark:text-[#c4c7c9] truncate"
          >
            {field.label}
            {field.required && (
              <span className="text-[#EA580C] ml-0.5" aria-hidden="true">
                *
              </span>
            )}
          </label>
          {conf && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                conf === 'high'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-300'
              }`}
            >
              {conf === 'high' ? (
                <>
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  <span>High</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3 h-3" aria-hidden="true" />
                  <span>Review</span>
                </>
              )}
            </span>
          )}
        </div>

        {field.type === 'textarea' ? (
          <textarea
            id={inputId}
            rows={touchFriendly ? 4 : 3}
            value={stringVal}
            disabled={disabled}
            required={field.required}
            placeholder={field.placeholder}
            onChange={(e) => onChange(field.key, e.target.value)}
            aria-invalid={Boolean(errorMsg)}
            className={`w-full rounded-xl border ${borderClass} bg-white dark:bg-[#141619] px-3.5 py-2.5 text-sm text-[#111317] dark:text-white placeholder:text-[#8E929C] transition-colors focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35 disabled:opacity-55 resize-y`}
          />
        ) : field.type === 'select' && field.options?.length ? (
          <select
            id={inputId}
            value={stringVal}
            disabled={disabled}
            required={field.required}
            onChange={(e) => onChange(field.key, e.target.value)}
            aria-invalid={Boolean(errorMsg)}
            className={`${baseInputClass} ${borderClass} cursor-pointer`}
          >
            <option value="">Select…</option>
            {field.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <div className="relative flex items-center">
            <input
              id={inputId}
              type={
                field.type === 'number'
                  ? 'number'
                  : field.type === 'date'
                    ? 'date'
                    : field.type === 'datetime'
                      ? 'datetime-local'
                      : field.type === 'email'
                        ? 'email'
                        : 'text'
              }
              step={field.type === 'number' ? 'any' : undefined}
              inputMode={field.type === 'number' ? 'decimal' : undefined}
              min={field.min}
              max={field.max}
              value={stringVal}
              disabled={disabled}
              required={field.required}
              placeholder={field.placeholder}
              onChange={(e) => onChange(field.key, e.target.value)}
              aria-invalid={Boolean(errorMsg)}
              className={`${baseInputClass} ${borderClass} ${
                field.type === 'number' ? 'font-mono tabular-nums' : ''
              } ${field.unit ? 'pr-12' : ''}`}
            />
            {field.unit && (
              <span className="absolute right-3 text-xs font-mono text-[#8E929C] pointer-events-none">
                {field.unit}
              </span>
            )}
          </div>
        )}

        {errorMsg ? (
          <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
        ) : (
          field.helpText && (
            <p className="mt-1 text-[11px] text-[#8E929C] leading-snug">{field.helpText}</p>
          )
        )}
      </div>
    );
  };

  return (
    <div
      className={
        columns === 2
          ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
          : 'grid grid-cols-1 gap-4'
      }
    >
      {schema.fields.map(renderField)}
    </div>
  );
}
