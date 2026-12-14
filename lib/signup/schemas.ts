import { z } from 'zod';

/**
 * Validation for the self-service sign-up flow, shared by the sign-up form and the
 * `/api/signup/[step]` proxy so the browser and the server agree on what is acceptable.
 * Laravel (SignupApiController) validates again; this is the first line, not the only one.
 */

export const BOARDS = ['GSEB', 'BSEB', 'BSEAP', 'CBSE'] as const;
export const SECTIONS = ['PRE-PRIMARY', 'PRIMARY', 'SECONDARY', 'HIGH-SECONDARY'] as const;
export const INSTITUTE_TYPES = ['school', 'college'] as const;

/** 2 MB of image is ~2.8 MB of base64; the cap stops an oversized body reaching Laravel at all. */
export const MAX_LOGO_DATA_URI_CHARS = 3_000_000;

const mobile = z.string().regex(/^\d{10}$/, 'Enter a 10-digit mobile number.');
const instituteType = z.enum(INSTITUTE_TYPES);
const personName = z
  .string()
  .trim()
  .min(1, 'This field is required.')
  .max(100, 'Use 100 characters or fewer.')
  .regex(/^[a-zA-Z]+(\s[a-zA-Z]+)*$/, 'Use letters only.');

export const startSchema = z.object({
  first_name: personName,
  last_name: personName,
  email: z.string().trim().min(1, 'Enter your email address.').email('Enter a valid email address.').max(250),
  mobile,
  institute_name: z.string().trim().min(1, 'Enter your institute name.').max(250, 'Use 250 characters or fewer.'),
  institute_type: instituteType,
});

export const verifySchema = z.object({ mobile, otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP.') });

export const resendSchema = z.object({ mobile });

export const completeSchema = z.discriminatedUnion('mode', [
  z.object({ mobile, institute_type: instituteType, mode: z.literal('preload') }),
  z.object({
    mobile,
    institute_type: instituteType,
    mode: z.literal('institute'),
    boards: z.array(z.enum(BOARDS)).min(1, 'Choose at least one board.'),
    sections: z.array(z.enum(SECTIONS)).min(1, 'Choose at least one section.'),
    logo: z
      .string()
      .max(MAX_LOGO_DATA_URI_CHARS, 'The logo is too large.')
      .regex(/^data:image\/(png|jpeg|webp);base64,/, 'The logo must be a PNG, JPEG or WebP image.')
      .optional(),
  }),
]);

export const SIGNUP_SCHEMAS = {
  start: startSchema,
  verify: verifySchema,
  resend: resendSchema,
  complete: completeSchema,
} as const;

export type SignupStep = keyof typeof SIGNUP_SCHEMAS;
export type StartInput = z.infer<typeof startSchema>;
export type CompleteInput = z.infer<typeof completeSchema>;

export function isSignupStep(value: string): value is SignupStep {
  return Object.prototype.hasOwnProperty.call(SIGNUP_SCHEMAS, value);
}
