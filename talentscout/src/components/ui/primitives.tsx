import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E81E8] focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0A0B0E] disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
          variant === 'primary' &&
            'bg-[#4668D6] hover:bg-[#3A5AC4] dark:bg-[#5E81E8] dark:hover:bg-[#4E72DD] text-white border border-transparent',
          variant === 'secondary' &&
            'bg-[#F1F3F6] hover:bg-[#E6E9EF] text-[#101828] dark:bg-[#161A24] dark:hover:bg-[#1E2331] dark:text-[#ECEEF2] border border-[#E4E7EC] dark:border-[#242938]',
          variant === 'outline' &&
            'bg-transparent hover:bg-[#F4F6FA] text-[#101828] dark:hover:bg-[#151923] dark:text-[#ECEEF2] border border-[#D0D5DD] dark:border-[#2B3348]',
          variant === 'ghost' &&
            'bg-transparent hover:bg-[#F1F3F6] text-[#475467] hover:text-[#101828] dark:hover:bg-[#161A24] dark:text-[#A1A9B8] dark:hover:text-[#F1F3F7]',
          variant === 'destructive' &&
            'bg-red-600 hover:bg-red-700 text-white border border-transparent',
          size === 'sm' && 'h-8 px-3 text-xs',
          size === 'md' && 'h-9 px-4 text-sm',
          size === 'icon' && 'h-8 w-8 p-0',
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full h-9 rounded-lg px-3 text-sm bg-white dark:bg-[#0F1218] text-[#101828] dark:text-[#F1F3F7] placeholder:text-[#98A2B3] dark:placeholder:text-[#5F6778] border border-[#D0D5DD] dark:border-[#242938] focus:outline-none focus:border-[#4668D6] dark:focus:border-[#5E81E8] focus:ring-2 focus:ring-[#4668D6]/15 dark:focus:ring-[#5E81E8]/20 transition-colors',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-lg px-3 py-2 text-sm bg-white dark:bg-[#0F1218] text-[#101828] dark:text-[#F1F3F7] placeholder:text-[#98A2B3] dark:placeholder:text-[#5F6778] border border-[#D0D5DD] dark:border-[#242938] focus:outline-none focus:border-[#4668D6] dark:focus:border-[#5E81E8] focus:ring-2 focus:ring-[#4668D6]/15 dark:focus:ring-[#5E81E8]/20 transition-colors resize-none',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full h-9 rounded-lg px-3 text-sm bg-white dark:bg-[#0F1218] text-[#101828] dark:text-[#F1F3F7] border border-[#D0D5DD] dark:border-[#242938] focus:outline-none focus:border-[#4668D6] dark:focus:border-[#5E81E8] focus:ring-2 focus:ring-[#4668D6]/15 dark:focus:ring-[#5E81E8]/20 transition-colors',
      className
    )}
    {...props}
  />
));
Select.displayName = 'Select';

export function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-xs font-medium text-[#344054] dark:text-[#B4BCCB] mb-1.5"
    >
      {children}
      {required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  id,
  'aria-label': ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E81E8]',
        checked ? 'bg-[#4668D6] dark:bg-[#5E81E8]' : 'bg-[#D0D5DD] dark:bg-[#2B3242]'
      )}
    >
      <span
        className={cn(
          'pointer-events-none block h-3.5 w-3.5 rounded-full bg-white transition-transform duration-150',
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        )}
      />
    </button>
  );
}

export function StatusText({
  status,
  compact = false,
}: {
  status: 'completed' | 'running' | 'awaiting_input' | 'failed' | 'cancelled';
  compact?: boolean;
}) {
  const config = {
    completed: {
      label: 'Completed',
      dot: 'bg-emerald-500',
      text: 'text-emerald-700 dark:text-emerald-400',
    },
    running: {
      label: 'Running',
      dot: 'bg-[#5E81E8]',
      text: 'text-[#3A5AC4] dark:text-[#7B9CF2]',
    },
    awaiting_input: {
      label: 'Awaiting input',
      dot: 'bg-amber-500',
      text: 'text-amber-700 dark:text-amber-400',
    },
    failed: {
      label: 'Failed',
      dot: 'bg-red-500',
      text: 'text-red-700 dark:text-red-400',
    },
    cancelled: {
      label: 'Cancelled',
      dot: 'bg-slate-400',
      text: 'text-slate-600 dark:text-slate-400',
    },
  }[status];

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', config.text)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', config.dot)} aria-hidden="true" />
      {!compact && <span>{config.label}</span>}
    </span>
  );
}
