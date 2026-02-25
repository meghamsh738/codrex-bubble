import type { TraceEvent, TraceEventType, TraceStatus } from './traceTypes'

type EventSeed = {
  id: string
  type: TraceEventType
  offsetMs: number
  label: string
  parentId?: string
  actorId?: string
  status?: TraceStatus
  data?: Record<string, unknown>
}

function toIso(baseTime: Date, offsetMs: number): string {
  return new Date(baseTime.getTime() + offsetMs).toISOString()
}

export function createDemoSessionEvents(
  sessionId: string,
  baseTime: Date = new Date(),
): TraceEvent[] {
  const seeds: EventSeed[] = [
    {
      id: 'session-root',
      type: 'session_started',
      offsetMs: 0,
      label: 'Session started',
      status: 'running',
      data: {
        cwd: 'E:\\Coding Projects\\codex-bubble-visualizer',
      },
    },
    {
      id: 'prompt-1',
      type: 'prompt_received',
      offsetMs: 650,
      parentId: 'session-root',
      actorId: 'main',
      label: 'User prompt',
      data: {
        text: 'Build a Codex bubble visualizer MVP with session, agent, and file bubbles.',
      },
    },
    {
      id: 'update-plan',
      type: 'assistant_update',
      offsetMs: 1200,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Planning implementation',
      data: {
        text: 'Scaffold app, add trace server, render React Flow bubbles, and wire a demo replay endpoint.',
      },
    },
    {
      id: 'tool-read',
      type: 'tool_started',
      offsetMs: 1800,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Inspect scaffold files',
      status: 'running',
      data: {
        tool: 'exec_command',
        cmd: 'rg --files src',
      },
    },
    {
      id: 'file-read-app',
      type: 'file_read',
      offsetMs: 2050,
      parentId: 'tool-read',
      actorId: 'main',
      label: 'Read src/App.tsx',
      data: {
        path: 'src/App.tsx',
        bytes: 2231,
      },
    },
    {
      id: 'file-read-css',
      type: 'file_read',
      offsetMs: 2260,
      parentId: 'tool-read',
      actorId: 'main',
      label: 'Read src/App.css',
      data: {
        path: 'src/App.css',
        bytes: 914,
      },
    },
    {
      id: 'tool-read-done',
      type: 'tool_finished',
      offsetMs: 2480,
      parentId: 'tool-read',
      actorId: 'main',
      label: 'Inspect scaffold files',
      status: 'success',
      data: {
        durationMs: 680,
      },
    },
    {
      id: 'agent-tests',
      type: 'agent_spawned',
      offsetMs: 2900,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Spawn tests agent',
      status: 'running',
      data: {
        agentId: 'agent:tests-1',
        purpose: 'Set up Vitest unit checks',
      },
    },
    {
      id: 'agent-tests-update',
      type: 'agent_update',
      offsetMs: 3510,
      parentId: 'agent-tests',
      actorId: 'agent:tests-1',
      label: 'Add Vitest config',
      data: {
        text: 'Configured vite test block, setup file, and mapping tests.',
      },
    },
    {
      id: 'agent-tests-done',
      type: 'agent_completed',
      offsetMs: 4370,
      parentId: 'agent-tests',
      actorId: 'agent:tests-1',
      label: 'Tests agent completed',
      status: 'success',
      data: {
        filesTouched: 3,
      },
    },
    {
      id: 'cmd-server-start',
      type: 'command_started',
      offsetMs: 5000,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Start trace server',
      status: 'running',
      data: {
        cmd: 'npm run dev:trace',
        workdir: 'E:\\Coding Projects\\codex-bubble-visualizer',
      },
    },
    {
      id: 'cmd-server-stdout',
      type: 'command_stdout',
      offsetMs: 5380,
      parentId: 'cmd-server-start',
      actorId: 'main',
      label: 'Trace server stdout',
      data: {
        text: 'Trace server listening on http://localhost:4317',
      },
    },
    {
      id: 'cmd-server-finished',
      type: 'command_finished',
      offsetMs: 5630,
      parentId: 'cmd-server-start',
      actorId: 'main',
      label: 'Start trace server',
      status: 'success',
      data: {
        exitCode: 0,
        durationMs: 630,
      },
    },
    {
      id: 'tool-write-ui',
      type: 'tool_started',
      offsetMs: 6150,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Patch UI files',
      status: 'running',
      data: {
        tool: 'apply_patch',
        fileCount: 8,
      },
    },
    {
      id: 'file-write-app',
      type: 'file_written',
      offsetMs: 6420,
      parentId: 'tool-write-ui',
      actorId: 'main',
      label: 'Write src/App.tsx',
      data: {
        path: 'src/App.tsx',
        bytes: 14870,
      },
    },
    {
      id: 'file-write-map',
      type: 'file_written',
      offsetMs: 6660,
      parentId: 'tool-write-ui',
      actorId: 'main',
      label: 'Write src/lib/mapTraceToFlow.ts',
      data: {
        path: 'src/lib/mapTraceToFlow.ts',
        bytes: 6700,
      },
    },
    {
      id: 'file-write-server',
      type: 'file_written',
      offsetMs: 6910,
      parentId: 'tool-write-ui',
      actorId: 'main',
      label: 'Write server/index.ts',
      data: {
        path: 'server/index.ts',
        bytes: 8100,
      },
    },
    {
      id: 'tool-write-done',
      type: 'tool_finished',
      offsetMs: 7240,
      parentId: 'tool-write-ui',
      actorId: 'main',
      label: 'Patch UI files',
      status: 'success',
      data: {
        durationMs: 1090,
      },
    },
    {
      id: 'update-verify',
      type: 'assistant_update',
      offsetMs: 7740,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Run checks',
      data: {
        text: 'Running lint, typecheck, unit tests, and build to validate the MVP.',
      },
    },
    {
      id: 'final',
      type: 'final_response',
      offsetMs: 8420,
      parentId: 'prompt-1',
      actorId: 'main',
      label: 'Final response',
      status: 'success',
      data: {
        summary:
          'Created a bubble-based Codex execution visualizer with a local trace server and demo replay.',
      },
    },
  ]

  return seeds.map((seed) => ({
    id: seed.id,
    sessionId,
    timestamp: toIso(baseTime, seed.offsetMs),
    type: seed.type,
    parentId: seed.parentId,
    actorId: seed.actorId,
    label: seed.label,
    status: seed.status,
    data: seed.data,
  }))
}
