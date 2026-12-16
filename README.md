# PAVEMENT-PINN

PAVEMENT-PINN helps residents report damaged roads and helps public works teams review reports, plan repairs, and track outcomes. The application combines computer vision, pavement engineering models, and human review.

## Fake GPS & Anti-Spoofing showcase

The location-integrity flow records browser location samples, creates a server-side shadow assessment, explains unavailable signals to residents, and gives authorized reviewers evidence and review actions. Browser GPS is treated as an unverified claim. The flow does not claim that a browser can prove genuine GPS or detect Android mock locations.

See [the concise before/after summary and final results](docs/SHOWCASE_FAKE_GPS_ANTI_SPOOFING.md).

![Citizen location signal unavailable](docs/anti-spoofing-ui-evidence/citizen-signal-unavailable.png)

## Signed, publicly checkable audit trail

Every case action is an Ed25519-signed, hash-chained event under an RFC 6962 Merkle tree, with
signed checkpoints, consistency proofs, a public transparency API, an offline verifier
(`npm run audit:verify`) and optional OpenTimestamps anchoring into Bitcoin. The report
verification page re-checks the proofs in the reader's browser. See
[docs/AUDIT_TRANSPARENCY.md](docs/AUDIT_TRANSPARENCY.md).

Repeatable tamper-evidence demo (one case to a signed PDF, then a one-byte change that the offline
verifier catches at the right event): `npm run demo:audit`, walkthrough in Indonesian in
[docs/DEMO_AUDIT_ID.md](docs/DEMO_AUDIT_ID.md), example output in `samples/`.

## Run locally

Requirements: Node.js 20 or newer and npm (Python 3.11+ for the optional inference service).

```bash
npm install
npm run dev          # app + API
npm run lint && npm test && npm run build
```

Optional AI service (computer vision + pavement physics):

```bash
cd inference
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt     # torch / openvino-genai are only needed for PINN-1 and the local SLM
python -m uvicorn app.main:app --port 8100
```

### Windows notes (tested on a laptop and a PC, 2026-11)

- Activate the inference environment with `.\.venv\Scripts\Activate.ps1` (run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned` first if it is blocked), and start `uvicorn` from inside the `inference/` folder. Starting it from the project root fails with `No module named 'app'`.
- Do not copy `.venv`, `node_modules` or `.data` from another computer. Recreate the virtual environment, run `npm install` again, and create a fresh data folder; a data folder from another host carries that host's lock and key files and the server refuses to start on it.
- Use a project path without spaces where possible (for example `C:\Projects\pavement-pinn`).
- **"Server tidak dapat dihubungi, sesi belum dapat diperiksa"**: the default base path is `/PavementPinn/` (built for GitHub Pages), so the browser calls `/PavementPinn/api/...`, receives the SPA HTML instead of JSON and reports the server as unreachable. Start the app with the base path set to `/`:

  ```powershell
  $env:VITE_BASE_PATH="/"
  npm run dev -- --independent --data-dir .data/cek-manual --port 3300
  ```

  Check before opening the browser: `curl.exe -s http://localhost:3300/ | Select-String "main.tsx"` must show `src="/src/main.tsx"` without `/PavementPinn/`, and `/api/auth/me` must return `401 application/json`.
- Create the test accounts once with `npx tsx scripts/v6-create-workspaces.ts .data/cek-manual`. The sign-in codes and PINs are written to `.data/cek-manual/test-access.local.json`; never share or commit that file.
- Run three processes side by side: the inference service (port 8100), the app (port 3300 in the command above), and a free terminal for checks.

Production on one VPS with Docker (HTTPS, audit key as a Docker secret): see
[docs/DEPLOY_ID.md](docs/DEPLOY_ID.md) and the operator handoff
[docs/HANDOFF_VPS_ID.md](docs/HANDOFF_VPS_ID.md) (Indonesian).

| Script | What it does |
| --- | --- |
| `npm run verify:all` | Proves every flow: lint, typecheck, unit/integration tests, pytest, production build, three Playwright suites against `dist/server.cjs` + the real inference service, a resilience stage and a smoke test. Writes [verification/RINGKASAN.md](verification/RINGKASAN.md) and the evidence in `verification/`. |
| `npm run smoke -- https://domain [--expect-key <sha256>]` | Post-deploy check from outside: health, reference data, signed tree head, chain, SPA, demo logins closed. |
| `npm run bootstrap:agency -- --id … --name … --kind … --region … --authority … --jurisdiction "…" --om-name "…"` | Creates an agency and its first Operations Manager; the sign-in code is printed once (in Docker: `node dist/bootstrap-agency.cjs`). |
| `npm run demo:audit` | Repeatable tamper-evidence demo. |

The owner's click-by-click check: [docs/CEK_MANUAL_ID.md](docs/CEK_MANUAL_ID.md).

Open the local URL printed by Vite. Configure optional inference or external services through the environment variables described in `.env.example`. Secrets belong on the server and must not be placed in browser variables.

## Deployment status (updated 2026-12-16)

Target: one VPS running Docker Compose (`app`, `inference`, `caddy`) with automatic HTTPS on `pavementpinn.com`. HTTPS is required because browsers only allow camera and GPS on secure origins.

**Server checked**

| Item | Result | Minimum in DEPLOY_ID.md |
| --- | --- | --- |
| OS | Ubuntu 26.04.1 LTS | 22.04 / 24.04 (26.04 is not a documented tested version) |
| CPU | 4 vCPU, x86_64, KVM | 4 vCPU x86-64 |
| RAM | 7.7 GiB | 8 GB (no margin) |
| Disk | 48 GB, 46 GB free | 40 GB |
| Access | SSH with sudo, outbound internet to GitHub works | required |

**Done**

- Domain target: `pavementpinn.com`. Verify its `A` record points to the VPS before starting Caddy; `www.pavementpinn.com` is not served by the current Caddy configuration.
- Firewall (UFW) is active with only OpenSSH, 80/tcp and 443/tcp allowed.
- Docker 29.10.1 and Docker Compose v5.8.1 are installed.
- Existing VPS checkout: `/opt/pavement-pinn` is still at tag `v1.0.0-rc2` (commit `0eaa3e1`), not this private fork's current branch. Before deploying this repo, replace/update that checkout using the read-only deploy-key steps in [docs/DEPLOY_ID.md](docs/DEPLOY_ID.md#3-ambil-kode).
- `docker-compose.yml` passes `.env` to the `app` service through `env_file`, so `SESSION_SECRET`, `PUBLIC_URL`, `DEMO_AUTH` and `OTS_ENABLED` reach the application. Only `caddy` publishes ports; `inference` is reachable only inside the Compose network.

**Remaining, in order**

1. Confirm the `volumes:` block in `docker-compose.yml` declares both `caddy_data` and `v5_deletion_ledger`.
2. Confirm the `Dockerfile` builds with `VITE_BASE_PATH=/`, and that the server `.env` has no `VITE_BASE_PATH` line and exactly one each of `DOMAIN=pavementpinn.com`, `SESSION_SECRET`, `DEMO_AUTH=false`, `PUBLIC_URL=https://pavementpinn.com` (no trailing slash) and `OTS_ENABLED=false`. No spaces around `=`, and no `#` text left uncommented.
3. Create the audit signing key (`secrets/audit_signing_key.pem`, mode 400) and back it up off the server. It cannot be recreated.
4. Build inside `tmux` so an SSH drop does not kill it: `docker compose build 2>&1 | tee build.log` (10 to 30 minutes).
5. Create the deletion ledger once, before the first start (otherwise the server stops with `CASE_DELETION_LEDGER_MISSING`).
6. Start with `docker compose -f docker-compose.yml -f docker-compose.audit-key.yml up -d`, only after DNS resolves correctly, and check the Caddy log for the certificate. Do not retry `up` repeatedly; repeated failed certificate attempts can trigger Let's Encrypt rate limits.
7. Create the first Operations Manager with `bootstrap-agency` (the sign-in code is shown once), record the audit-key fingerprint, then run `npm run smoke -- https://pavementpinn.com --expect-key <fingerprint>` from another machine.
8. Test from a phone on mobile data: sign in, then file a report with a photo (camera and GPS over HTTPS).
9. Generate a PDF from a test case, scan its QR code with a phone and verify it (see [PDF reports](#pdf-reports-generate-download-verify)). This has not been tested inside Docker yet.
10. Replace the shared team SSH key with a personal key, and set up daily off-server backups of `data/`, `secrets/`, `.env` and the deletion-ledger volume (see `docs/HANDOFF_VPS_ID.md` section 6).

**Operational notes**

- If SSH drops (`client_loop: send disconnect: Connection reset`), nothing on the server is lost; reconnect and resume. Add `ServerAliveInterval 30` to the SSH config and run long steps in `tmux` (`tmux attach -t build -d` to return).
- Never put `.env`, `secrets/`, `data/` or SSH keys in git, screenshots or chat. A `SESSION_SECRET` that has been shown anywhere must be regenerated.
- Other roles (inspector, supervisor, approver, auditor, contractor) are created by the Operations Manager from the Team & Codes menu. The proposer and approver of a plan must be different people.
- A report only reaches an agency whose `--jurisdiction` contains the reporter's location, so test from inside the configured region.

## PDF reports: generate, download, verify

Staff can turn a case into a signed audit PDF and anyone can check that a PDF is genuine. The PDF is built on the server by printing an HTML template with headless Chromium, so Chromium must be available wherever the server runs.

**Generate and download (staff)**

1. Sign in with a staff code and PIN and take a case through the workflow: accept, inspect, plan, approval by a different person than the proposer, work order. The click-by-click path is in [docs/CEK_MANUAL_ID.md](docs/CEK_MANUAL_ID.md), sections 3 to 7.
2. Use **Buat PDF** on the case to render the report, then download it from the browser. Use **Periksa keasliannya** to check it straight away.
3. Each PDF carries the case hashes, a QR code, and the fingerprint (SHA-256) of the audit signing key. Correcting a case adds a new event; it never edits an old one.

**Verify (anyone)**

- Scan the QR code, or open the verification page of the deployment. The page re-checks the signed checkpoint and the inclusion proofs in the reader's own browser (see [docs/AUDIT_TRANSPARENCY.md](docs/AUDIT_TRANSPARENCY.md)).
- Offline: `npm run audit:verify`. Repeatable demo of a one-byte change being caught: `npm run demo:audit` ([docs/DEMO_AUDIT_ID.md](docs/DEMO_AUDIT_ID.md)).
- After a deploy, `npm run smoke -- https://<domain> --expect-key <fingerprint>` confirms that the server signs with the key whose fingerprint is printed on the PDFs. On the Docker server, read the fingerprint with:

  ```bash
  docker compose exec app node -e "const c=require('crypto');const k=c.createPublicKey(c.createPrivateKey(require('fs').readFileSync(process.env.AUDIT_SIGNING_KEY_FILE||'/data/v5/signing-key.pem')));console.log(c.createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex'))"
  ```

- What a successful check proves: the document has not changed since it was issued and the records it uses were in the log at that time. It does not prove that the field observations are correct; the agency still verifies on site.

**Server settings that affect PDFs**

| Setting | Why it matters |
| --- | --- |
| `PUBLIC_URL` (for example `https://pavementpinn.com`, no trailing slash) | Used for the QR code. If it is empty or wrong, QR codes point to the wrong address. Old PDFs keep the address they were printed with, so use a fixed domain rather than a temporary tunnel address. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE` | Path to Chrome/Chromium when running without Docker, for example `C:\Program Files\Google\Chrome\Application\chrome.exe`. Without it **Buat PDF** fails. Set it before `npm run dev` or `npm start`. The Docker image is meant to ship its own Chromium. |
| Audit signing key (`secrets/audit_signing_key.pem`) | Its fingerprint is printed on every PDF. Back it up off the server; if it is lost it cannot be recreated and earlier PDFs can no longer be matched to a key. |
| Persistent `data/` and the deletion-ledger volume | The PDF is rebuilt from the case history; do not edit or delete `data/`. |

**Troubleshooting**

| Symptom | Likely cause |
| --- | --- |
| **Buat PDF** fails when running without Docker | `PLAYWRIGHT_CHROMIUM_EXECUTABLE` is not set or points to the wrong path |
| **Buat PDF** fails in Docker | Chromium inside the container has not been built and run yet; check `docker compose logs app` and send the error |
| The QR code opens the wrong site | `PUBLIC_URL` is wrong or was changed after the PDF was issued |
| A PDF reports "different from the issued document" | The file was changed after issue (this is the expected tamper-evidence result), or it is an older version that has been superseded |

**Not yet validated:** PDF printing in the Docker container, scanning the QR code from a printed copy, and the whole PDF flow on the production server. The flow has passed the developers' automated checks on their own machine.

## Reference data

Price, wage and office-directory tables live in `docs/v5` and `docs/v6`. This repository ships a
reconstructed partial pack; see [docs/REFERENCE_DATA.md](docs/REFERENCE_DATA.md). Missing tables
never stop the server; `GET /api/health/reference-data` lists them.

## Project areas

- `src/` — web application and user workflows
- `server/` — API, report workflow, and location-integrity assessment
- `inference/` — image and pavement-model services
- `tests/` — unit, integration, and browser tests
- `docs/` — audit transparency, reference data, improvement log ([docs/IMPROVEMENTS_2026-11.md](docs/IMPROVEMENTS_2026-11.md))
- `CLAUDE.md` — working rules for AI coding assistants

## Validation boundary

The final browser workflow passed its reported checks with conditions. Native Android mock-location detection, physical-device coverage, live provider verification, and a field pilot are not validated. The location assessment is shadow-only and does not reject reports or determine road-damage severity.

Not yet validated on the target server (as of 2026-12-16): `docker compose build` and start-up (the developers' own documents say it was never run), Ubuntu 26.04 compatibility, PDF printing inside the container, camera and GPS on a real phone over HTTPS, QR scanning from a printed PDF, OpenTimestamps (disabled in the server configuration), and the optional CLIP, SLM and PINN-1 models, which are not in git. The reference data is a partial pack and `GEMINI_API_KEY` is empty, so cost estimates and Gemini-backed features may be incomplete. Treat the first deployment as a trial, not a guaranteed production release.