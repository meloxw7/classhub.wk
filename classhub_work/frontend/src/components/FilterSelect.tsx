import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

type Option = { value: string; label: string };

export default function FilterSelect({ label, value, options, onChange, className = '' }: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.findIndex((option) => option.value === value);
  const activeId = id + '-option-' + active;

  useEffect(() => {
    if (open) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeId]);

  function choose(index: number) {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
  }

  return (
    <div className={'relative min-w-0 ' + (open ? 'z-50 ' : '') + className}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          trigger.current?.focus();
          setOpen(false);
        }
      }}>
      <span id={id + '-label'} className="label">{label}</span>
      <button ref={trigger} type="button" role="combobox" aria-labelledby={id + '-label ' + id + '-value'} aria-expanded={open}
        aria-controls={open ? id + '-list' : undefined} aria-activedescendant={open ? activeId : undefined}
        disabled={!options.length}
        onClick={() => { setActive(Math.max(0, selected)); setOpen(!open); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) { setActive(selected < 0 && event.key === 'ArrowUp' ? options.length - 1 : Math.max(0, selected)); setOpen(true); }
            else setActive((index) => Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (open && (event.key === 'Home' || event.key === 'End')) {
            event.preventDefault();
            setActive(event.key === 'Home' ? 0 : options.length - 1);
          } else if (open && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            choose(active);
          }
        }}
        className="input flex min-h-11 w-full items-center justify-between gap-3 text-left font-medium transition-colors hover:border-violet-400 aria-expanded:border-violet-500 aria-expanded:ring-2 aria-expanded:ring-violet-500/20 disabled:opacity-60">
        <span id={id + '-value'} className="truncate">{options[selected]?.label ?? 'Selecione uma opção'}</span>
        <ChevronDown size={18} aria-hidden="true" className={'shrink-0 text-violet-600 transition-transform dark:text-violet-300 ' + (open ? 'rotate-180' : '')} />
      </button>
      {open && options.length > 0 && (
        <ul id={id + '-list'} role="listbox" aria-labelledby={id + '-label'}
          className="absolute inset-x-0 top-full z-40 mt-2 max-h-60 overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-950/15 dark:border-slate-700 dark:bg-slate-900">
          {options.map((option, index) => (
            <li key={option.value} id={id + '-option-' + index} role="option" aria-selected={index === selected}
              tabIndex={-1} onClick={() => {
                trigger.current?.focus();
                choose(index);
              }}
              className={'flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm hover:bg-violet-100 dark:hover:bg-violet-900/60 ' +
                (index === active || index === selected ? 'bg-violet-50 font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-200' : 'text-slate-700 dark:text-slate-200')}>
              <span className="min-w-0 break-words">{option.label}</span>
              {index === selected && <Check size={16} className="shrink-0" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
