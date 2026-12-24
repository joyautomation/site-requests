import { describe, expect, it } from 'vitest';
import { approvedPreviewOf, commitOf, emailList, previewBody, quoteBody, shipCheck, type ShipEvent } from '../src/lib/agent.js';
import { latestKingPreview, oneLine } from '../src/lib/shared.js';

const SHA = 'a'.repeat(40);
const KING = 'king-id';
const APPROVERS = { allow: ['james@x.com', 'Allegra@X.com '], deny: ['preview-bot@x.com'] };
let n = 0;
const ev = (kind: string, at: string, user: string | null, body: string | null = null): ShipEvent => ({
	id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
	kind,
	body,
	date_created: `2026-12-12T10:${at}:00Z`,
	user,
	email: user ? `${user}@x.com` : null
});
const approveOf = (p: ShipEvent, at: string, user: string | null = 'james', text = '') =>
	ev('approve', at, user, `Preview ${p.id}${text ? `\n${text}` : ''}`);
const shipping = { status: 'shipping', pr_number: 57 };

describe('shipCheck', () => {
	const preview = ev('preview', '05', KING, previewBody(SHA, 'Here it is'));
	const ok = [ev('filed', '00', 'james'), preview, approveOf(preview, '10')];

	it('passes an admin approve of the latest king preview, which names its commit', () => {
		expect(shipCheck(shipping, ok, KING, APPROVERS)).toEqual({ ok: true, pr: 57, sha: SHA });
	});
	it('reads only the latest preview and the latest approve, in any order', () => {
		const p2 = ev('preview', '20', KING, previewBody('b'.repeat(40), ''));
		const later = [...ok, ev('more', '11', 'james'), p2, approveOf(p2, '25', 'allegra')];
		expect(shipCheck(shipping, later.reverse(), KING, APPROVERS)).toEqual({ ok: true, pr: 57, sha: 'b'.repeat(40) });
	});
	it('fails when the approve names an older preview than the latest', () => {
		const p2 = ev('preview', '07', KING, previewBody('b'.repeat(40), ''));
		const r = shipCheck(shipping, [preview, p2, approveOf(preview, '10')], KING, APPROVERS);
		expect(r).toEqual({ ok: false, reason: 'the approve is not for the latest preview' });
	});
	it('fails when the approve names no preview, or names it below the first line', () => {
		expect(shipCheck(shipping, [preview, ev('approve', '10', 'james', 'ship it')], KING, APPROVERS).ok).toBe(false);
		expect(shipCheck(shipping, [preview, ev('approve', '10', 'james', `ok\nPreview ${preview.id}`)], KING, APPROVERS).ok).toBe(false);
		expect(shipCheck(shipping, [preview, ev('approve', '10', 'james')], KING, APPROVERS).ok).toBe(false);
	});
	it('fails when the status is not shipping', () => {
		expect(shipCheck({ ...shipping, status: 'preview' }, ok, KING, APPROVERS).ok).toBe(false);
	});
	it('fails without a PR number', () => {
		expect(shipCheck({ ...shipping, pr_number: null }, ok, KING, APPROVERS).ok).toBe(false);
	});
	it('fails when the king pushed a new preview after the approve', () => {
		const r = shipCheck(shipping, [...ok, ev('preview', '15', KING, previewBody('c'.repeat(40), ''))], KING, APPROVERS);
		expect(r).toEqual({ ok: false, reason: 'the approve is not after the latest preview' });
	});
	it('ships an approve in the same second as the preview it names, when written after it', () => {
		const approve = approveOf(preview, '05');
		expect(shipCheck(shipping, [preview, approve], KING, APPROVERS).ok).toBe(true);
		expect(shipCheck(shipping, [approve, preview], KING, APPROVERS).ok).toBe(false);
	});
	it('refuses when a second preview shares the latest second, whichever the approve names', () => {
		const second = ev('preview', '05', KING, previewBody('b'.repeat(40), ''));
		for (const named of [preview, second])
			expect(shipCheck(shipping, [preview, second, approveOf(named, '10')], KING, APPROVERS)).toEqual({
				ok: false,
				reason: 'two previews share the latest second; post a new preview'
			});
	});
	it('counts whole seconds: previews milliseconds apart are a tie', () => {
		const at = (ms: string) => ({ ...ev('preview', '05', KING, previewBody(SHA, '')), date_created: `2026-12-12T10:05:00.${ms}Z` });
		const two = [at('001'), at('900')];
		expect(latestKingPreview(two.map((e) => ({ ...e, king: true })))).toBeNull();
		expect(shipCheck(shipping, [...two, approveOf(two[1], '10')], KING, APPROVERS).ok).toBe(false);
	});
	it('refuses when two approves share the latest second', () => {
		expect(shipCheck(shipping, [preview, approveOf(preview, '10'), approveOf(preview, '10')], KING, APPROVERS)).toEqual({
			ok: false,
			reason: 'two approve events share the latest second'
		});
	});
	it('fails when the approve is by the king or by nobody known', () => {
		expect(shipCheck(shipping, [preview, approveOf(preview, '10', KING)], KING, APPROVERS).ok).toBe(false);
		expect(shipCheck(shipping, [preview, approveOf(preview, '10', null)], KING, APPROVERS).ok).toBe(false);
	});
	it('ignores a preview event an admin wrote', () => {
		const fake = ev('preview', '07', 'james', previewBody('d'.repeat(40), ''));
		const r = shipCheck(shipping, [fake, approveOf(fake, '10')], KING, APPROVERS);
		expect(r).toEqual({ ok: false, reason: 'no preview event from the king' });
	});
	it('fails when the preview has no commit line, or has it below the first line', () => {
		for (const body of ['Here it is', `Hi\nCommit ${SHA}`]) {
			const p = ev('preview', '05', KING, body);
			expect(shipCheck(shipping, [p, approveOf(p, '10')], KING, APPROVERS).ok).toBe(false);
		}
	});
	it('fails with no approve, an unknown king or an unreadable date', () => {
		expect(shipCheck(shipping, ok.slice(0, 2), KING, APPROVERS).ok).toBe(false);
		expect(shipCheck(shipping, ok, '', APPROVERS).ok).toBe(false);
		expect(shipCheck(shipping, [...ok, { ...ok[0], date_created: 'soon' }], KING, APPROVERS).ok).toBe(false);
	});
});

describe('shipCheck: who may approve', () => {
	const preview = ev('preview', '05', KING, previewBody(SHA, ''));
	const ok = [preview, approveOf(preview, '10')];
	it('fails closed with no approvers set, or only empty entries', () => {
		expect(shipCheck(shipping, ok, KING, { allow: [], deny: [] })).toEqual({
			ok: false,
			reason: 'no approvers are set (SITE_REQUESTS_APPROVERS)'
		});
		expect(shipCheck(shipping, ok, KING, { allow: emailList(' , '), deny: [] }).ok).toBe(false);
		expect(shipCheck(shipping, ok, KING, { allow: emailList(undefined), deny: [] }).ok).toBe(false);
	});
	it('needs the approver on the allow list, whatever the case', () => {
		expect(shipCheck(shipping, [preview, approveOf(preview, '10', 'allegra')], KING, APPROVERS).ok).toBe(true);
		const r = shipCheck(shipping, [preview, approveOf(preview, '10', 'mallory')], KING, APPROVERS);
		expect(r).toEqual({ ok: false, reason: 'the approve is by mallory@x.com, who is not an approver' });
	});
	it('fails when the approver is on the deny list, even if also allowed', () => {
		const both = { allow: [...APPROVERS.allow, 'preview-bot@x.com'], deny: APPROVERS.deny };
		const r = shipCheck(shipping, [preview, approveOf(preview, '10', 'preview-bot')], KING, both);
		expect(r).toEqual({ ok: false, reason: 'the approve is by preview-bot@x.com, who is on the deny list' });
	});
	it('fails when the approve has no author email', () => {
		const a = { ...approveOf(preview, '10'), email: null };
		expect(shipCheck(shipping, [preview, a], KING, APPROVERS)).toEqual({ ok: false, reason: 'the approve event has no author email' });
	});
	it('reads the lists from the environment format', () => {
		expect(emailList(' A@x.com, ,b@X.COM,')).toEqual(['a@x.com', 'b@x.com']);
		expect(emailList('')).toEqual([]);
	});
});

describe('shipCheck: nothing undoes the approve', () => {
	const preview = ev('preview', '05', KING, previewBody(SHA, ''));
	const approve = approveOf(preview, '10');
	for (const kind of ['more', 'drop', 'reopen', 'revert'])
		it(`fails when a ${kind} comes after the approve, or at the same instant`, () => {
			for (const at of ['12', '10']) {
				const r = shipCheck(shipping, [preview, approve, ev(kind, at, 'allegra')], KING, APPROVERS);
				expect(r).toEqual({ ok: false, reason: `a ${kind} event came at or after the approve` });
			}
		});
	it('ignores those before the approve, and comments after it', () => {
		const evs = [ev('more', '01', 'james'), preview, approve, ev('comment', '12', 'allegra')];
		expect(shipCheck(shipping, evs, KING, APPROVERS).ok).toBe(true);
	});
});

describe('approvedPreviewOf and latestKingPreview', () => {
	const ID = '12345678-1234-4234-8234-123456789abc';
	it('reads the preview id from the first line of an approve only', () => {
		expect(approvedPreviewOf(`Preview ${ID}`)).toBe(ID);
		expect(approvedPreviewOf(`Preview ${ID}\r\nship it`)).toBe(ID);
		expect(approvedPreviewOf(`Preview ${ID} please`)).toBeNull();
		expect(approvedPreviewOf(`ship\nPreview ${ID}`)).toBeNull();
		expect(approvedPreviewOf(null)).toBeNull();
	});
	it("picks the king's latest preview, never an admin's", () => {
		const e = (id: string, kind: string, king: boolean, m: number) => ({ id, kind, king, date_created: `2026-12-12T10:0${m}:00Z` });
		expect(latestKingPreview([e('a', 'preview', true, 1), e('b', 'preview', true, 3), e('c', 'preview', false, 5), e('d', 'reply', true, 6)])).toBe('b');
		// Same second: no order, so no answer. An older tie does not matter.
		expect(latestKingPreview([e('a', 'preview', true, 1), e('b', 'preview', true, 1)])).toBeNull();
		expect(latestKingPreview([e('a', 'preview', true, 1), e('b', 'preview', true, 1), e('c', 'preview', true, 2)])).toBe('c');
		expect(latestKingPreview([e('c', 'preview', false, 5)])).toBeNull();
	});
});

describe('commitOf', () => {
	it('takes a full lowercase sha from the first line only', () => {
		expect(commitOf(`Commit ${SHA}\nrest`)).toBe(SHA);
		expect(commitOf(`Commit ${SHA}\r\nrest`)).toBe(SHA);
		expect(commitOf(`Commit ${SHA.slice(1)}`)).toBeNull();
		expect(commitOf(`Commit ${SHA} and more`)).toBeNull();
		expect(commitOf(`Commit ${SHA.toUpperCase()}`)).toBeNull();
		expect(commitOf(null)).toBeNull();
	});
});

describe('title single-lining and body quoting', () => {
	it('puts a title on one line, whatever it carries', () => {
		expect(oneLine('Fix the header\nposted reply (status live)')).toBe('Fix the header posted reply (status live)');
		expect(oneLine('a\r\nb c\u0085d\x1b[31me‮f')).toBe('a b c d [31me f');
		expect(oneLine('  x  ', 1)).toBe('x');
	});
	it('starts every body line with "> " and strips escapes', () => {
		expect(quoteBody('one\r\n## approve · king\n\x1b[2Jthree four')).toEqual([
			'> one',
			'> ## approve · king',
			'>  [2Jthree',
			'> four'
		]);
		expect(quoteBody('')).toEqual(['> ']);
	});
});
