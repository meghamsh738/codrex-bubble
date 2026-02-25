# Codex Bubble Visualizer

A local web app for visualizing Codex (or any CLI command) activity as a bubble graph.

It renders:
- sessions
- prompts
- command/tool activity
- file reads/writes (heuristic inference)
- spawned/completed agents (heuristic inference)
- final responses

Trace data is stored locally as JSONL files in:
- `trace-storage/sessions/`

This project was created in your requested E: drive folder:
- `E:\Coding Projects\codex-bubble-visualizer`

## Screenshots

Default replay view:

![Replay default view](docs/screenshots/replay-default.png)

Graph-focused view (Timeline + Details hidden):

![Replay graph-only view](docs/screenshots/replay-graph-only.png)

## Quick Start

1. Install dependencies

```bash
npm install
```

2. Start the UI and trace server together

```bash
npm run dev
```

3. Open the app

```txt
http://localhost:5173
```

4. Click `Replay Demo Session` to verify the graph is working.

## Real Tracing (CLI Wrapper)

Run any command through the trace wrapper and stream events into the visualizer:

```bash
npm run trace:command -- echo "hello from traced command"
```

Trace a Codex invocation (server must already be running via `npm run dev` or `npm run dev:trace`):

```bash
npm run trace:command -- --codex "scan the repo and explain the architecture"
```

You can also trace an explicit command:

```bash
npm run trace:command -- codex "add unit tests for utils"
```

Useful options:

```bash
npm run trace:command -- --server http://localhost:4317 --session-id my-session --cwd /path/to/repo --profile codex -- codex "..."
```

Notes:
- The wrapper emits real command lifecycle and stdout/stderr events.
- `--codex` mode automatically uses the `codex` inference profile unless you override it.
- File/agent bubbles are inferred heuristically from output lines, so they depend on the command’s text output format.
- This does not expose hidden chain-of-thought.

## Separate Processes

Start only the trace server:

```bash
npm run dev:trace
```

Start only the web UI:

```bash
npm run dev:web
```

## Scripts

- `npm run dev` - run trace server + Vite UI
- `npm run dev:trace` - run trace server only
- `npm run dev:web` - run Vite UI only
- `npm run trace:command -- <cmd...>` - run and trace a command
- `npm run lint` - lint code
- `npm run test:unit:ci` - run unit tests once
- `npm run build` - typecheck + production build

## API Endpoints (Local)

- `GET /api/health`
- `GET /api/sessions`
- `GET /api/sessions/:id/events`
- `POST /api/demo/replay`
- `POST /api/events` (single event or array of events)

## Current Limitations

- The graph layout is a lightweight tree layout and may get crowded for very large sessions.
- Inferred file/tool/agent events are best-effort and may miss or misclassify lines from custom CLIs.
- Session storage is append-only JSONL; there is no cleanup UI yet.
