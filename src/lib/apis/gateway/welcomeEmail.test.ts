import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPlanners, prepareWelcomeEmail, sendWelcomeEmail, createSendTemplate, getWelcomeEmail } from './welcomeEmail';
import { GatewayError } from './index';

const stub = (status: number, body: unknown) => {
	const calls: { url: string; init: RequestInit }[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init: RequestInit) => {
			calls.push({ url, init });
			return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
		})
	);
	return calls;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('welcome email gateway calls', () => {
	it('lists planners with the bearer', async () => {
		const calls = stub(200, { planners: [{ id: 'u', name: 'M', email: 'm@x', title: null }] });
		expect(await getPlanners('tok')).toHaveLength(1);
		expect(calls[0].url).toMatch(/\/gw\/onboarding\/planners$/);
		expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
	});

	it('prepares and sends for the client in the path', async () => {
		const calls = stub(200, { jobId: 'j1', status: 'queued' });
		await prepareWelcomeEmail('tok', '899317', {
			plannerId: 'u',
			emailTemplateId: 'e1',
			attachments: { steps: ['enquiry.fsg'], templateIds: [], fileIds: [] }
		});
		await sendWelcomeEmail('tok', '899317', { preparedAt: 'p1', to: 'a@x.com', again: true });
		expect(calls[0].url).toMatch(/\/gw\/onboarding\/899317\/welcome-email\/prepare$/);
		expect(JSON.parse(calls[0].init.body as string).plannerId).toBe('u');
		expect(calls[1].url).toMatch(/\/welcome-email\/send$/);
		expect(JSON.parse(calls[1].init.body as string)).toEqual({ preparedAt: 'p1', to: 'a@x.com', again: true });
	});

	it('reads a null email and throws the gateway refusal', async () => {
		stub(200, { email: null });
		expect(await getWelcomeEmail('tok', '1')).toBeNull();
		stub(409, { detail: 'A send template with that name already exists' });
		await expect(
			createSendTemplate('tok', { name: 'A', emailTemplateId: 'e1', attachments: { steps: [], templateIds: [] } })
		).rejects.toBeInstanceOf(GatewayError);
	});
});
