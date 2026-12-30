/**
 * Writes the built-in sample designs to JSON. That file is the seed data for the
 * `design template samples` migration in each backend (hp_erp and next_lms_erp):
 * samples live in the database, not in the frontend.
 *
 *   npx tsx scripts/export-design-samples.ts > samples.json
 */
import { SAMPLE_TEMPLATES } from './design-samples/sampleTemplates';

process.stdout.write(JSON.stringify(SAMPLE_TEMPLATES, null, 2));
