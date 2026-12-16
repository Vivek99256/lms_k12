import type { ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

// Same look as the login page so the two screens read as one flow.
export const FIELD_CLASS =
  'w-full rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-base text-gray-900 placeholder-gray-400 sm:text-[15px] ' +
  'transition-colors hover:border-gray-400 focus:border-[#4169E1] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4169E1]/15';

export const PRIMARY_BUTTON_CLASS =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-[#4169E1] px-4 py-3.5 text-[15px] font-semibold text-white ' +
  'shadow-sm transition-colors hover:bg-[#3658c7] active:scale-[0.99] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1] ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

export const SECONDARY_BUTTON_CLASS =
  'flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3.5 text-[15px] font-medium text-gray-700 ' +
  'transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1] ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

export const LINK_BUTTON_CLASS =
  'rounded text-sm font-medium text-[#4169E1] transition-colors hover:text-[#3658c7] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1] disabled:cursor-not-allowed disabled:opacity-60';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export function Spinner() {
  return <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />;
}

/** Label + control + inline error, so every field reports its own problem next to it. */
export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-gray-500">{hint}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function StepHeading({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="mb-1.5 text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
      <p className="text-sm text-gray-600">{description}</p>
    </div>
  );
}
