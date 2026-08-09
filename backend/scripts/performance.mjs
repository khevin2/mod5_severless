const required = ['API_BASE_URL', 'AUTH_TOKEN'];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

function positiveInteger(name, fallback, maximum) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${name} must be an integer from 1 to ${maximum}.`);
  }
  return value;
}

const requestCount = positiveInteger('PHASE8_REQUESTS', 20, 100);
const concurrency = positiveInteger('PHASE8_CONCURRENCY', 5, 10);
const warmRequests = positiveInteger('PHASE8_WARM_REQUESTS', 10, 50);
const idleSeconds = positiveInteger('PHASE8_IDLE_SECONDS', 900, 86400);
const baseUrl = process.env.API_BASE_URL.replace(/\/$/, '');

function percentile(sorted, percentileValue) {
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * percentileValue) - 1);
  return sorted[index];
}

async function request(label) {
  const requestId = crypto.randomUUID();
  const startedAt = performance.now();
  let response;
  try {
    response = await fetch(`${baseUrl}/tasks`, {
      headers: {
        Authorization: `Bearer ${process.env.AUTH_TOKEN}`,
        'X-Request-Id': requestId,
      },
    });
  } catch (error) {
    return { label, requestId, durationMs: Math.round(performance.now() - startedAt), error: error?.name ?? 'NetworkError' };
  }
  return { label, requestId, durationMs: Math.round(performance.now() - startedAt), statusCode: response.status };
}

async function runConcurrent() {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, requestCount) }, async () => {
    while (next < requestCount) {
      const index = next++;
      results[index] = await request('concurrent');
    }
  });
  await Promise.all(workers);
  return results;
}

function summarize(results) {
  const durations = results.map(({ durationMs }) => durationMs).sort((left, right) => left - right);
  const failures = results.filter(({ statusCode, error }) => error || statusCode < 200 || statusCode >= 300);
  const statusCounts = Object.fromEntries(results.reduce((counts, { statusCode, error }) => {
    const key = error ? `ERROR:${error}` : String(statusCode);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return counts;
  }, new Map()));
  return {
    requests: results.length,
    failures: failures.length,
    statusCounts,
    latencyMs: {
      min: durations[0],
      p50: percentile(durations, 0.5),
      p95: percentile(durations, 0.95),
      max: durations.at(-1),
    },
  };
}

const startedAt = new Date().toISOString();
const coldCandidate = await request('cold-candidate');
if (!coldCandidate.statusCode || coldCandidate.statusCode < 200 || coldCandidate.statusCode >= 300) {
  throw new Error(`Cold-candidate request failed: ${JSON.stringify(coldCandidate)}`);
}

const warm = [];
for (let index = 0; index < warmRequests; index += 1) warm.push(await request('warm'));
const concurrent = await runConcurrent();
const result = {
  schemaVersion: 1,
  startedAt,
  completedAt: new Date().toISOString(),
  target: '/v1/tasks',
  safety: {
    method: 'GET',
    requestLimit: 100,
    concurrencyLimit: 10,
    note: 'The workload performs no writes and sends no notifications.',
  },
  coldCandidate: {
    idleSecondsClaimed: idleSeconds,
    result: coldCandidate,
    note: 'This is a cold-start candidate only. Confirm initialization duration from the matching Lambda REPORT log or CloudWatch metric window.',
  },
  warm: summarize(warm),
  concurrent: { configuredConcurrency: concurrency, ...summarize(concurrent) },
};

console.log(JSON.stringify(result, null, 2));
if (result.warm.failures || result.concurrent.failures) process.exitCode = 1;
