/**
 * Live check of a deployed site. It sends real requests and prints status codes, timings and counts. It reads no
 * secret and prints none: the Claude key and the database live on the server.
 *
 * Usage (from the repo root):
 *   node api/_build/live-check.ts https://haunted-homework.vercel.app flow
 *   node api/_build/live-check.ts https://haunted-homework.vercel.app limit 1
 *
 * `flow` makes ONE real Claude call: generate a lesson, save it, load it back, open the share link and the Studio.
 * `limit [used]` keeps asking for lessons until the server answers 429. A generation limit is 5 per hour, so with
 * `used` calls already made it makes at most 6 - used further calls (the one that gets 429 never reaches Claude).
 * Every generate call that is not refused is a real Claude call, which costs a little money.
 */

export {}; // makes this file a module, so top level await and its own names are allowed

const PER_HOUR = 5;
const ID_PATTERN = /^[A-Za-z0-9]{10}$/;

const REQUEST = {
  topic: 'The water cycle',
  gradeBand: '3-4',
  count: 8,
  notes: 'Evaporation, condensation, precipitation and collection. Why the same water is used again and again.',
  source: { title: 'USGS Water Science School', url: 'https://www.usgs.gov/water-science-school' },
} as const;

const [baseArg, mode = 'flow', usedArg = '1'] = process.argv.slice(2);
if (!baseArg || !/^https:\/\/[^/\s]+$/.test(baseArg)) {
  console.error('Give the site address, for example https://haunted-homework.vercel.app');
  process.exit(2);
}
const base = baseArg;

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

interface Answer {
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
  readonly seconds: number;
}

async function call(path: string, init: RequestInit = {}): Promise<Answer> {
  const started = performance.now();
  const response = await fetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(90_000) });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON (a page): keep the text.
  }
  return { status: response.status, headers: response.headers, body, seconds: (performance.now() - started) / 1000 };
}

const postJson = (path: string, payload: unknown): Promise<Answer> =>
  call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** JSON with sorted keys, so two objects with the same content compare equal (the database may reorder keys). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

const errorCode = (body: unknown): string => (isRecord(body) && isRecord(body.error) ? String(body.error.code) : 'none');

async function flow(): Promise<void> {
  console.log(`Live check of ${base}: one real Claude call\n`);

  // 1. Generate (the one real Claude call).
  const generated = await postJson('/api/generate', REQUEST);
  check('POST /api/generate answers 200', generated.status === 200, `status ${generated.status}, ${generated.seconds.toFixed(1)} s, ${errorCode(generated.body)}`);
  check('it came back in under 60 seconds', generated.seconds < 60, `${generated.seconds.toFixed(1)} s`);
  const answer = isRecord(generated.body) ? generated.body : {};
  const pack = isRecord(answer.pack) ? answer.pack : null;
  if (!pack) {
    check('the answer holds a pack', false, `error code ${errorCode(generated.body)}`);
    return;
  }
  console.log(`      repaired by a second Claude call: ${String(answer.repaired)}`);
  const questions = Array.isArray(pack.questions) ? pack.questions.filter(isRecord) : [];
  const types = new Map<string, number>();
  for (const question of questions) types.set(String(question.type), (types.get(String(question.type)) ?? 0) + 1);
  const levels = new Set(questions.map((question) => question.difficulty));
  check('at least 8 questions, at least 2 difficulty levels', questions.length >= 8 && levels.size >= 2, `${questions.length} questions, levels ${[...levels].sort().join(',')}`);
  console.log(`      title: ${String(pack.title)}, subject: ${String(pack.subject)}, types: ${[...types].map(([t, n]) => `${t} x${n}`).join(', ')}`);
  const choice = questions.filter((question) => question.type === 'multipleChoice');
  check(
    'every wrong multiple choice option has a reason',
    choice.length > 0 &&
      choice.every((question) => Array.isArray(question.options) && isRecord(question.distractorReasons) && Object.keys(question.distractorReasons).length === question.options.length - 1),
    `${choice.length} multiple choice questions`,
  );
  check('every question has an explanation', questions.every((question) => typeof question.explanation === 'string' && question.explanation.length > 10));
  const sources = Array.isArray(pack.sources) ? pack.sources : [];
  check(
    'the only source is the teacher source, with the teacher license',
    sources.length === 1 && isRecord(sources[0]) && sources[0].url === REQUEST.source.url && sources[0].title === REQUEST.source.title && sources[0].license === 'Cited by the teacher',
  );
  check('the pack has no id yet (draft)', pack.id === 'draft');
  console.log(`      first question: ${String(questions[0]?.prompt ?? '').slice(0, 120)}`);

  // 2. Save.
  const saved = await postJson('/api/pack', { pack });
  const id = isRecord(saved.body) ? String(saved.body.id) : '';
  check('POST /api/pack answers 201 with a 10 character id', saved.status === 201 && ID_PATTERN.test(id), `status ${saved.status}, ${saved.seconds.toFixed(1)} s, id ${id}`);
  check('the save answer has no CORS header (only same-site pages may save)', !saved.headers.has('access-control-allow-origin'));
  if (!ID_PATTERN.test(id)) return;

  // 3. Load it back, as the game and any other app would.
  const loaded = await call(`/api/pack/${id}`);
  check('GET /api/pack/:id answers 200', loaded.status === 200, `status ${loaded.status}, ${loaded.seconds.toFixed(1)} s`);
  // Vercel's CDN uses `s-maxage` itself and removes it from the header the browser sees, so look for `max-age` and
  // for the CDN's own cache marker instead.
  const cacheControl = loaded.headers.get('cache-control') ?? '';
  check(
    'it is cacheable and readable from any site',
    cacheControl.includes('public') && cacheControl.includes('max-age=300') && loaded.headers.get('access-control-allow-origin') === '*',
    `${cacheControl || 'no cache header'}, CDN: ${loaded.headers.get('x-vercel-cache') ?? 'none'}`,
  );
  check('the loaded lesson is the saved lesson, with the new id', canonical(loaded.body) === canonical({ ...pack, id }));

  // 4. Unknown and broken ids.
  const unknown = await call('/api/pack/ZzZzZzZzZz');
  check('an unknown id gives 404 JSON', unknown.status === 404 && errorCode(unknown.body) === 'not_found');
  const broken = await call('/api/pack/not-a-valid-id');
  check('a malformed id gives 404 JSON', broken.status === 404 && errorCode(broken.body) === 'not_found');

  // 5. The share link and the Studio pages.
  const share = await call(`/?pack=${id}`);
  check('the share link opens the game page', share.status === 200 && String(share.headers.get('content-type')).includes('text/html'), `status ${share.status}`);
  const studio = await call('/studio/');
  check('/studio/ opens the Lesson Studio', studio.status === 200 && typeof studio.body === 'string' && studio.body.includes('Lesson Studio'), `status ${studio.status}`);
  const studioShort = await call('/studio');
  check('/studio (no slash) opens it too', studioShort.status === 200, `status ${studioShort.status}`);

  // 6. Requests that must be refused before they cost anything.
  const wrongType = await call('/api/generate', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
  check('a non JSON request is refused with 415', wrongType.status === 415, `status ${wrongType.status}`);
  const badForm = await postJson('/api/generate', { ...REQUEST, count: 99, source: { title: 'x', url: 'http://not-secure.example.org' } });
  check('a bad form is refused with 400 and reasons', badForm.status === 400 && errorCode(badForm.body) === 'bad_request', `status ${badForm.status}`);
  const badPack = await postJson('/api/pack', { pack: { ...pack, questions: questions.slice(0, 3) } });
  check('a lesson with too few questions is refused with 422 and not stored', badPack.status === 422 && errorCode(badPack.body) === 'invalid_pack', `status ${badPack.status}`);

  console.log(`\nShare link: ${base}/?pack=${id}`);
}

async function limit(): Promise<void> {
  const used = Number(usedArg);
  const attempts = PER_HOUR + 1 - (Number.isInteger(used) && used >= 0 ? used : 1);
  console.log(`Rate limit check of ${base}: up to ${attempts} more generate calls (${PER_HOUR} per hour are allowed)\n`);
  for (let index = 1; index <= attempts; index += 1) {
    const answer = await postJson('/api/generate', REQUEST);
    const retry = answer.headers.get('retry-after');
    console.log(`      call ${index}: status ${answer.status}, ${answer.seconds.toFixed(1)} s${retry ? `, Retry-After ${retry}` : ''}, ${answer.status === 200 ? 'a lesson' : errorCode(answer.body)}`);
    if (answer.status === 429) {
      check('the call over the limit gets 429 rate_limited', errorCode(answer.body) === 'rate_limited');
      check('it carries Retry-After, at most one hour', Number(retry) > 0 && Number(retry) <= 3600, `${retry} s`);
      check('it was refused fast, so it never reached Claude', answer.seconds < 5, `${answer.seconds.toFixed(1)} s`);
      return;
    }
    // A lesson that failed the fairness check twice (422) or a model outage (503) still used up one of the hourly
    // slots, so the run goes on. Print why, so a bad prompt or model can be told apart from a bad site.
    if (answer.status === 422 || answer.status === 503) {
      const details = isRecord(answer.body) && isRecord(answer.body.error) && Array.isArray(answer.body.error.details) ? answer.body.error.details : [];
      for (const line of details.slice(0, 4)) console.log(`        reason: ${String(line).slice(0, 200)}`);
      continue;
    }
    if (answer.status !== 200) {
      check('every call before the limit is answered', false, `status ${answer.status} ${errorCode(answer.body)}`);
      return;
    }
  }
  check('a 429 came before the end of the calls', false, 'every call was answered with a lesson');
}

if (mode === 'flow') await flow();
else if (mode === 'limit') await limit();
else {
  console.error('Mode must be flow or limit');
  process.exit(2);
}
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
