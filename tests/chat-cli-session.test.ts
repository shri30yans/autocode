import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import yaml from 'js-yaml'
import {
  agentArgsForResume,
  buildAgentSpawnPlan,
  CLI_SESSION_LATEST,
  resolveStoredCliSession,
} from '../server/cli/session.js'
import { extractAgentReply } from '../server/cli/agents/registry.js'
import { PlanStore } from '../server/store.js'
import type { AgentKind, AutocodeConfig } from '../server/types.js'
import { defaultExecutionYaml } from '../server/templates.js'

const AGENTS: AgentKind[] = ['codex', 'claude', 'cursor', 'opencode']

function testConfig(workspace: string): AutocodeConfig {
  return {
    port: 9480,
    repoRoot: workspace,
    agents: {
      codex: {
        command: 'codex',
        args: ['exec', '--skip-git-repo-check'],
        promptViaStdin: true,
        defaultModel: '',
        models: [],
      },
      claude: {
        command: 'claude',
        args: ['-p', '--output-format', 'json'],
        promptAsArg: true,
        defaultModel: '',
        models: [],
      },
      cursor: {
        command: 'cursor-agent',
        args: ['-p', '--force', '--output-format', 'json'],
        promptAsArg: true,
        defaultModel: '',
        models: [],
      },
      opencode: {
        command: 'opencode',
        args: ['run', '--format', 'json'],
        promptAsArg: true,
        defaultModel: '',
        models: [],
      },
    },
    concurrency: 1,
    maxRuntimeMinutes: 120,
  }
}

function seedPlan(store: PlanStore, planId: string): void {
  const dir = join(store.plansRoot(), planId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, 'meta.yaml'),
    yaml.dump({
      id: planId,
      title: 'CLI session e2e',
      intent: 'test',
      status: 'ready',
      lead_agent: 'claude',
      current_phase: 'spec',
      workflow_id: 'ship-default',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
    'utf8',
  )
  writeFileSync(join(dir, 'requirements.md'), '# CLI session e2e\n\n', 'utf8')
  writeFileSync(join(dir, 'design.md'), '# Design\n\n', 'utf8')
  writeFileSync(join(dir, 'tasks.md'), '# Tasks\n\n', 'utf8')
  writeFileSync(join(dir, 'execution.yaml'), yaml.dump(defaultExecutionYaml()), 'utf8')
}

describe('chat CLI session e2e (unit)', () => {
  it.each(AGENTS)('%s: turn 1 stores resume handle and turn 2 uses resume args', agent => {
    const workspace = mkdtempSync(join(tmpdir(), `autocode-cli-${agent}-`))
    const config = testConfig(workspace)
    const store = new PlanStore(config, () => workspace, join(workspace, 'skills'))
    const planId = `${agent}-plan`
    seedPlan(store, planId)

    const session = store.sessions.createSession(planId, agent, 'e2e')
    store.appendMessage(planId, 'user', 'first')
    const cfg = config.agents[agent]

    const turn1Plan = buildAgentSpawnPlan(agent, cfg, 'first prompt', null, null)
    expect(turn1Plan.args.slice(0, cfg.args.length)).toEqual(cfg.args)
    if (cfg.promptViaStdin) {
      expect(turn1Plan.stdinPrompt).toBe('first prompt')
    } else {
      expect(turn1Plan.args.at(-1)).toBe('first prompt')
      expect(turn1Plan.stdinPrompt).toBeNull()
    }

    const turn1Logs =
      agent === 'codex'
        ? [
            { stream: 'stderr', line: 'session id: 019ea2d4-63d3-74b2-b419-2e9b069973b2' },
            { stream: 'stdout', line: 'first reply' },
          ]
        : agent === 'claude'
          ? [
              {
                stream: 'stdout',
                line: JSON.stringify({
                  type: 'result',
                  result: 'first reply',
                  session_id: '4f655553-264d-4dfa-9cb2-7def33144e8c',
                }),
              },
            ]
          : agent === 'cursor'
            ? [
                {
                  stream: 'stdout',
                  line: JSON.stringify({ chatId: 'chat_turn1', result: 'first reply' }),
                },
              ]
            : [
                {
                  stream: 'stdout',
                  line: JSON.stringify({
                    sessionID: 'ses_turn1',
                    result: 'first reply',
                  }),
                },
              ]

    const stored = resolveStoredCliSession(
      agent,
      turn1Logs.map(l => l.line),
      null,
    )
    expect(stored).not.toBeNull()
    store.sessions.updateCliSession(planId, session.id, stored!)

    const reply1 = extractAgentReply(agent, turn1Logs)
    expect(reply1).toBe('first reply')
    store.appendMessage(planId, 'assistant', reply1)

    store.appendMessage(planId, 'user', 'second')
    store.sessions.finalizeSessionIfIdle(planId, session.id, { chat: true })

    const sessionDoc = store.sessions.readSession(planId, session.id)
    const cliId = sessionDoc?.cli_session_id ?? null
    expect(cliId).not.toBeNull()

    const turn2Prompt = store.buildChatPrompt(store.readMeta(planId), agent)
    expect(turn2Prompt).toContain('second')
    expect(turn2Prompt).not.toContain('first reply')
    expect(turn2Prompt).not.toContain('requirements.md')

    const turn2Plan = buildAgentSpawnPlan(agent, cfg, 'second prompt', cliId, null)
    const resumedArgs = agentArgsForResume(agent, cfg.args, cliId)
    expect(turn2Plan.args.slice(0, resumedArgs.length)).toEqual(resumedArgs)
    if (cfg.promptViaStdin) {
      expect(turn2Plan.stdinPrompt).toBe('second prompt')
    } else {
      expect(turn2Plan.args.at(-1)).toBe('second prompt')
    }
    expect(resumedArgs).not.toEqual(cfg.args)

    const detail = store.getPlanDetail(planId)
    expect(detail.messages).toHaveLength(3)
    expect(detail.messages.map(m => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(detail.active_session_id).toBe(session.id)

    rmSync(workspace, { recursive: true, force: true })
  })

  it('clears cli session when autocode session is recreated', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-cli-new-'))
    const config = testConfig(workspace)
    const store = new PlanStore(config, () => workspace, join(workspace, 'skills'))
    const planId = 'new-session-plan'
    seedPlan(store, planId)

    const first = store.sessions.createSession(planId, 'claude', 'one')
    store.sessions.updateCliSession(planId, first.id, {
      cli_session_id: CLI_SESSION_LATEST,
      cli_agent: 'claude',
    })

    const second = store.sessions.createSession(planId, 'claude', 'two')
    store.sessions.updateCliSession(planId, second.id, {
      cli_session_id: null,
      cli_agent: null,
    })

    const doc = store.sessions.readSession(planId, second.id)
    expect(doc?.cli_session_id ?? null).toBeNull()

    rmSync(workspace, { recursive: true, force: true })
  })
})
