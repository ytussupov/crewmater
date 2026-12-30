import { z } from 'zod';

/* ---------- a message from any surface ---------- */
export const surfaceSchema = z.enum(['slack', 'telegram', 'teams', 'gchat', 'discord', 'email', 'web']);
export const incomingTurnSchema = z.object({
  event_id: z.string().min(1), // the surface's own id: the same delivery twice is one turn
  workspace_id: z.uuid(), channel_id: z.string(), thread_id: z.string(), actor_id: z.uuid(),
  surface: surfaceSchema, text: z.string().max(40_000),
  attachments: z.array(z.object({ id: z.string(), name: z.string(), mime: z.string(), bytes: z.number().int().nonnegative() })).default([]),
  permissions: z.object({ role: z.enum(['member', 'admin', 'owner']), channel_visible: z.literal(true) }), // built only for channels the agent was invited to
});
export type IncomingTurn = z.infer<typeof incomingTurnSchema>;
export type Role = IncomingTurn['permissions']['role'];

/* ---------- tools ---------- */
/** Declared by the connector's author in code. The model never sets or sees a way to change it. */
export type Risk = 'read' | 'reversible' | 'external' | 'irreversible' | 'financial';
export type ToolCallRequest = { workspace_id: string; job_id: string; step_seq: number; call_id: string; tool: string; args: unknown };
export type ToolResult = { ok: true; data: unknown; untrusted: boolean } | { ok: false; error: string; retryable: boolean; unknownOutcome?: boolean };
export type ApprovalPolicy = Record<Risk, { mode: 'auto' | 'approve'; min_role: Role; four_eyes: boolean; ttl_minutes: number }>;
export type Verdict = { mode: 'auto' } | { mode: 'approve'; min_role: Role; four_eyes: boolean; ttl_minutes: number; why: string } | { mode: 'deny'; why: string };

/* ---------- skills ---------- */
export const skillSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,60}$/), title: z.string().min(3).max(120),
  when_to_use: z.string().min(10).max(500), body_md: z.string().min(30).max(12_000), tools: z.array(z.string()).max(30).default([]),
});
export type SkillDefinition = z.infer<typeof skillSchema> & { version: number; status: 'proposed' | 'active' | 'retired' };

/* ---------- jobs ---------- */
export type JobState = 'BRIEFED' | 'PLANNING' | 'EXECUTING' | 'WAITING_APPROVAL' | 'BLOCKED' | 'DONE' | 'FAILED' | 'CANCELLED';
/** The only moves that exist. Anything else is a bug and throws. */
export const MOVES: Record<JobState, readonly JobState[]> = {
  BRIEFED: ['PLANNING', 'BLOCKED', 'CANCELLED', 'FAILED'],
  PLANNING: ['EXECUTING', 'BLOCKED', 'CANCELLED', 'FAILED'],
  EXECUTING: ['WAITING_APPROVAL', 'BLOCKED', 'DONE', 'FAILED', 'CANCELLED'],
  WAITING_APPROVAL: ['EXECUTING', 'BLOCKED', 'CANCELLED'],
  BLOCKED: ['PLANNING', 'EXECUTING', 'CANCELLED', 'FAILED'],
  DONE: [], FAILED: [], CANCELLED: [],
};
export type Job = { workspace_id: string; id: string; requested_by: string; surface: string; channel_id: string; thread_id: string; goal: string; state: JobState; state_reason: string | null; plan: unknown; artifacts: unknown[]; tainted: boolean; max_steps: number; cap_micro: string | number; spent_micro: string | number; deadline_at: Date | null; lease_id: string | null };
export type Step = { seq: number; kind: 'human' | 'model' | 'tool'; status: 'pending' | 'running' | 'waiting' | 'done' | 'error'; call_id: string | null; tool: string | null; args: unknown; content: unknown; result_hash: string | null; idempotency_key: string | null };

/* ---------- the model ---------- */
export type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown };
export type Tier = 'triage' | 'work' | 'reason';
export type ModelRequest = { tier: Tier; system: string; messages: { role: 'user' | 'assistant'; content: unknown }[]; tools: { name: string; description: string; input_schema: unknown }[]; max_tokens: number };
export type ModelReply = { content: Block[]; usage: { input_tokens: number; output_tokens: number } };
export interface Model { complete(r: ModelRequest): Promise<ModelReply>; price(tier: Tier): { in: number; out: number } } // micro-credits per token

/** What people see in the thread. Implemented per surface. */
export interface Notifier {
  say(job: Job, text: string): Promise<void>;
  askApproval(job: Job, a: { id: string; tool: string; preview: unknown; risk: Risk; why: string; expires_at: Date }): Promise<void>;
}
export class Halt extends Error {} // stops the job and asks a person
