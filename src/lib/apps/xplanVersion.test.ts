import { describe, it, expect } from 'vitest';
import { readerCheckLabel, needsUpdate, notCheckedYet } from './xplanVersion';

const v = { release: '26.10.499', apex: '26.10.14218', seenAt: '2026-10-19T00:00:00Z' };

describe('readerCheckLabel', () => {
	it('is empty when XPLAN has not been seen yet', () => {
		expect(readerCheckLabel(null, null)).toBe('');
	});
	it('names the release when every reader matches or none has run', () => {
		expect(readerCheckLabel(v, null)).toBe('XPLAN 26.10.499');
		expect(readerCheckLabel(v, { checkedAt: 'x', ok: true, changed: [] })).toBe('XPLAN 26.10.499');
	});
	it('says how many features need updating', () => {
		const c = { checkedAt: 'x', ok: false, changed: ['client detail › Income & Expenses'] };
		expect(readerCheckLabel({ ...v, release: '26.11.2' }, c)).toBe('XPLAN 26.11.2 — 1 feature needs updating');
		expect(readerCheckLabel(v, { ...c, changed: ['a', 'b'] })).toBe('XPLAN 26.10.499 — 2 features need updating');
	});
});

describe('needsUpdate', () => {
	it('is true only for a failed check', () => {
		expect(needsUpdate(null)).toBe(false);
		expect(needsUpdate({ checkedAt: 'x', ok: true, changed: [] })).toBe(false);
		expect(needsUpdate({ checkedAt: 'x', ok: false, changed: ['a'] })).toBe(true);
	});
});

describe('a check of an older release', () => {
	const old = { checkedAt: 'x', release: '26.10.499', ok: true, changed: [] };
	it('is not shown as a pass for the new release', () => {
		expect(readerCheckLabel({ ...v, release: '26.11.2' }, old)).toBe('XPLAN 26.11.2 — not checked yet');
		expect(notCheckedYet({ ...v, release: '26.11.2' }, old)).toBe(true);
	});
	it('counts as checked when the releases match', () => {
		expect(notCheckedYet(v, old)).toBe(false);
		expect(readerCheckLabel(v, old)).toBe('XPLAN 26.10.499');
	});
	it('treats a check with no release recorded as current (older gateway)', () => {
		expect(notCheckedYet(v, { checkedAt: 'x', ok: true, changed: [] })).toBe(false);
	});
});
