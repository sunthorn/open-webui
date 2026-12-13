// The one welcome email panel's pure helpers (onboarding-stages §11).
import type { SyncJob } from '$lib/apis/gateway/jobs';
import type {
	Planner,
	SendTemplate,
	Step,
	TemplateOption,
	WelcomeEmail
} from '$lib/apis/gateway/onboarding';

export const NOT_IN_EMAIL_HINT = "Not in the email — tick when you've given it another way.";
export const NO_PLANNERS =
	'No planners yet — switch on Planner for each planner in Admin → Users';

/** On behalf of: the client's planner if they are one, else me if I am, else nobody. */
export const defaultPlanner = (
	planners: Planner[],
	leadOwner: string | null | undefined,
	me: string | null | undefined
): Planner | null =>
	planners.find((p) => p.id === leadOwner) ?? planners.find((p) => p.id === me) ?? null;

/**
 * A send template → the panel's picks. A send template points at templates,
 * not versions; one no longer published is left out with a note, never
 * prepared with a dead id.
 */
export const applySendTemplate = (
	t: SendTemplate,
	emailTemplates: TemplateOption[],
	documentTemplates: TemplateOption[]
): { emailTemplateId: string | null; steps: Step[]; templateIds: string[]; notes: string[] } => {
	const notes: string[] = [];
	const emailOk = emailTemplates.some((e) => e.id === t.emailTemplateId);
	if (!emailOk)
		notes.push(`The email template in saved preset "${t.name}" is no longer published — pick an email template`);
	const published = new Set(documentTemplates.map((d) => d.id));
	const templateIds = t.attachments.templateIds.filter((id) => published.has(id));
	if (templateIds.length < t.attachments.templateIds.length)
		notes.push('An added template is no longer published and was left out');
	return {
		emailTemplateId: emailOk ? t.emailTemplateId : null,
		steps: [...t.attachments.steps],
		templateIds,
		notes
	};
};

export type EmailState =
	| 'none'
	| 'preparing'
	| 'ready'
	| 'stale'
	| 'sending'
	| 'sent'
	| 'unrecorded'
	| 'failed';

export const emailStateOf = (e: WelcomeEmail | null): EmailState => {
	if (!e) return 'none';
	if (e.status === 'preparing' || e.status === 'sending') return e.status;
	if (e.error?.code === 'sent_unrecorded' || e.maybeSent) return 'unrecorded';
	if (e.status === 'failed') return 'failed';
	if (e.stale) return 'stale';
	return e.status === 'sent' ? 'sent' : 'ready';
};

/** Send is offered on a finished, fresh preview with a recipient. */
export const canSendEmail = (e: WelcomeEmail | null, to: string): boolean => {
	if (!e || !to || e.stale || !e.subject || !e.attachments.length) return false;
	if (e.status === 'failed') return e.error?.phase !== 'prepare';
	return e.status === 'ready' || e.status === 'sent';
};

/** Send needs `again` once the client has had this email (or may have). */
export const needsAgain = (e: WelcomeEmail | null): boolean =>
	!!e && (!!e.sent || !!e.maybeSent || e.error?.code === 'sent_unrecorded');

/** Prepare waits for a row of this client being drafted (the page's auto-draft, a Regenerate). */
export const draftingFor = (running: SyncJob[], client: string): boolean =>
	running.some((j) => j.kind === 'onb_draft' && j.params?.client === client);

/** A row left out of a sent email: the planner ticks it when handed over another way. */
export const leftOutOf = (e: WelcomeEmail | null, step: Step): boolean =>
	!!e?.sent && !e.attachments.some((a) => a.step === step);

export const sizeLabel = (bytes: number): string =>
	bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
