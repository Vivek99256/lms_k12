// Error codes, exit codes and retry classes of the PDF engine job interface. Laravel decides WHEN to retry; the engine only says whether a retry
// can change the outcome (`retryable`) and which kind of problem it was (`category`). Messages never contain document content or passwords.

export const EXIT = Object.freeze({
  OK: 0,              // technical extraction completed (check `verification` before trusting the content)
  UNEXPECTED: 1,      // bug or environment failure
  USAGE: 2,           // bad command line or configuration
  INVALID_INPUT: 3,   // the PDF (or its path) cannot be processed as given
  CANCELLED: 4,       // stopped on request
  TIMEOUT: 5,         // the document time budget was used up
  OUTPUT: 6,          // output could not be written safely
  PARTIAL: 10,        // some pages failed or were not processed; the output file is written and says which
});

/** code -> [exit code, retryable, category] */
const TABLE = {
  invalid_args: [EXIT.USAGE, false, 'usage'],
  invalid_option: [EXIT.USAGE, false, 'usage'],
  input_not_found: [EXIT.INVALID_INPUT, false, 'input'],
  input_not_file: [EXIT.INVALID_INPUT, false, 'input'],
  input_unreadable: [EXIT.INVALID_INPUT, true, 'input'],
  path_not_allowed: [EXIT.INVALID_INPUT, false, 'input'],
  remote_input_refused: [EXIT.INVALID_INPUT, false, 'input'],
  empty_file: [EXIT.INVALID_INPUT, false, 'input'],
  empty_pdf: [EXIT.INVALID_INPUT, false, 'input'],
  file_too_large: [EXIT.INVALID_INPUT, false, 'input'],
  too_many_pages: [EXIT.INVALID_INPUT, false, 'input'],
  invalid_pdf: [EXIT.INVALID_INPUT, false, 'input'],
  corrupted_pdf: [EXIT.INVALID_INPUT, false, 'input'],
  missing_pdf: [EXIT.INVALID_INPUT, false, 'input'],
  open_failed: [EXIT.INVALID_INPUT, false, 'input'],
  password_protected: [EXIT.INVALID_INPUT, false, 'input'],
  incorrect_password: [EXIT.INVALID_INPUT, false, 'input'],
  cancelled: [EXIT.CANCELLED, false, 'cancelled'],
  aborted: [EXIT.CANCELLED, false, 'cancelled'],
  timeout: [EXIT.TIMEOUT, true, 'timeout'],
  open_timeout: [EXIT.TIMEOUT, true, 'timeout'],
  output_exists: [EXIT.OUTPUT, false, 'output'],
  output_path_invalid: [EXIT.OUTPUT, false, 'output'],
  output_write_failed: [EXIT.OUTPUT, true, 'output'],
  internal_error: [EXIT.UNEXPECTED, true, 'internal'],
};

export class JobError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'JobError'; this.code = code; this.cause = cause; }
}

/** Any thrown value -> { code, message, exitCode, retryable, category }. Unknown errors are `internal_error` with a fixed message (no stack, no content). */
export function classify(e) {
  const code = e?.code && TABLE[e.code] ? e.code : 'internal_error';
  const [exitCode, retryable, category] = TABLE[code];
  const known = code !== 'internal_error';
  return { code, message: known ? String(e.message).slice(0, 300) : 'The extraction failed unexpectedly.', exitCode, retryable, category };
}

export const exitCodeFor = (code) => (TABLE[code] ?? TABLE.internal_error)[0];
export const ERROR_CODES = Object.freeze(Object.fromEntries(Object.entries(TABLE).map(([k, [exitCode, retryable, category]]) => [k, { exitCode, retryable, category }])));
