import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  IMAGE_MAX_BYTES,
  LICENCE_CHOICES,
  buildSearchParams,
  formatBytes,
  licenceBadge,
  parseList,
  titleFromFileName,
  validateImageFile,
} from './view';

describe('validateImageFile', () => {
  it('accepts JPEG, PNG and WebP within the limit', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      assert.equal(validateImageFile({ name: 'a', type, size: 1000 }), null);
    }
  });

  it('refuses other types, including SVG and PDF', () => {
    assert.match(validateImageFile({ name: 'a.svg', type: 'image/svg+xml', size: 10 }) ?? '', /not a JPEG, PNG or WebP/);
    assert.match(validateImageFile({ name: 'a.pdf', type: 'application/pdf', size: 10 }) ?? '', /not a JPEG, PNG or WebP/);
    assert.match(validateImageFile({ name: 'a.gif', type: 'image/gif', size: 10 }) ?? '', /not a JPEG, PNG or WebP/);
  });

  it('refuses empty and oversized files, naming the size', () => {
    assert.match(validateImageFile({ name: 'e.png', type: 'image/png', size: 0 }) ?? '', /is empty/);
    assert.match(validateImageFile({ name: 'big.png', type: 'image/png', size: IMAGE_MAX_BYTES + 1 }) ?? '', /at most 20\.0 MB/);
    assert.equal(validateImageFile({ name: 'edge.png', type: 'image/png', size: IMAGE_MAX_BYTES }), null);
  });
});

describe('formatBytes', () => {
  it('reads sizes the way the Document Library does', () => {
    assert.equal(formatBytes(0), '—');
    assert.equal(formatBytes(null), '—');
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(2048), '2 KB');
    assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  });
});

describe('titleFromFileName', () => {
  it('makes a readable starting title', () => {
    assert.equal(titleFromFileName('heart-diagram_v2.final.PNG'), 'heart diagram v2.final');
    assert.equal(titleFromFileName('IMG_0042.jpg'), 'IMG 0042');
    assert.equal(titleFromFileName('  spaced   name .webp'), 'spaced name');
    assert.equal(titleFromFileName('noextension'), 'noextension');
  });
});

describe('parseList', () => {
  it('splits on lines and commas and drops blanks', () => {
    assert.deepEqual(parseList('heart, atrium\n\nventricle ,, '), ['heart', 'atrium', 'ventricle']);
    assert.deepEqual(parseList('   '), []);
  });
});

describe('licenceBadge', () => {
  it('shows what each tier allows', () => {
    assert.deepEqual(licenceBadge('A', true, true), { label: 'Free to use', tone: 'ok', use: 'Decks and videos' });
    assert.deepEqual(licenceBadge('B', true, true), { label: 'CC BY · credit', tone: 'ok', use: 'Decks and videos' });
    assert.deepEqual(licenceBadge('B-SA', true, false), { label: 'CC BY-SA · decks only', tone: 'info', use: 'Decks only' });
    assert.deepEqual(licenceBadge('PUBLISHER', true, false), { label: 'Publisher textbook', tone: 'warn', use: 'Decks only' });
  });

  it('never claims a use that the server did not allow', () => {
    assert.equal(licenceBadge('UNKNOWN', false, false).use, 'Not usable yet');
    assert.equal(licenceBadge('UNKNOWN', false, false).tone, 'muted');
    // The badge follows the allow flags, not the tier alone: a quarantined CC0 picture is still not usable.
    assert.equal(licenceBadge('A', false, false).use, 'Not usable yet');
  });
});

describe('buildSearchParams', () => {
  it('drops empty values and defaults so URLs stay short', () => {
    assert.equal(buildSearchParams({}).toString(), '');
    assert.equal(buildSearchParams({ q: '   ', image_type: [], use: '', status: 'active', scope: 'all', sort: 'relevance', page: 1 }).toString(), '');
  });

  it('joins lists and carries the filters the server reads', () => {
    const q = buildSearchParams({
      q: ' heart ',
      image_type: ['labelled_diagram', 'photograph'],
      style: ['schematic'],
      use: 'video',
      min_width: 1920,
      verified_only: true,
      standard_id: 43,
      subject_id: 3975,
      topic_id: 2101,
      status: 'candidate',
      scope: 'mine',
      page: 3,
      per_page: 24,
    });

    assert.equal(q.get('q'), 'heart');
    assert.equal(q.get('image_type'), 'labelled_diagram,photograph');
    assert.equal(q.get('style'), 'schematic');
    assert.equal(q.get('use'), 'video');
    assert.equal(q.get('min_width'), '1920');
    assert.equal(q.get('accuracy'), 'teacher_verified');
    assert.equal(q.get('standard_id'), '43');
    assert.equal(q.get('topic_id'), '2101');
    assert.equal(q.get('status'), 'candidate');
    assert.equal(q.get('scope'), 'mine');
    assert.equal(q.get('page'), '3');
    assert.equal(q.get('per_page'), '24');
  });

  it('ignores zero and non-numeric ids so a cleared dropdown adds no filter', () => {
    const q = buildSearchParams({ standard_id: 0, subject_id: Number.NaN, chapter_id: -1, min_width: 0 });
    assert.equal(q.toString(), '');
  });
});

describe('LICENCE_CHOICES', () => {
  it('offers the publisher figure only to the platform and has a free-text escape', () => {
    assert.deepEqual(
      LICENCE_CHOICES.filter((c) => c.platformOnly).map((c) => c.label),
      ['Publisher textbook figure'],
    );
    assert.ok(LICENCE_CHOICES.some((c) => c.value === '__other__'));
  });

  it('uses labels the server LicenseGate recognises', () => {
    // These strings are matched by LicenseGate on the server; a typo here would silently send every upload to quarantine.
    const values = LICENCE_CHOICES.map((c) => c.value);
    for (const expected of ['own work', 'CC0 1.0', 'CC BY 4.0', 'CC BY-SA 4.0', 'Publisher textbook (permitted for this project)']) {
      assert.ok(values.includes(expected), expected);
    }
  });
});
