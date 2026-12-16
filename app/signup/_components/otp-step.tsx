'use client';

import { useEffect, useRef, useState } from 'react';
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ErrorBanner, LINK_BUTTON_CLASS, PRIMARY_BUTTON_CLASS, Spinner, StepHeading } from './signup-ui';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 30;

interface OtpStepProps {
  mobile: string;
  /** Each resolves to an error message to show, or nothing on success. */
  onVerify: (otp: string) => Promise<string | void>;
  onResend: () => Promise<string | void>;
  onBack: () => void;
}

export function OtpStep({ mobile, onVerify, onResend, onBack }: OtpStepProps) {
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const setAt = (index: number, value: string) => {
    setDigits((current) => current.map((d, i) => (i === index ? value : d)));
  };

  const handleChange = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    setAt(index, digit);
    if (digit && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !digits[index] && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === 'ArrowLeft' && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    setDigits(Array.from({ length: OTP_LENGTH }, (_, i) => pasted[i] ?? ''));
    inputs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  };

  const code = digits.join('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (verifying || code.length !== OTP_LENGTH) return;
    setError('');
    setNotice('');
    setVerifying(true);
    const failure = await onVerify(code);
    // On success the parent moves on and unmounts this step, so only a failure needs the button back.
    if (failure) {
      setError(failure);
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (resending || cooldown > 0) return;
    setError('');
    setNotice('');
    setResending(true);
    const failure = await onResend();
    setResending(false);
    if (failure) {
      setError(failure);
      return;
    }
    setDigits(Array(OTP_LENGTH).fill(''));
    inputs.current[0]?.focus();
    setNotice('We sent a new OTP.');
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  return (
    <>
      <StepHeading
        title="Verify your mobile number"
        description={<>Enter the 6-digit OTP we sent to <span className="font-semibold text-gray-800">+91 {mobile}</span>.</>}
      />

      <form onSubmit={handleSubmit} className="space-y-5" aria-busy={verifying}>
        {error && <ErrorBanner message={error} />}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}

        <div role="group" aria-label="One-time password" className="flex justify-between gap-2">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => { inputs.current[index] = el; }}
              value={digit}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              onFocus={(e) => e.target.select()}
              inputMode="numeric"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              maxLength={1}
              aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
              className="h-14 w-full min-w-0 rounded-xl border border-gray-300 bg-white text-center text-xl font-semibold text-gray-900 transition-colors hover:border-gray-400 focus:border-[#4169E1] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4169E1]/15"
            />
          ))}
        </div>

        <button type="submit" disabled={verifying || code.length !== OTP_LENGTH} className={PRIMARY_BUTTON_CLASS}>
          {verifying ? (<><Spinner />Verifying…</>) : 'Verify and continue'}
        </button>

        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} disabled={verifying} className={`${LINK_BUTTON_CLASS} flex items-center gap-1.5`}>
            <ArrowLeft size={14} aria-hidden="true" />
            Change number
          </button>
          <button type="button" onClick={handleResend} disabled={resending || verifying || cooldown > 0} className={LINK_BUTTON_CLASS}>
            {resending ? 'Sending…' : cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
          </button>
        </div>
      </form>
    </>
  );
}
