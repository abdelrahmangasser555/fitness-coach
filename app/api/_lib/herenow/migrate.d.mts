// Types for the plain-JS migration library (shared with scripts/).
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Plan = { docs: { path: string; data: any; mode: string }[]; media: any[]; users: { code: string; keys: number; onboarded: boolean }[]; skipped: { path: string; why: string }[]; counts: Record<string, number> }
export function buildPlan(source: { ops: unknown[]; getBlob: (id: string) => Promise<any> }, sids: string[], opts?: { resolve?: (code: string) => string }): Promise<Plan>
export function applyPlan(plan: Plan, sink: { db: any; FieldValue: any; getBlob: (id: string) => Promise<any>; putObject: (key: string, bytes: Buffer, type: string) => Promise<void>; hasObject?: (key: string) => Promise<boolean>; log?: (x: unknown) => void }): Promise<{ written: number; kept: number; ledgerSkip: number; media: number; mediaSkip: number; mediaFail: number; claimedSkip: number; errors: string[] }>
export function claimedResolver(db: any, codes: string[]): Promise<(code: string) => string>
export function legacyCodes(plan: Plan): string[]
export function remapPlan(plan: Plan, resolve: (code: string) => string): Plan
export function publicSource(origin?: string): { listOps: () => Promise<unknown[]>; getBlob: (id: string) => Promise<any> }
export function legacyUid(code: string): string
export function sniff(b: Uint8Array): string
export function mediaType(declared: string | undefined, bytes: Uint8Array | null, kind?: string): { type: string; ext: string }
