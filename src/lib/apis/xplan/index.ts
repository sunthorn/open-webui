// XPLAN types the shell still uses. The agent-driven read path that lived here
// (runOperation, the operation playbook, prompts, the six-section deep sync)
// went with Hermes in 2026-10: every XPLAN read is a scripted contact-layer
// job now, reached through $lib/apis/gateway.

export interface XplanClient {
	name: string;
	id: string; // XPLAN entity id if extractable, else ''
}
