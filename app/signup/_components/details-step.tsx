'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, GraduationCap, School, UserCog } from 'lucide-react';
import { INSTITUTE_TYPES, startSchema, type StartInput } from '@/lib/signup/schemas';
import { ErrorBanner, FIELD_CLASS, Field, PRIMARY_BUTTON_CLASS, Spinner, StepHeading } from './signup-ui';

const TYPE_OPTIONS = [
  { value: INSTITUTE_TYPES[0], label: 'School', icon: School },
  { value: INSTITUTE_TYPES[1], label: 'College', icon: GraduationCap },
] as const;

interface DetailsStepProps {
  defaultValues: Partial<StartInput>;
  /** Resolves to an error message to show above the form, or nothing when the step succeeded. */
  onSubmit: (values: StartInput) => Promise<string | void>;
}

export function DetailsStep({ defaultValues, onSubmit }: DetailsStepProps) {
  const [formError, setFormError] = useState('');
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StartInput>({
    resolver: zodResolver(startSchema),
    defaultValues: { institute_type: 'school', ...defaultValues },
  });

  const submit = handleSubmit(async (values) => {
    setFormError('');
    const error = await onSubmit(values);
    if (error) setFormError(error);
  });

  return (
    <>
      <StepHeading title="Create your institute" description="We will text a one-time code to verify your mobile number." />

      <form onSubmit={submit} noValidate className="space-y-3.5" aria-busy={isSubmitting}>
        {formError && <ErrorBanner message={formError} />}

        {/* Admin is the only sign-up type, as in the old ERP (Teacher and Student were commented out there too);
            the backend always creates an Admin, so this is shown selected rather than posted. */}
        <div className="flex flex-wrap gap-x-6 gap-y-3.5">
          <fieldset>
            <legend className="mb-1 block text-sm font-medium text-gray-700">User type</legend>
            <label className="flex w-fit cursor-pointer items-center gap-2.5 rounded-xl border border-[#4169E1] bg-[#4169E1]/5 px-4 py-2.5 text-[15px] font-medium text-[#3658c7] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#4169E1]/15">
              <input type="radio" name="user_type" value="Admin" checked readOnly className="sr-only" />
              <UserCog size={18} aria-hidden="true" />
              Admin
            </label>
          </fieldset>

          <Controller
            control={control}
            name="institute_type"
            render={({ field }) => (
              <fieldset>
                <legend className="mb-1 block text-sm font-medium text-gray-700">Institute type</legend>
                <div className="flex gap-3">
                  {TYPE_OPTIONS.map(({ value, label, icon: Icon }) => (
                    <label
                      key={value}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-[15px] text-gray-700 transition-colors hover:border-gray-400 has-[:checked]:border-[#4169E1] has-[:checked]:bg-[#4169E1]/5 has-[:checked]:text-[#3658c7] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#4169E1]/15"
                    >
                      <input type="radio" name={field.name} value={value} checked={field.value === value} onChange={() => field.onChange(value)} onBlur={field.onBlur} className="sr-only" />
                      <Icon size={18} aria-hidden="true" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          />
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field id="first_name" label="First name" error={errors.first_name?.message}>
            <input id="first_name" autoComplete="given-name" aria-invalid={!!errors.first_name} aria-describedby={errors.first_name ? 'first_name-error' : undefined} className={FIELD_CLASS} {...register('first_name')} />
          </Field>
          <Field id="last_name" label="Last name" error={errors.last_name?.message}>
            <input id="last_name" autoComplete="family-name" aria-invalid={!!errors.last_name} aria-describedby={errors.last_name ? 'last_name-error' : undefined} className={FIELD_CLASS} {...register('last_name')} />
          </Field>
        </div>

        <Field id="email" label="Email address" error={errors.email?.message}>
          <input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} className={FIELD_CLASS} {...register('email')} />
        </Field>

        <Field id="mobile" label="Mobile number" error={errors.mobile?.message}>
          <div className="flex gap-2">
            <span className="flex items-center rounded-xl border border-gray-300 bg-gray-50 px-4 text-[15px] text-gray-600" aria-hidden="true">+91</span>
            <input
              id="mobile"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              placeholder="10-digit number"
              aria-invalid={!!errors.mobile}
              aria-describedby={errors.mobile ? 'mobile-error' : undefined}
              className={FIELD_CLASS}
              {...register('mobile', { onChange: (e) => { e.target.value = e.target.value.replace(/\D/g, ''); } })}
            />
          </div>
        </Field>

        <Field id="institute_name" label="Institute name" error={errors.institute_name?.message}>
          <div className="relative">
            <Building2 size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input id="institute_name" autoComplete="organization" aria-invalid={!!errors.institute_name} aria-describedby={errors.institute_name ? 'institute_name-error' : undefined} className={`${FIELD_CLASS} pl-11`} {...register('institute_name')} />
          </div>
        </Field>

        <button type="submit" disabled={isSubmitting} className={PRIMARY_BUTTON_CLASS}>
          {isSubmitting ? (<><Spinner />Sending OTP…</>) : 'Send OTP'}
        </button>
      </form>
    </>
  );
}
