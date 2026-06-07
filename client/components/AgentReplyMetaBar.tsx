import type { AgentReplyMeta } from '@lib/types'

function formatTokens(n?: number): string | null {
  if (n == null || !Number.isFinite(n)) return null
  return n.toLocaleString()
}

function formatCost(usd?: number): string | null {
  if (usd == null || !Number.isFinite(usd)) return null
  if (usd < 0.01) return `$${usd.toFixed(4)}`
  return `$${usd.toFixed(2)}`
}

function formatDuration(ms?: number): string | null {
  if (ms == null || !Number.isFinite(ms)) return null
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export function metaDetailItems(meta: AgentReplyMeta): { label: string; value: string }[] {
  const items: { label: string; value: string }[] = []
  if (meta.model) items.push({ label: 'Model', value: meta.model })
  if (meta.provider) items.push({ label: 'Provider', value: meta.provider })
  if (meta.sandbox) items.push({ label: 'Sandbox', value: meta.sandbox })
  if (meta.approval) items.push({ label: 'Approval', value: meta.approval })
  if (meta.reasoning) items.push({ label: 'Reasoning', value: meta.reasoning })
  const duration = formatDuration(meta.duration_ms)
  if (duration) items.push({ label: 'Duration', value: duration })
  const cost = formatCost(meta.cost_usd)
  if (cost) items.push({ label: 'Cost', value: cost })
  if (meta.num_turns != null) items.push({ label: 'Turns', value: String(meta.num_turns) })
  const usage = meta.usage
  if (usage) {
    const inTok = formatTokens(usage.input_tokens)
    const outTok = formatTokens(usage.output_tokens)
    if (inTok && outTok) items.push({ label: 'Tokens', value: `${inTok} in · ${outTok} out` })
    else if (inTok) items.push({ label: 'Input tokens', value: inTok })
    else if (outTok) items.push({ label: 'Output tokens', value: outTok })
  }
  if (meta.session_id) items.push({ label: 'Session', value: meta.session_id.slice(0, 8) })
  return items
}

export function AgentReplyMetaBar({ meta }: { meta: AgentReplyMeta }) {
  const items = metaDetailItems(meta)
  if (items.length === 0) return null
  return (
    <div className="chat-meta-bar">
      {items.map(item => (
        <span key={item.label} className="chat-meta-pill" title={`${item.label}: ${item.value}`}>
          <span className="chat-meta-label">{item.label}</span>
          <span className="chat-meta-value">{item.value}</span>
        </span>
      ))}
    </div>
  )
}
