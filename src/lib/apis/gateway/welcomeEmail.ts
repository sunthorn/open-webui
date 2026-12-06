// The one welcome email: planners, prepare, send, send templates.
// Contract: shared-contracts/onboarding-stages.md §11.
import { gatewayError, gatewayUrl } from './index';
import type { Planner, SendTemplate, Step, TemplateOption, WelcomeEmail } from './onboarding';

const auth = (token: string) => ({
	Authorization: `Bearer ${token}`,
	'Content-Type': 'application/json'
});
const root = () => `${gatewayUrl()}/gw/onboarding`;
const base = (client: string) => `${root()}/${encodeURIComponent(client)}/welcome-email`;

const call = async <T>(url: string, init: RequestInit, token: string): Promise<T> => {
	const res = await fetch(url, { ...init, headers: auth(token) });
	if (!res.ok) throw await gatewayError(res);
	return await res.json();
};

export interface WelcomeEmailOptions {
	emailTemplates: TemplateOption[];
	documentTemplates: TemplateOption[];
	files: { id: string; name: string; url: string }[];
}

export interface PrepareInput {
	plannerId: string;
	emailTemplateId: string;
	attachments: { steps: Step[]; templateIds: string[]; fileIds: string[] };
}

export const getPlanners = async (token: string): Promise<Planner[]> =>
	(await call<{ planners: Planner[] }>(`${root()}/planners`, {}, token)).planners ?? [];

export const getWelcomeEmail = async (token: string, client: string): Promise<WelcomeEmail | null> =>
	(await call<{ email: WelcomeEmail | null }>(base(client), {}, token)).email;

export const getWelcomeEmailOptions = async (token: string, client: string): Promise<WelcomeEmailOptions> =>
	await call(`${base(client)}/options`, {}, token);

/** Queue Prepare. A second click adopts the running prepare. */
export const prepareWelcomeEmail = async (
	token: string,
	client: string,
	input: PrepareInput
): Promise<{ jobId: string; status: string }> =>
	await call(`${base(client)}/prepare`, { method: 'POST', body: JSON.stringify(input) }, token);

/** Queue Send of the prepared snapshot. `again` only after the client has had it. */
export const sendWelcomeEmail = async (
	token: string,
	client: string,
	input: { preparedAt: string; to?: string; again?: boolean }
): Promise<{ jobId: string; status: string }> =>
	await call(`${base(client)}/send`, { method: 'POST', body: JSON.stringify(input) }, token);

export const listSendTemplates = async (token: string): Promise<SendTemplate[]> =>
	(await call<{ sendTemplates: SendTemplate[] }>(`${root()}/send-templates`, {}, token)).sendTemplates ?? [];

type SendTemplateInput = Pick<SendTemplate, 'name' | 'emailTemplateId' | 'attachments'>;

export const createSendTemplate = async (token: string, t: SendTemplateInput): Promise<SendTemplate> =>
	(await call<{ sendTemplate: SendTemplate }>(`${root()}/send-templates`, { method: 'POST', body: JSON.stringify(t) }, token))
		.sendTemplate;

export const updateSendTemplate = async (
	token: string,
	id: string,
	t: Partial<SendTemplateInput>
): Promise<SendTemplate> =>
	(
		await call<{ sendTemplate: SendTemplate }>(
			`${root()}/send-templates/${encodeURIComponent(id)}`,
			{ method: 'PUT', body: JSON.stringify(t) },
			token
		)
	).sendTemplate;

export const deleteSendTemplate = async (token: string, id: string): Promise<void> => {
	await call(`${root()}/send-templates/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
};
