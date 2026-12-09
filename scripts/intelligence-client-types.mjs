// Regenerates packages/intelligence-client/src/generated/schema.ts from the OpenAPI file.
//
//   npm run intelligence:types                 regenerate from the copy in the package
//   npm run intelligence:types -- --from <p>   first copy <p> (the Laravel repo's
//                                              docs/intelligence-api/openapi.yaml) over it
//   npm run intelligence:types:check           fail if the generated file is out of date
//
// The OpenAPI file is owned by the Laravel gateway; the copy here is what the SDK is
// built against, so a contract change shows up as a reviewed diff in this repo.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const specPath = resolve(root, 'packages/intelligence-client/openapi.yaml');
const outPath = resolve(root, 'packages/intelligence-client/src/generated/schema.ts');

const HEADER = `/**
 * GENERATED FILE — do not edit by hand.
 * Source: packages/intelligence-client/openapi.yaml
 * Regenerate with: npm run intelligence:types
 */

`;

export async function render() {
  const ast = await openapiTS(pathToFileURL(specPath), {
    // Defaults describe what the server does when a field is missing, not what a
    // caller must send, so a defaulted request field stays optional.
    defaultNonNullable: false,
  });
  return HEADER + astToString(ast);
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const fromIndex = args.indexOf('--from');

if (fromIndex !== -1) {
  const from = args[fromIndex + 1];
  if (!from || !existsSync(from)) {
    console.error('--from needs the path of an existing openapi.yaml');
    process.exit(1);
  }
  copyFileSync(from, specPath);
}

const next = await render();

if (check) {
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current.replace(/\r\n/g, '\n') !== next.replace(/\r\n/g, '\n')) {
    console.error('generated/schema.ts is out of date. Run: npm run intelligence:types');
    process.exit(1);
  }
  console.log('generated/schema.ts is up to date.');
} else {
  writeFileSync(outPath, next);
  console.log('Wrote packages/intelligence-client/src/generated/schema.ts');
}
