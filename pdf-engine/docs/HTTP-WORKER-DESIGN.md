# Authenticated internal HTTP worker: design and security requirements

**Status: design only. Not implemented.** The local CLI is the Step 5 integration. Build this only if Laravel and the engine run on different hosts or containers with no shared filesystem, and only after separate approval.

## When it is needed
Shared filesystem (same host, mounted volume): use the CLI; no HTTP. No shared filesystem: a small worker process wrapping the same `runJob()` code.

## Shape
* `POST /v1/jobs` multipart: `file` (PDF), `options` (JSON identical to the CLI options, no password field). Password in the `X-Pdf-Password` header only over TLS.
* `GET /v1/jobs/{id}/events`: NDJSON or SSE, the same events as the CLI.
* `GET /v1/jobs/{id}/result` and `/markdown`: the output files.
* `DELETE /v1/jobs/{id}`: cancel (sets the same abort signal), then delete the temp folder.
* No persistent job store. Job state lives in memory and in a per-job temp directory; Laravel owns durable state and retries. After a worker restart, unknown ids answer 404 and Laravel resubmits.

## Security requirements
1. Never public. Listen on an internal interface or private network only; firewall to the Laravel hosts.
2. Authentication on every request: mTLS, or an HMAC-signed bearer with a shared secret from the environment (rotatable, compared in constant time) plus timestamp to stop replay. No anonymous health check except a bare liveness endpoint that returns no data.
3. TLS between hosts. Secrets are never put in URLs or logs.
4. Limits: request body size cap (`MAX_UPLOAD_BYTES`), page cap, per-job and document timeouts, a concurrency cap (default 1 OCR job per core group), a bounded queue that answers 429 when full.
5. No URL fetching and no server-side path parameters: the worker only reads the bytes it was sent. Uploaded bytes are validated for the PDF signature before parsing.
6. Each job gets its own random temp directory with 0700 permissions, removed on completion, failure and cancel, with a sweeper for orphans after a crash.
7. Job ids are server-generated or validated; results are readable only by the submitting client identity; delete after download or TTL (for example 1 hour).
8. Structured errors with the same codes and retry classes as the CLI; no stack traces or document text in responses or logs.
9. Run as an unprivileged user with a read-only root filesystem except the temp volume; CPU and memory limits set by the container.
10. Audit log: job id, size, page count, outcome, duration. No content.

## Why not now
It adds an attack surface, queueing and cleanup logic that the CLI avoids. The file-in / file-out CLI matches the existing video-engine pattern and needs no new infrastructure.
