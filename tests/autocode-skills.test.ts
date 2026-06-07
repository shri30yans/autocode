import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import yaml from 'js-yaml'
import { CLI_SESSION_LATEST } from '../server/cli/session.js'
import { PlanStore } from '../server/store.js'
import type { AutocodeConfig } from '../server/types.js'
import { defaultExecutionYaml } from '../server/templates.js'

function testConfig(workspace: string): AutocodeConfig {
  return {
    port: 9480,
    repoRoot: workspace,
    agents: {
      codex: { command: 'codex', args: ['exec'], promptViaStdin: true, defaultModel: '', models: [] },
      claude: { command: 'claude', args: ['-p'], promptAsArg: true, defaultModel: '', models: [] },
      cursor: { command: 'cursor-agent', args: ['-p'], promptAsArg: true, defaultModel: '', models: [] },
      opencode: { command: 'opencode', args: ['run'], promptAsArg: true, defaultModel: '', models: [] },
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
      title: 'Chat test',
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
  writeFileSync(join(dir, 'requirements.md'), '# Chat test\n\n', 'utf8')
  writeFileSync(join(dir, 'design.md'), '# Design\n\n', 'utf8')
  writeFileSync(join(dir, 'tasks.md'), '# Tasks\n\n', 'utf8')
  writeFileSync(join(dir, 'execution.yaml'), yaml.dump(defaultExecutionYaml()), 'utf8')
}

function seedPlannerSkill(bundledRoot: string): void {
  mkdirSync(join(bundledRoot, 'autocode-planner'), { recursive: true })
  writeFileSync(
    join(bundledRoot, 'autocode-planner', 'SKILL.md'),
    '---\nname: autocode-planner\ndescription: test\n---\n\n# Planner body\n',
    'utf8',
  )
}

describe('buildChatPrompt autocode-planner skill', () => {
  it('injects autocode-planner on every turn for every agent', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-planner-'))
    const bundledRoot = join(workspace, 'bundled-skills')
    seedPlannerSkill(bundledRoot)

    const store = new PlanStore(testConfig(workspace), () => workspace, bundledRoot)
    const planId = 'skill-plan'
    seedPlan(store, planId)
    store.appendMessage(planId, 'user', 'shape the plan')

    for (const agent of ['claude', 'cursor', 'codex', 'opencode'] as const) {
      const prompt = store.buildChatPrompt(store.readMeta(planId), agent)
      expect(prompt).toContain('Planner body')
      expect(prompt).toContain('shape the plan')
      expect(prompt).toContain('Plan id: skill-plan')
      expect(prompt).not.toContain('requirements.md')
    }

    rmSync(workspace, { recursive: true, force: true })
  })

  it('still injects planner on CLI resume turns', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'autocode-planner-resume-'))
    const bundledRoot = join(workspace, 'bundled-skills')
    seedPlannerSkill(bundledRoot)

    const store = new PlanStore(testConfig(workspace), () => workspace, bundledRoot)
    const planId = 'resume-plan'
    seedPlan(store, planId)
    store.appendMessage(planId, 'user', 'second message')

    const prompt = store.buildChatPrompt(store.readMeta(planId), 'claude')
    expect(prompt).toContain('Planner body')
    expect(prompt).toContain('second message')

    const resumed = store.buildChatPrompt(store.readMeta(planId), 'claude')
    expect(resumed).toContain('Planner body')

    rmSync(workspace, { recursive: true, force: true })
  })
})
