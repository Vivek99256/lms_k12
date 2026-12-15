'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BookOpen, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { CompleteInput, StartInput } from '@/lib/signup/schemas';
import { DetailsStep } from './_components/details-step';
import { OtpStep } from './_components/otp-step';
import { ChoiceStep, InstituteStep, type SetupSubmission } from './_components/setup-step';
import { postSignup } from './_components/signup-api';
import { PRIMARY_BUTTON_CLASS, StepHeading } from './_components/signup-ui';

type Stage = 'details' | 'otp' | 'choose' | 'institute' | 'done';

const PROGRESS = ['Your details', 'Verify mobile', 'Set up'] as const;
const STAGE_INDEX: Record<Stage, number> = { details: 0, otp: 1, choose: 2, institute: 2, done: 3 };

interface Outcome {
  email: string;
  emailSent: boolean;
}

export default function SignupPage() {
  const [stage, setStage] = useState<Stage>('details');
  const [account, setAccount] = useState<StartInput>();
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [outcome, setOutcome] = useState<Outcome>();

  const startSignup = async (values: StartInput) => {
    const result = await postSignup('start', values);
    if (!result.success) return result.message;
    setAccount(values);
    setStage('otp');
  };

  const verifyOtp = async (otp: string) => {
    if (!account) return 'Start again from your details.';
    const result = await postSignup('verify', { mobile: account.mobile, otp });
    if (!result.success) return result.message;
    setStage('choose');
  };

  const resendOtp = async () => {
    if (!account) return 'Start again from your details.';
    const result = await postSignup('resend', { mobile: account.mobile });
    if (!result.success) return result.message;
  };

  const complete = async (choice: { mode: 'preload' } | ({ mode: 'institute' } & SetupSubmission)) => {
    if (!account || completing) return;
    setCompleteError('');
    setCompleting(true);
    const body = { mobile: account.mobile, institute_type: account.institute_type, ...choice } as CompleteInput;
    const result = await postSignup<{ email?: string; email_sent?: boolean }>('complete', body);
    setCompleting(false);
    if (!result.success) {
      setCompleteError(result.message);
      return;
    }
    setOutcome({ email: result.data.email || account.email, emailSent: result.data.email_sent !== false });
    setStage('done');
  };

  return (
    <div className="flex min-h-dvh">
      <aside className="relative hidden overflow-hidden bg-[#1e3a8a] text-white lg:flex lg:w-1/2 lg:flex-col lg:justify-between lg:p-14 xl:p-20">
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full border border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -left-40 h-[520px] w-[520px] rounded-full bg-white/5" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#4169E1]">
            <BookOpen size={22} strokeWidth={2.25} aria-hidden="true" />
          </div>
          <span className="text-xl font-bold tracking-tight">Teach Connect</span>
        </div>

        <div className="relative max-w-lg">
          <p className="mb-4 text-4xl font-bold leading-[1.1] tracking-tight xl:text-5xl">Run your whole institute in one place.</p>
          <p className="text-base leading-relaxed text-white/75">
            Create your account in a few minutes: verify your mobile number, then set up your classes, subjects and menus.
          </p>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-white/60">
          <ShieldCheck size={14} aria-hidden="true" />
          Your data is encrypted and only visible to your institute.
        </p>
      </aside>

      <main className="flex min-w-0 flex-1 items-center justify-center bg-slate-50 px-4 py-4 sm:px-6 sm:py-6">
        <div className="w-full max-w-[520px] rounded-2xl border border-gray-200 bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-8">
          <div className="mb-6 flex items-center justify-center gap-3 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#4169E1] text-white">
              <BookOpen size={18} strokeWidth={2.25} aria-hidden="true" />
            </div>
            <span className="text-lg font-bold text-gray-900">Teach Connect</span>
          </div>

          {stage !== 'done' && <Progress current={STAGE_INDEX[stage]} />}

          {stage === 'details' && <DetailsStep defaultValues={account ?? {}} onSubmit={startSignup} />}

          {stage === 'otp' && account && (
            <OtpStep mobile={account.mobile} onVerify={verifyOtp} onResend={resendOtp} onBack={() => setStage('details')} />
          )}

          {stage === 'choose' && (
            <ChoiceStep
              busy={completing}
              error={completeError}
              onSetUp={() => { setCompleteError(''); setStage('institute'); }}
              onUseSample={() => void complete({ mode: 'preload' })}
            />
          )}

          {stage === 'institute' && (
            <InstituteStep
              busy={completing}
              error={completeError}
              onBack={() => { setCompleteError(''); setStage('choose'); }}
              onSubmit={(values) => void complete({ mode: 'institute', ...values })}
            />
          )}

          {stage === 'done' && outcome && <DoneStep outcome={outcome} />}

          {stage !== 'done' && (
            <p className="mt-5 text-center text-sm text-gray-600">
              Already have an account?{' '}
              <Link href="/login" className="rounded font-medium text-[#4169E1] hover:text-[#3658c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4169E1]">
                Sign in
              </Link>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function Progress({ current }: { current: number }) {
  return (
    <ol className="mb-5 flex items-center gap-2" aria-label="Sign-up progress">
      {PROGRESS.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={label} aria-current={state === 'current' ? 'step' : undefined} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className={`h-1 rounded-full ${state === 'todo' ? 'bg-gray-200' : 'bg-[#4169E1]'}`} />
            <span className={`truncate text-xs ${state === 'current' ? 'font-semibold text-gray-900' : 'text-gray-500'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function DoneStep({ outcome }: { outcome: Outcome }) {
  return (
    <div className="text-center">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-50">
        <CheckCircle2 size={32} className="text-green-600" aria-hidden="true" />
      </div>
      <StepHeading
        title="Your account is ready"
        description={
          outcome.emailSent ? (
            <>We emailed your sign-in details to <span className="font-semibold text-gray-800">{outcome.email}</span>.</>
          ) : (
            'We could not email your sign-in details. Contact support and we will send them to you.'
          )
        }
      />
      <Link href="/login" className={PRIMARY_BUTTON_CLASS}>
        Go to sign in
      </Link>
    </div>
  );
}
