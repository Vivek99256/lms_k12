'use client';

import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, Database, ImagePlus, Settings2, X } from 'lucide-react';
import { BOARDS, SECTIONS, type CompleteInput } from '@/lib/signup/schemas';
import { ErrorBanner, LINK_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, Spinner, StepHeading } from './signup-ui';
import { LOGO_ACCEPT, prepareLogo } from './logo';

type InstituteChoice = Extract<CompleteInput, { mode: 'institute' }>;
export type SetupSubmission = Pick<InstituteChoice, 'boards' | 'sections' | 'logo'>;

const SECTION_LABELS: Record<(typeof SECTIONS)[number], string> = {
  'PRE-PRIMARY': 'Pre-primary',
  PRIMARY: 'Primary',
  SECONDARY: 'Secondary',
  'HIGH-SECONDARY': 'Higher secondary',
};

interface ChoiceStepProps {
  busy: boolean;
  error: string;
  onUseSample: () => void;
  onSetUp: () => void;
}

/** The old "Choose your preference" screen: sample data in the shared demo institute, or your own institute. */
export function ChoiceStep({ busy, error, onUseSample, onSetUp }: ChoiceStepProps) {
  return (
    <>
      <StepHeading title="How do you want to start?" description="Your mobile number is verified. Choose how to set up your account." />
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <button type="button" onClick={onSetUp} disabled={busy} className="flex w-full items-start gap-4 rounded-xl border border-gray-300 bg-white p-4 text-left transition-colors hover:border-[#4169E1] hover:bg-[#4169E1]/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1] disabled:cursor-not-allowed disabled:opacity-60">
          <Settings2 size={20} className="mt-0.5 shrink-0 text-[#4169E1]" aria-hidden="true" />
          <span>
            <span className="block text-[15px] font-semibold text-gray-900">Set up my institute</span>
            <span className="block text-sm text-gray-600">Add your logo, boards and sections. This creates your own institute.</span>
          </span>
        </button>
        <button type="button" onClick={onUseSample} disabled={busy} className="flex w-full items-start gap-4 rounded-xl border border-gray-300 bg-white p-4 text-left transition-colors hover:border-[#4169E1] hover:bg-[#4169E1]/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1] disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? <Spinner /> : <Database size={20} className="mt-0.5 shrink-0 text-[#4169E1]" aria-hidden="true" />}
          <span>
            <span className="block text-[15px] font-semibold text-gray-900">{busy ? 'Creating your account…' : 'Use sample data'}</span>
            <span className="block text-sm text-gray-600">Explore the ERP with ready-made data. You can set up your own institute later.</span>
          </span>
        </button>
      </div>
    </>
  );
}

interface InstituteStepProps {
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: (values: SetupSubmission) => void;
}

export function InstituteStep({ busy, error, onBack, onSubmit }: InstituteStepProps) {
  const [boards, setBoards] = useState<string[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [logo, setLogo] = useState<string>();
  const [logoError, setLogoError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const toggle = (list: string[], set: (next: string[]) => void, value: string) => {
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
    setFieldError('');
  };

  const handleLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError('');
    try {
      setLogo(await prepareLogo(file));
    } catch (e) {
      setLogoError(e instanceof Error ? e.message : 'We could not use that image.');
    }
  };

  const clearLogo = () => {
    setLogo(undefined);
    if (fileInput.current) fileInput.current.value = '';
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (boards.length === 0) return setFieldError('Choose at least one board.');
    if (sections.length === 0) return setFieldError('Choose at least one section.');
    onSubmit({ boards: boards as SetupSubmission['boards'], sections: sections as SetupSubmission['sections'], logo });
  };

  return (
    <>
      <StepHeading title="Set up your institute" description="This creates your classes, subjects and menus. You can change them later in settings." />

      <form onSubmit={handleSubmit} className="space-y-6" aria-busy={busy}>
        {(error || fieldError) && <ErrorBanner message={fieldError || error} />}

        <div>
          <span className="mb-1.5 block text-sm font-medium text-gray-700">Institute logo (optional)</span>
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-gray-300 bg-gray-50 text-gray-400">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local data URI preview, not a remote image next/image could optimise
                <img src={logo} alt="Your institute logo" width={64} height={64} className="h-full w-full object-contain" />
              ) : (
                <ImagePlus size={22} aria-hidden="true" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className={LINK_BUTTON_CLASS}>
                {logo ? 'Change logo' : 'Upload logo'}
              </button>
              {logo && (
                <button type="button" onClick={clearLogo} disabled={busy} className={`${LINK_BUTTON_CLASS} flex items-center gap-1`}>
                  <X size={14} aria-hidden="true" />
                  Remove
                </button>
              )}
            </div>
            <input ref={fileInput} type="file" accept={LOGO_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Choose institute logo" onChange={(e) => void handleLogo(e.target.files?.[0])} />
          </div>
          {logoError ? <p role="alert" className="mt-1.5 text-sm text-red-600">{logoError}</p> : <p className="mt-1.5 text-xs text-gray-500">PNG, JPEG or WebP, up to 5 MB.</p>}
        </div>

        <CheckGroup legend="Boards" options={BOARDS.map((b) => ({ value: b, label: b }))} selected={boards} onToggle={(v) => toggle(boards, setBoards, v)} disabled={busy} />
        <CheckGroup legend="Sections" options={SECTIONS.map((s) => ({ value: s, label: SECTION_LABELS[s] }))} selected={sections} onToggle={(v) => toggle(sections, setSections, v)} disabled={busy} />

        <div className="space-y-3">
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
            {busy ? (<><Spinner />Creating your institute…</>) : 'Create institute'}
          </button>
          <button type="button" onClick={onBack} disabled={busy} className={SECONDARY_BUTTON_CLASS}>
            <ArrowLeft size={14} aria-hidden="true" />
            Back
          </button>
        </div>
      </form>
    </>
  );
}

function CheckGroup({
  legend,
  options,
  selected,
  onToggle,
  disabled,
}: {
  legend: string;
  options: Array<{ value: string; label: string }>;
  selected: string[];
  onToggle: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-gray-700">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {options.map(({ value, label }) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3 text-[15px] text-gray-700 transition-colors hover:border-gray-400 has-[:checked]:border-[#4169E1] has-[:checked]:bg-[#4169E1]/5 has-[:checked]:text-[#3658c7] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#4169E1]/15 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
          >
            <input type="checkbox" checked={selected.includes(value)} onChange={() => onToggle(value)} disabled={disabled} className="h-4 w-4 accent-[#4169E1]" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
