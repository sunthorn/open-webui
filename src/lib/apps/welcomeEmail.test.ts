import { describe, it, expect } from 'vitest';
import {
	applySendTemplate,
	canSendEmail,
	defaultPlanner,
	draftingFor,
	emailStateOf,
	needsAgain,
	leftOutOf,
	NOT_IN_EMAIL_HINT
} from './welcomeEmail';
import type { Planner, SendTemplate, TemplateOption, WelcomeEmail } from '$lib/apis/gateway/onboarding';

const MARI: Planner = { id: 'u-mari', name: 'Mari Lee', email: 'mari@firm.au', title: 'Director' };
const ME: Planner = { id: 'u-me', name: 'Me', email: 'me@firm.au', title: null };

const email = (over: Partial<WelcomeEmail> = {}): WelcomeEmail => ({
	status: 'ready',
	source: 'template',
	preparedAt: 't',
	preparedBy: 'u-rec',
	planner: MARI,
	emailTemplate: { id: 'e1', name: 'Standard Introduction', versionId: 'v', versionNumber: 2 },
	subject: 'Welcome',
	html: '<p>Hi</p>',
	text: 'Hi',
	attachments: [
		{ step: 'enquiry.fsg', fileId: 'f', name: 'FSG.docx', size: 1, url: '', template: null }
	],
	stale: false,
	error: null,
	sent: null,
	...over
});

describe('defaultPlanner', () => {
	it("is the client's planner when they are one", () => {
		expect(defaultPlanner([MARI, ME], 'u-mari', 'u-me')).toEqual(MARI);
	});
	it('is me when the lead owner is not a planner but I am', () => {
		expect(defaultPlanner([MARI, ME], 'u-rec', 'u-me')).toEqual(ME);
	});
	it('is nobody when neither is a planner', () => {
		expect(defaultPlanner([MARI], 'u-rec', 'u-me')).toBeNull();
	});
});

describe('applySendTemplate', () => {
	const st: SendTemplate = {
		id: 'st1',
		name: 'Standard',
		emailTemplateId: 'e-gone',
		attachments: { steps: ['enquiry.fsg', 'enquiry.fact_find'], templateIds: ['soa', 'gone'] },
		createdBy: 'u',
		updatedAt: null
	};
	const emails: TemplateOption[] = [{ id: 'e1', name: 'Standard Introduction', scope: 'firm' }];
	const docs: TemplateOption[] = [{ id: 'soa', name: 'SOA', scope: 'firm' }];

	it('leaves an unpublished email template unpicked, with a note', () => {
		const out = applySendTemplate(st, emails, docs);
		expect(out.emailTemplateId).toBeNull();
		expect(out.notes).toContain(
			'The email template in saved preset "Standard" is no longer published — pick an email template'
		);
	});
	it('keeps the rows and the templates still published, and notes the rest', () => {
		const out = applySendTemplate({ ...st, emailTemplateId: 'e1' }, emails, docs);
		expect(out.emailTemplateId).toBe('e1');
		expect(out.steps).toEqual(['enquiry.fsg', 'enquiry.fact_find']);
		expect(out.templateIds).toEqual(['soa']);
		expect(out.notes).toEqual(['An added template is no longer published and was left out']);
	});
});

describe('emailStateOf', () => {
	it('reads each state', () => {
		expect(emailStateOf(null)).toBe('none');
		expect(emailStateOf(email({ stale: true }))).toBe('stale');
		expect(emailStateOf(email({ status: 'preparing' }))).toBe('preparing');
		expect(emailStateOf(email({ status: 'failed', error: { code: 'sent_unrecorded', message: 'x' } }))).toBe(
			'unrecorded'
		);
		expect(emailStateOf(email({ status: 'failed', error: { code: 'too_large', message: 'x' } }))).toBe('failed');
		expect(emailStateOf(email({ status: 'sent', sent: { at: 't', to: 'a', by: 'b', messageId: 'm' } }))).toBe(
			'sent'
		);
		expect(emailStateOf(email())).toBe('ready');
	});
});

describe('canSendEmail', () => {
	it('needs a fresh, finished preview and a recipient', () => {
		expect(canSendEmail(email(), 'ann@x.com')).toBe(true);
		expect(canSendEmail(email(), '')).toBe(false);
		expect(canSendEmail(email({ stale: true }), 'ann@x.com')).toBe(false);
		expect(canSendEmail(email({ status: 'preparing' }), 'ann@x.com')).toBe(false);
		expect(canSendEmail(email({ status: 'sending' }), 'ann@x.com')).toBe(false);
		expect(canSendEmail(null, 'ann@x.com')).toBe(false);
	});
	it('lets a failed send be tried again with the same preview', () => {
		expect(canSendEmail(email({ status: 'failed', error: { code: 'no_permission', message: 'x' } }), 'a@x.com')).toBe(
			true
		);
	});
});

describe('leftOutOf', () => {
	it('is the rows not in a sent email', () => {
		const sent = email({ sent: { at: 't', to: 'a', by: 'b', messageId: 'm' } });
		expect(leftOutOf(sent, 'enquiry.fact_find')).toBe(true);
		expect(leftOutOf(sent, 'enquiry.fsg')).toBe(false);
		expect(leftOutOf(email(), 'enquiry.fact_find')).toBe(false);
		expect(NOT_IN_EMAIL_HINT).toBe("Not in the email — tick when you've given it another way.");
	});
});

describe('final review fixes', () => {
	it('an email that may have gone out needs Send again and reads as unrecorded', () => {
		const e = email({ maybeSent: true });
		expect(needsAgain(e)).toBe(true);
		expect(emailStateOf(e)).toBe('unrecorded');
	});
	it('a failed Prepare leaves nothing to send', () => {
		const e = email({ status: 'failed', error: { code: 'too_large', message: 'x', phase: 'prepare' } });
		expect(canSendEmail(e, 'ann@x.com')).toBe(false);
	});
	it('Prepare waits while a row of this client is being drafted', () => {
		const running = [
			{ id: 'j', kind: 'onb_draft', status: 'running', params: { client: '1', step: 'enquiry.fsg' } }
		] as never;
		expect(draftingFor(running, '1')).toBe(true);
		expect(draftingFor(running, '2')).toBe(false);
	});
});
