// axi: a chat reopened after its model went away (every chat from before
// 2026-10-19 was saved on "axi", the retired Hermes model) must still be
// usable. The model picker is hidden in axi, so the user cannot switch
// themselves: missing models are dropped, and if none remain the chat takes
// the available default models — the same rule a new chat uses.

export const restoreChatModels = (
	saved: string[],
	available: string[],
	defaults: string[]
): string[] => {
	const kept = saved.filter((id) => id && available.includes(id));
	if (kept.length > 0) return kept;
	const fallback = defaults.filter((id) => available.includes(id));
	return fallback.length > 0 ? fallback : saved;
};
