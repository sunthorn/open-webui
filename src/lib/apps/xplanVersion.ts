// XPLAN's version and the last reader check, as GET /gw/xplan/status reports
// them (shared-contracts/xplan-provider-spec.md, 2026-10-19). After an XPLAN
// release axi re-reads its readers on a test client; `changed` names the
// features whose reader no longer matches, i.e. what needs remapping.

export interface XplanVersion {
	release: string | null;
	apex: string | null;
	seenAt: string | null;
}

export interface ReaderCheck {
	checkedAt: string | null;
	ok: boolean;
	changed: string[];
}

export const needsUpdate = (check: ReaderCheck | null | undefined): boolean => !!check && !check.ok;

export const readerCheckLabel = (
	version: XplanVersion | null | undefined,
	check: ReaderCheck | null | undefined
): string => {
	if (!version?.release) return '';
	const base = `XPLAN ${version.release}`;
	if (!needsUpdate(check)) return base;
	const n = check!.changed.length;
	return `${base} — ${n} ${n === 1 ? 'feature needs' : 'features need'} updating`;
};
