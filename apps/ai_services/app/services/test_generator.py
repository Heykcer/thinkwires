import random
import time
from typing import Dict, Any, List
from app.schemas.screening import GenerateAssessmentRequest

_sys_rng = random.SystemRandom()


def _normalize_tier(raw_tier: str = "", experience: float = None) -> str:
    text = str(raw_tier or "").strip().lower()
    if any(k in text for k in ("lead", "staff", "principal", "architect", "director")):
        return "lead"
    if any(k in text for k in ("senior", "sr", "iii", "iv")):
        return "senior"
    if any(k in text for k in ("junior", "jr", "entry", "intern", "associate", "fresher")):
        return "junior"
    if "mid" in text:
        return "mid"
    if experience is not None:
        if experience < 2:
            return "junior"
        if experience < 5:
            return "mid"
        if experience < 9:
            return "senior"
        return "lead"
    return "mid"


def _shuffle_mcq_options(mcq: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy of an MCQ with its options shuffled and correct_option_index updated."""
    options = list(mcq["options"])
    correct_text = options[mcq["correct_option_index"]]
    _sys_rng.shuffle(options)
    return {
        "type": mcq["type"],
        "points": mcq["points"],
        "question": mcq["question"],
        "options": options,
        "correct_option_index": options.index(correct_text),
        "explanation": mcq["explanation"],
    }


def _select_for_tier(pool: List[Dict[str, Any]], tier: str, count: int) -> List[Dict[str, Any]]:
    """Prioritize questions matching the job level/tier, then backfill randomly if needed."""
    tier_matches = [q for q in pool if tier in q.get("tiers", ("junior", "mid", "senior", "lead"))]
    others = [q for q in pool if q not in tier_matches]

    if len(tier_matches) >= count:
        return _sys_rng.sample(tier_matches, count)

    picked = list(tier_matches)
    needed = count - len(picked)
    if others and needed > 0:
        picked.extend(_sys_rng.sample(others, min(needed, len(others))))
    return picked


def generate_screening_test(request: GenerateAssessmentRequest) -> Dict[str, Any]:
    """
    Generates a proctored 10-Question Technical Assessment tailored to:
    - Job role & department (job_title, department, job_description)
    - Job level / experience tier (Junior, Mid, Senior, Lead)
    - Candidate resume & skills blended with job requirements
    Per PRD Section 4.2: 7 MCQs + 2 Scenarios + 1 Practical Exercise.
    """
    req_skills = [s.strip() for s in (request.required_skills or []) if str(s).strip()]
    cand_skills = [s.strip() for s in (request.candidate_skills or []) if str(s).strip()]

    # Blend job-required skills with candidate resume skills (preserving order, deduplicated)
    seen = set()
    blended_skills: List[str] = []
    for s in req_skills + cand_skills:
        key = s.lower()
        if key not in seen:
            seen.add(key)
            blended_skills.append(s)

    if not blended_skills:
        blended_skills = ["React", "TypeScript", "Node.js", "System Design", "SQL"]

    req_lower = {s.lower() for s in req_skills}
    matched_skills = [s for s in cand_skills if s.lower() in req_lower]
    candidate_extra_skills = [s for s in cand_skills if s.lower() not in req_lower]

    primary_skill = blended_skills[0]
    secondary_skill = blended_skills[1] if len(blended_skills) > 1 else primary_skill
    tertiary_skill = blended_skills[2] if len(blended_skills) > 2 else secondary_skill
    resume_focus_skill = (
        matched_skills[0]
        if matched_skills
        else (candidate_extra_skills[0] if candidate_extra_skills else primary_skill)
    )

    job_title = request.job_title or "Software Engineer"
    department = request.department or "Engineering"
    tier = _normalize_tier(request.experience_tier, request.candidate_experience)
    tier_label = {
        "junior": "Junior / Entry-Level",
        "mid": "Mid-Level",
        "senior": "Senior",
        "lead": "Lead / Staff",
    }[tier]
    resume_context = (request.resume_summary or "").strip()
    resume_hint = (
        f" Drawing on your background ({resume_context[:140]}),"
        if resume_context
        else f" Given your experience with {resume_focus_skill},"
    )

    mcq_bank: List[Dict[str, Any]] = [
        {
            "tiers": ("junior", "mid"),
            "type": "mcq",
            "points": 10,
            "question": f"For a {tier_label} {job_title} role working with {primary_skill}, how should you prevent unnecessary sub-component re-evaluations or redundant work?",
            "options": [
                "By invoking deep object comparisons on every render cycle synchronously",
                "Using memoization primitives and stable callback references",
                "By storing all transient UI state inside global immutable stores",
                "Disabling reconciliation or caching passes entirely",
            ],
            "correct_option_index": 1,
            "explanation": "Memoization and stable callback references minimize redundant reconciliations and unnecessary work.",
        },
        {
            "tiers": ("junior", "mid"),
            "type": "mcq",
            "points": 10,
            "question": f"When debugging an unexpected 400 vs 500 error in a {secondary_skill} API endpoint for {job_title}, which distinction is accurate?",
            "options": [
                "4xx indicates a client request/validation error, whereas 5xx indicates an unhandled server-side failure",
                "Both 4xx and 5xx mean the database is offline",
                "4xx errors are automatically retried by browsers, while 5xx errors are cached by CDNs",
                "5xx errors only occur when CORS headers are missing",
            ],
            "correct_option_index": 0,
            "explanation": "HTTP 4xx codes represent client/input issues while 5xx codes indicate server processing failures.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": f"When configuring asynchronous pipelines or APIs in {secondary_skill}, what is the optimal pattern to handle rate-limiting and service degradation?",
            "options": [
                "Exponential backoff with randomized jitter and circuit breaker protection",
                "Immediate tight-loop retrying until an HTTP 200 is received",
                "Ignoring 429 status codes and re-routing to fallback mirrors without delay",
                "Terminating the server process immediately to trigger an orchestrator restart",
            ],
            "correct_option_index": 0,
            "explanation": "Exponential backoff combined with jitter prevents thundering herd problems, and circuit breakers stop cascade failures.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": "What is the primary benefit of connection pooling in high-throughput PostgreSQL / relational database architectures?",
            "options": [
                "It enables schema migrations without acquiring table locks",
                "It eliminates the TLS certificate handshake overhead",
                "It reuses existing established backend TCP connections, avoiding expensive process fork overhead",
                "It compresses table columns on disk in real time",
            ],
            "correct_option_index": 2,
            "explanation": "Connection pools maintain open backend processes, preventing the high CPU and memory overhead of creating a new socket connection per query.",
        },
        {
            "tiers": ("junior", "mid", "senior"),
            "type": "mcq",
            "points": 10,
            "question": "Which HTTP security header is critical to prevent Cross-Site Scripting (XSS) by restricting where scripts, styles, and media can load from?",
            "options": [
                "Strict-Transport-Security (HSTS)",
                "Content-Security-Policy (CSP)",
                "X-Frame-Options",
                "Access-Control-Allow-Origin",
            ],
            "correct_option_index": 1,
            "explanation": "Content-Security-Policy restricts executable scripts and resource origins, providing robust defense against XSS.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": f"When scaling {resume_focus_skill} services in {department}, which caching strategy ensures database updates promptly invalidate stale read-replicas?",
            "options": [
                "Write-behind (deferred asynchronous) caching",
                "Write-through caching with proactive cache key invalidation / Redis PUB/SUB",
                "Client-side local storage memoization without TTLs",
                "DNS round-robin routing with sticky sessions",
            ],
            "correct_option_index": 1,
            "explanation": "Write-through caching ensures cache updates happen simultaneously with database writes, preventing stale reads.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": "In microservices architectures, what is the role of an Idempotency Key in payment and order processing POST endpoints?",
            "options": [
                "It encrypts the payload using asymmetric public keys",
                "It guarantees that duplicate network transmissions result in only a single business transaction execution",
                "It bypasses the API Gateway authentication layer for trusted partners",
                "It compresses large JSON payloads into Protocol Buffers",
            ],
            "correct_option_index": 1,
            "explanation": "An idempotency key ensures that if a network failure causes a client retry, the server recognizes the duplicate and avoids executing twice.",
        },
        {
            "tiers": ("junior", "mid", "senior"),
            "type": "mcq",
            "points": 10,
            "question": "What is the purpose of Docker multi-stage builds in production deployment pipelines?",
            "options": [
                "To deploy containers simultaneously to multiple cloud providers",
                "To isolate compile-time tooling from the final lightweight, hardened runtime image",
                "To automatically scale container CPU limits horizontally",
                "To run automated integration tests inside the production container",
            ],
            "correct_option_index": 1,
            "explanation": "Multi-stage builds leave compilers and dev dependencies behind, drastically reducing image size and attack surface.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": f"When designing APIs for {secondary_skill} services, why is keyset (cursor) pagination preferred over OFFSET pagination on large datasets?",
            "options": [
                "Cursor pagination avoids linear row scanning (O(N)) and prevents skipped/duplicated rows during concurrent inserts",
                "Cursor pagination automatically encrypts primary keys in transit",
                "OFFSET pagination cannot be combined with ORDER BY clauses",
                "Cursor pagination caches entire tables in browser localStorage",
            ],
            "correct_option_index": 0,
            "explanation": "Keyset pagination uses indexed seek predicates, maintaining constant query latency even on deep pages.",
        },
        {
            "tiers": ("senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": "How should HMAC-SHA256 request signatures be compared on the server to prevent timing side-channel attacks?",
            "options": [
                "Using strict equality (=== / ==) after converting both hashes to lowercase",
                "Using a constant-time comparison function (e.g. hmac.compare_digest / crypto.timingSafeEqual)",
                "Comparing only the first 8 hex characters for faster throughput",
                "Decrypting the HMAC digest back to plaintext before comparison",
            ],
            "correct_option_index": 1,
            "explanation": "Constant-time comparison prevents attackers from inferring signature bytes based on early-exit comparison latency.",
        },
        {
            "tiers": ("senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": f"In {tertiary_skill} deployments, what is the primary advantage of blue-green deployment over in-place rolling updates?",
            "options": [
                "It eliminates the need for automated health checks",
                "It enables instant traffic rollback to an untouched, warmed previous environment if anomalies appear",
                "It halves cloud compute costs by shutting down all staging nodes",
                "It bypasses database schema compatibility requirements",
            ],
            "correct_option_index": 1,
            "explanation": "Blue-green deployments keep the prior environment intact so traffic can switch back immediately on regression.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": "Which indexing strategy best accelerates JSONB containment queries (@>) in PostgreSQL?",
            "options": [
                "B-Tree index on the raw text representation",
                "GIN (Generalized Inverted Index) on the JSONB column",
                "Hash index on the primary key only",
                "BRIN index on a boolean status flag",
            ],
            "correct_option_index": 1,
            "explanation": "GIN indexes index keys and values inside JSONB documents, making @> containment lookups fast.",
        },
        {
            "tiers": ("junior", "mid", "senior"),
            "type": "mcq",
            "points": 10,
            "question": "Why should HttpOnly, Secure, and SameSite attributes be set on authentication session cookies?",
            "options": [
                "To allow client-side JavaScript to read and refresh the JWT directly",
                "To block XSS scripts from reading tokens and mitigate CSRF cross-site cookie transmission",
                "To compress cookie payloads using Brotli before sending headers",
                "To share session cookies across unrelated third-party domains",
            ],
            "correct_option_index": 1,
            "explanation": "HttpOnly blocks document.cookie access, Secure enforces HTTPS, and SameSite restricts cross-origin CSRF vectors.",
        },
        {
            "tiers": ("junior", "mid"),
            "type": "mcq",
            "points": 10,
            "question": f"What is the recommended way to prevent SQL or NoSQL injection in {primary_skill} / {secondary_skill} applications?",
            "options": [
                "Use parameterized queries / prepared statements and strict schema validation before database calls",
                "Strip single quotes from user input on the frontend only",
                "Base64-encode all query parameters inside SQL strings",
                "Rely solely on database read-replicas for user inputs",
            ],
            "correct_option_index": 0,
            "explanation": "Parameterized queries separate code from data so user input can never alter query structure.",
        },
        {
            "tiers": ("senior", "lead"),
            "type": "mcq",
            "points": 10,
            "question": "In distributed tracing (OpenTelemetry), what propagates a request's identity across HTTP service boundaries?",
            "options": [
                "W3C traceparent / tracestate headers carrying trace-id and span-id",
                "The server's local PID written to stdout",
                "A client-side User-Agent string",
                "The TLS session ticket alone",
            ],
            "correct_option_index": 0,
            "explanation": "The W3C traceparent header links child spans across microservices into a single end-to-end trace.",
        },
    ]

    scenario_bank: List[Dict[str, Any]] = [
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "scenario",
            "points": 15,
            "scenario": (
                f"As a {tier_label} {job_title} in {department},{resume_hint} you are handling a 10x traffic spike on a "
                f"{primary_skill} submission endpoint where database write IOPS hit 95% capacity, causing HTTP 504 timeouts."
            ),
            "question": (
                "Describe how you would architect an immediate mitigation and long-term asynchronous queue pipeline "
                "(e.g., BullMQ, Redis, or Kafka) to decouple incoming HTTP submissions from database writes while ensuring zero data loss."
            ),
            "rubric": "Evaluates understanding of message queues, asynchronous task workers, backpressure management, and database connection pooling.",
        },
        {
            "tiers": ("senior", "lead"),
            "type": "scenario",
            "points": 15,
            "scenario": (
                f"In this {tier_label} {job_title} role, an enterprise client requests parsing and vectorizing candidate resumes "
                f"and matching them across 50,000 dossiers in under 500ms using {resume_focus_skill} and {secondary_skill}."
            ),
            "question": (
                "Explain the data architecture you would select (e.g. pgvector, Pinecone, or Milvus), indexing strategies "
                "(IVFFlat vs HNSW), and how you would balance similarity precision against query latency."
            ),
            "rubric": "Evaluates knowledge of vector embeddings, indexing algorithms (HNSW vs IVFFlat), and memory-efficient search architecture.",
        },
        {
            "tiers": ("junior", "mid", "senior"),
            "type": "scenario",
            "points": 15,
            "scenario": (
                f"For the {job_title} ({tier_label}) position in {department}, your {primary_skill} and {secondary_skill} "
                "service integrates an external AI/LLM API that intermittently takes 12-20 seconds or returns 429 rate-limit errors."
            ),
            "question": (
                "Design a resilient orchestration layer covering timeouts, bounded concurrency, circuit breaking, deterministic fallback, "
                "and response caching without leaking sensitive PII to third-party logs."
            ),
            "rubric": "Evaluates circuit breakers, latency budgets, PII redaction, and graceful degradation.",
        },
        {
            "tiers": ("junior", "mid"),
            "type": "scenario",
            "points": 15,
            "scenario": (
                f"Security review on a {department} service for {job_title} ({tier_label}) flags that endpoints rely solely on "
                "client-supplied IDs without ownership verification (BOLA/IDOR risk)."
            ),
            "question": (
                "Walk through how you would enforce object-level authorization, CSRF protection, and safe error handling "
                "without degrading read latency."
            ),
            "rubric": "Evaluates RBAC/ABAC enforcement, BOLA/IDOR remediation, and defense-in-depth API design.",
        },
        {
            "tiers": ("senior", "lead"),
            "type": "scenario",
            "points": 15,
            "scenario": (
                f"As {tier_label} {job_title}, a zero-downtime schema migration is needed on a 40-million-row Postgres table "
                f"backing your {resume_focus_skill} workflows 24/7."
            ),
            "question": (
                "Detail the expand-and-contract migration steps, lock-timeout guards, backfill batching, and rollback plan "
                "to avoid blocking production queries."
            ),
            "rubric": "Evaluates lock-safe DDL practices, expand/contract pattern, batched backfills, and backward compatibility.",
        },
    ]

    practical_bank: List[Dict[str, Any]] = [
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "practical",
            "points": 20,
            "title": f"[{tier_label}] High-Throughput Task Batcher in {primary_skill}",
            "instructions": (
                f"Tailored for {job_title} ({department}): Implement `createBatcher(batchHandler, maxBatchSize, delayMs)` "
                "that gathers individual incoming requests and executes them in a single batch once `maxBatchSize` is reached or `delayMs` elapses, "
                "resolving each individual caller's promise with its respective result."
            ),
            "starter_code": (
                "function createBatcher(batchHandler, maxBatchSize = 10, delayMs = 50) {\n"
                "  let queue = [];\n"
                "  let timer = null;\n\n"
                "  function flush() {\n"
                "    // TODO: Execute batchHandler with collected items and resolve respective promises\n"
                "  }\n\n"
                "  return function enqueue(item) {\n"
                "    return new Promise((resolve, reject) => {\n"
                "      // TODO: Add item with resolve/reject callbacks and trigger flush if threshold met\n"
                "    });\n"
                "  };\n"
                "}\n"
            ),
            "solution_rubric": "Evaluates Promise orchestration, closure state management, timer clearing, and batch error propagation.",
        },
        {
            "tiers": ("junior", "mid", "senior"),
            "type": "practical",
            "points": 20,
            "title": f"[{tier_label}] Sliding-Window Rate Limiter for {secondary_skill}",
            "instructions": (
                f"Tailored for {job_title} ({resume_focus_skill}): Implement `createRateLimiter(limit, windowMs)` returning an `allow(clientKey, nowMs)` "
                "function that permits at most `limit` requests in any rolling `windowMs` interval and evicts expired timestamps to prevent memory leaks."
            ),
            "starter_code": (
                "function createRateLimiter(limit = 5, windowMs = 60000) {\n"
                "  const buckets = new Map();\n\n"
                "  return function allow(clientKey, nowMs = Date.now()) {\n"
                "    // TODO: Prune expired timestamps outside [nowMs - windowMs, nowMs] and enforce limit\n"
                "  };\n"
                "}\n"
            ),
            "solution_rubric": "Evaluates sliding-window correctness, O(k) pruning, edge-case boundary timestamps, and memory hygiene.",
        },
        {
            "tiers": ("mid", "senior", "lead"),
            "type": "practical",
            "points": 20,
            "title": f"[{tier_label}] Bounded Concurrency Async Pool in {primary_skill}",
            "instructions": (
                f"Tailored for {job_title}: Implement `mapWithConcurrency(items, workerFn, concurrency)` that processes all `items` through "
                "`workerFn` with at most `concurrency` active promises at any moment, preserving the original output order."
            ),
            "starter_code": (
                "async function mapWithConcurrency(items, workerFn, concurrency = 4) {\n"
                "  const results = new Array(items.length);\n"
                "  // TODO: Dispatch at most `concurrency` workers and preserve input index order\n"
                "  return results;\n"
                "}\n"
            ),
            "solution_rubric": "Evaluates async worker pools, index preservation, error handling, and empty/small-array edge cases.",
        },
        {
            "tiers": ("junior", "mid"),
            "type": "practical",
            "points": 20,
            "title": f"[{tier_label}] TTL LRU Cache for {resume_focus_skill}",
            "instructions": (
                f"Tailored for {job_title} ({department}): Implement a bounded `TtlLruCache(maxEntries, ttlMs)` with `get(key)` and `set(key, value)` "
                "that evicts expired entries on read and evicts the least-recently-used entry when capacity is exceeded."
            ),
            "starter_code": (
                "class TtlLruCache {\n"
                "  constructor(maxEntries = 100, ttlMs = 30000) {\n"
                "    this.maxEntries = maxEntries;\n"
                "    this.ttlMs = ttlMs;\n"
                "    this.store = new Map();\n"
                "  }\n\n"
                "  get(key) {\n"
                "    // TODO: Return value if present and unexpired, refreshing LRU position\n"
                "  }\n\n"
                "  set(key, value) {\n"
                "    // TODO: Insert/update entry with expiry and evict LRU if above maxEntries\n"
                "  }\n"
                "}\n"
            ),
            "solution_rubric": "Evaluates Map insertion-order LRU mechanics, TTL expiration checks, and O(1) operations.",
        },
    ]

    selected_mcqs = [_shuffle_mcq_options(q) for q in _select_for_tier(mcq_bank, tier, 7)]
    selected_scenarios = [
        {k: v for k, v in q.items() if k != "tiers"}
        for q in _select_for_tier(scenario_bank, tier, 2)
    ]
    selected_practical = [
        {k: v for k, v in q.items() if k != "tiers"}
        for q in _select_for_tier(practical_bank, tier, 1)
    ]

    combined = selected_mcqs + selected_scenarios + selected_practical
    questions: List[Dict[str, Any]] = []
    for idx, q in enumerate(combined, start=1):
        questions.append({"id": f"q{idx}", **q})

    total_points = sum(q.get("points", 10) for q in questions)

    return {
        "success": True,
        "test_id": f"tw_eval_{request.job_id}_{int(time.time() * 1000)}",
        "job_id": request.job_id,
        "job_title": request.job_title,
        "experience_tier": tier_label,
        "blended_skills": blended_skills[:8],
        "passing_threshold": request.passing_threshold or 75,
        "time_limit_minutes": request.time_limit_minutes or 20,
        "total_points": total_points,
        "questions": questions,
    }
