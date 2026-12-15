export class ExtractionError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'ExtractionError'; this.code = code; this.cause = cause; }
}

/** Maps whatever pdfjs throws onto a stable error code. Messages are kept short and free of file content. */
export function classifyOpenError(e, hasHeader = false) {
  if (e instanceof ExtractionError) return e;
  const name = e?.name || '';
  if (name === 'PasswordException') return new ExtractionError(e.code === 2 ? 'incorrect_password' : 'password_protected', e.code === 2 ? 'The supplied password is incorrect.' : 'The PDF is password protected.', e);
  if (name === 'InvalidPDFException') return hasHeader ? new ExtractionError('corrupted_pdf', 'The PDF structure is damaged and could not be parsed.', e) : new ExtractionError('invalid_pdf', 'The file is not a valid PDF.', e);
  if (name === 'MissingPDFException') return new ExtractionError('missing_pdf', 'The PDF could not be found.', e);
  if (name === 'FormatError' || name === 'XRefParseException' || name === 'ParserError' || /xref|stream|trailer|startxref|end of file|unexpected/i.test(e?.message || '')) return new ExtractionError('corrupted_pdf', 'The PDF structure is damaged and could not be parsed.', e);
  return new ExtractionError('open_failed', 'The PDF could not be opened.', e);
}
