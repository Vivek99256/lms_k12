const norm = (s) => s.normalize('NFC').replace(/[\s\u200b-\u200d]+/g, ' ').trim();

function levenshtein(a, b) {
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** 1 = identical after whitespace normalisation. Counted in code points so Indic combining marks are not split. */
export function similarity(expected, actual) {
  const a = [...norm(expected)];
  const b = [...norm(actual)];
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);
}
