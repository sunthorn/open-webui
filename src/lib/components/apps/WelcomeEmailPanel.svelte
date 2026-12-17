<script lang="ts">
	// The one welcome email (welcome email spec §5.3; onboarding-stages §11):
	// pick who signs, the email template and the attachments → Prepare (a job
	// drafts what's missing and fills the email) → read-only preview → Send
	// (a job mails exactly that preview). Everything acts on `client`, the one
	// the page LOADED; a switch remounts this panel ({#key} on the page).
	import { createEventDispatcher, onMount } from 'svelte';
	import DOMPurify from 'dompurify';
	import { user } from '$lib/stores';
	import { syncJobs, refreshJobs, startJobPolling } from '$lib/stores/syncJobs';
	import type { OnboardingContact, Planner, SendTemplate, Step, WelcomeEmail } from '$lib/apis/gateway/onboarding';
	import {
		createSendTemplate,
		deleteSendTemplate,
		getPlanners,
		getWelcomeEmail,
		getWelcomeEmailOptions,
		listSendTemplates,
		prepareWelcomeEmail,
		sendWelcomeEmail,
		updateSendTemplate,
		type WelcomeEmailOptions
	} from '$lib/apis/gateway/welcomeEmail';
	import { DOCUMENT_STEPS, actionMessage, jobRefusal } from '$lib/apps/onboarding';
	import {
		NO_PLANNERS,
		applySendTemplate,
		canSendEmail,
		defaultPlanner,
		draftingFor,
		emailStateOf,
		needsAgain,
		sizeLabel
	} from '$lib/apps/welcomeEmail';

	export let client: string;
	export let leadOwner: string | null = null;
	export let contact: OnboardingContact | null = null;
	export let noDrive = false;

	const dispatch = createEventDispatcher<{ changed: void }>();
	const token = () => localStorage.getItem('token') ?? '';
	const STEP_LABEL: Record<string, string> = {
		'enquiry.welcome_pack': 'Welcome Pack',
		'enquiry.fsg': 'FSG',
		'enquiry.fact_find': 'Fact Find'
	};
	const STALE = 'A document changed after Prepare — prepare the email again';

	let planners: Planner[] = [];
	let options: WelcomeEmailOptions = { emailTemplates: [], documentTemplates: [], files: [] };
	let sendTemplates: SendTemplate[] = [];
	/** Bound by the page: rows left out of a sent email get a hint there. */
	export let email: WelcomeEmail | null = null;
	let loaded = false;
	let err = '';
	let notes: string[] = [];

	let plannerId = '';
	let sendTemplateId = '';
	let emailTemplateId = '';
	let steps: Step[] = [...DOCUMENT_STEPS];
	let templateIds: string[] = [];
	let fileIds: string[] = [];
	let adding = false;
	let to = '';
	let busy = false;
	// Send again is a second email to the client: one more click to confirm.
	let confirmAgain = false;

	// Send template naming / deleting, inline (no browser dialogs).
	let naming: 'save' | 'rename' | null = null;
	let stName = '';
	let confirmDelete = false;

	const load = async () => {
		const [p, o, st, e] = await Promise.allSettled([
			getPlanners(token()),
			getWelcomeEmailOptions(token(), client),
			listSendTemplates(token()),
			getWelcomeEmail(token(), client)
		]);
		if (p.status === 'fulfilled') planners = p.value;
		if (o.status === 'fulfilled') options = o.value;
		if (st.status === 'fulfilled') sendTemplates = st.value;
		if (e.status === 'fulfilled') email = e.value;
		const failed = [p, o, st, e].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
		err = failed ? actionMessage(failed.reason) : '';
		if (!loaded) {
			plannerId = email?.planner?.id ?? defaultPlanner(planners, leadOwner, $user?.id)?.id ?? '';
			emailTemplateId =
				email?.emailTemplate?.id ?? (options.emailTemplates.length === 1 ? options.emailTemplates[0].id : '');
			to = contact?.email ?? '';
		}
		loaded = true;
	};

	const reloadEmail = async () => {
		try {
			email = await getWelcomeEmail(token(), client);
		} catch (e) {
			err = actionMessage(e);
		}
	};

	onMount(() => {
		void load();
	});

	// Re-read when one of this client's email jobs leaves the running list; a
	// refusal (busy, already sent…) leaves the email as it was, so show it.
	let seen = new Set<string>();
	$: {
		const mine = new Set(
			$syncJobs.running
				.filter((j) => j.kind.startsWith('onb_email_') && j.params?.client === client)
				.map((j) => j.id)
		);
		const gone = [...seen].filter((id) => !mine.has(id));
		if (gone.length) {
			const refusal = gone.map((id) => jobRefusal($syncJobs, id)).find((m) => m);
			void reloadEmail().then(() => {
				if (refusal && email?.error?.message !== refusal) err = refusal;
				dispatch('changed');
			});
		}
		seen = mine;
	}
	$: working = $syncJobs.running.find((j) => j.kind.startsWith('onb_email_') && j.params?.client === client);
	$: drafting = draftingFor($syncJobs.running, client);
	// A redraft after Prepare makes the prepared email stale on the server;
	// re-read it when drafting ends so Send greys out without a page reload.
	let wasDrafting = false;
	$: {
		if (wasDrafting && !drafting) void reloadEmail();
		wasDrafting = drafting;
	}

	$: state = emailStateOf(email);
	$: sendingFor = plannerId && plannerId !== $user?.id ? (planners.find((p) => p.id === plannerId)?.name ?? '') : '';
	$: onBehalf = !!email?.planner && email.planner.id !== $user?.id;
	$: recipients = [...new Set([...(contact?.emails ?? []), ...(to ? [to] : [])])];
	$: chosenTemplate = sendTemplates.find((t) => t.id === sendTemplateId) ?? null;
	$: attachable = steps.length + templateIds.length + fileIds.length > 0;
	$: preview = email ? DOMPurify.sanitize(email.html, { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li'], ALLOWED_ATTR: [] }) : '';

	const pickSendTemplate = (e: Event) => {
		notes = [];
		confirmDelete = false;
		// From the event, not sendTemplateId/chosenTemplate: Svelte 5 updates
		// bind:value after this handler, so both still hold the previous pick.
		const id = (e.currentTarget as HTMLSelectElement).value;
		sendTemplateId = id;
		const picked = sendTemplates.find((t) => t.id === id);
		if (!picked) return;
		const out = applySendTemplate(picked, options.emailTemplates, options.documentTemplates);
		emailTemplateId = out.emailTemplateId ?? '';
		steps = out.steps;
		templateIds = out.templateIds;
		fileIds = [];
		notes = out.notes;
	};

	const toggleStep = (s: Step) => {
		steps = steps.includes(s) ? steps.filter((x) => x !== s) : DOCUMENT_STEPS.filter((x) => x === s || steps.includes(x));
	};

	const queued = async (work: () => Promise<unknown>) => {
		busy = true;
		err = '';
		try {
			await work();
			await refreshJobs(token());
			void startJobPolling(token());
			await reloadEmail();
		} catch (e) {
			err = actionMessage(e);
		}
		busy = false;
	};

	const prepare = () =>
		queued(() =>
			prepareWelcomeEmail(token(), client, {
				plannerId,
				emailTemplateId,
				attachments: { steps, templateIds, fileIds }
			})
		);

	const send = () => {
		if (needsAgain(email) && !confirmAgain) {
			confirmAgain = true;
			return;
		}
		confirmAgain = false;
		return queued(() =>
			sendWelcomeEmail(token(), client, {
				// The preview on screen: a Prepare by someone else since is refused.
				preparedAt: email?.preparedAt ?? '',
				...(to && contact?.emails.includes(to) ? { to } : {}),
				again: needsAgain(email)
			})
		);
	};

	const saveTemplate = async () => {
		const name = stName.trim();
		if (!name) return;
		err = '';
		try {
			if (naming === 'rename' && chosenTemplate) {
				const t = await updateSendTemplate(token(), chosenTemplate.id, { name });
				sendTemplates = sendTemplates.map((x) => (x.id === t.id ? t : x));
			} else {
				const t = await createSendTemplate(token(), {
					name,
					emailTemplateId,
					attachments: { steps, templateIds }
				});
				sendTemplates = [...sendTemplates, t].sort((a, b) => a.name.localeCompare(b.name));
				sendTemplateId = t.id;
			}
			naming = null;
		} catch (e) {
			err = actionMessage(e);
		}
	};

	const removeTemplate = async () => {
		if (!chosenTemplate) return;
		try {
			await deleteSendTemplate(token(), chosenTemplate.id);
			sendTemplates = sendTemplates.filter((t) => t.id !== chosenTemplate?.id);
			sendTemplateId = '';
			confirmDelete = false;
		} catch (e) {
			err = actionMessage(e);
		}
	};

	const field =
		'rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm';
	const small =
		'text-xs font-medium px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-850 disabled:opacity-40 transition';
</script>

<section class="rounded-2xl border border-gray-100 dark:border-gray-800 p-4 mb-4" aria-label="Welcome email">
	<div class="flex items-center justify-between gap-2 mb-3">
		<h2 class="text-sm font-semibold">Welcome email</h2>
		{#if working}<span class="text-xs text-gray-500">{working.progress || (working.kind === 'onb_email_send' ? 'Sending…' : 'Preparing…')}</span>{/if}
	</div>

	{#if err}<p class="text-xs text-red-600 dark:text-red-400 mb-2">{err}</p>{/if}

	<div class="grid gap-3 sm:grid-cols-3">
		<label class="text-xs text-gray-500 flex flex-col gap-1">
			Saved preset
			<select bind:value={sendTemplateId} on:change={pickSendTemplate} class={field}>
				<option value="">None</option>
				{#each sendTemplates as t}
					<option value={t.id}>{t.name}</option>
				{/each}
			</select>
		</label>

		<label class="text-xs text-gray-500 flex flex-col gap-1">
			Send as
			{#if loaded && planners.length === 0}
				<span class="text-xs text-amber-700 dark:text-amber-300">{NO_PLANNERS}</span>
			{:else}
				<select bind:value={plannerId} class={field}>
					<option value="" disabled>Pick a planner</option>
					{#each planners as p}
						<option value={p.id}>{p.name}{p.title ? ` — ${p.title}` : ''}</option>
					{/each}
				</select>
				{#if sendingFor}<span class="text-xs text-gray-400">You're sending for {sendingFor}</span>{/if}
			{/if}
		</label>

		<label class="text-xs text-gray-500 flex flex-col gap-1">
			Email template
			<select bind:value={emailTemplateId} class={field}>
				<option value="" disabled>Pick an email template</option>
				{#each options.emailTemplates as t}
					<option value={t.id}>{t.name}</option>
				{/each}
			</select>
			{#if loaded && options.emailTemplates.length === 0}
				<span class="text-xs text-amber-700 dark:text-amber-300"
					>No email templates yet — upload one as type Email in Documents › Templates</span
				>
			{/if}
		</label>
	</div>

	{#each notes as n}<p class="text-xs text-amber-700 dark:text-amber-300 mt-2">{n}</p>{/each}

	<div class="mt-3">
		<p class="text-xs text-gray-500 mb-1">Attachments</p>
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
			{#each DOCUMENT_STEPS as s}
				<label class="flex items-center gap-1.5">
					<input type="checkbox" checked={steps.includes(s)} on:change={() => toggleStep(s)} class="size-4 accent-black dark:accent-white" />
					{STEP_LABEL[s]}
				</label>
			{/each}
			{#each templateIds as id}
				<span class="flex items-center gap-1 text-xs rounded-full bg-gray-100 dark:bg-gray-850 px-2 py-0.5">
					{options.documentTemplates.find((t) => t.id === id)?.name ?? 'Template'}
					<button aria-label="Remove" on:click={() => (templateIds = templateIds.filter((x) => x !== id))}>×</button>
				</span>
			{/each}
			{#each fileIds as id}
				<span class="flex items-center gap-1 text-xs rounded-full bg-gray-100 dark:bg-gray-850 px-2 py-0.5">
					{options.files.find((f) => f.id === id)?.name ?? 'File'}
					<button aria-label="Remove" on:click={() => (fileIds = fileIds.filter((x) => x !== id))}>×</button>
				</span>
			{/each}
			<button class={small} on:click={() => (adding = !adding)}>+ Add</button>
		</div>
		{#if adding}
			<div class="mt-2 rounded-xl border border-gray-100 dark:border-gray-800 p-2 text-sm max-h-48 overflow-y-auto">
				{#if options.documentTemplates.length}
					<p class="text-xs text-gray-400 mb-1">Templates (drafted for this client)</p>
					{#each options.documentTemplates.filter((t) => !templateIds.includes(t.id)) as t}
						<button class="block w-full text-left px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-850" on:click={() => { templateIds = [...templateIds, t.id]; adding = false; }}>{t.name}</button>
					{/each}
				{/if}
				{#if options.files.length}
					<p class="text-xs text-gray-400 mt-2 mb-1">Files in the client's folder</p>
					{#each options.files.filter((f) => !fileIds.includes(f.id)) as f}
						<button class="block w-full text-left px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-850" on:click={() => { fileIds = [...fileIds, f.id]; adding = false; }}>{f.name}</button>
					{/each}
				{/if}
				{#if !options.documentTemplates.length && !options.files.length}
					<p class="text-xs text-gray-400">Nothing else to add.</p>
				{/if}
			</div>
		{/if}
	</div>

	<div class="flex flex-wrap items-center gap-2 mt-4">
		<button
			on:click={prepare}
			disabled={busy || !!working || drafting || !plannerId || !emailTemplateId || !attachable || noDrive}
			title={noDrive
				? 'Connect a drive in Meetings › Connections to draft documents'
				: drafting
					? 'A document is being drafted — wait for it to finish'
					: ''}
			class="rounded-xl bg-black text-white dark:bg-white dark:text-black px-3.5 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-40 transition"
		>
			{email ? 'Prepare again' : 'Prepare welcome email'}
		</button>
		{#if naming}
			<input bind:value={stName} maxlength="100" placeholder="Preset name" class={field} aria-label="Preset name" />
			<button class={small} on:click={saveTemplate} disabled={!stName.trim()}>Save</button>
			<button class={small} on:click={() => (naming = null)}>Cancel</button>
		{:else}
			<button class={small} disabled={!emailTemplateId} on:click={() => { naming = 'save'; stName = ''; }}>Save as preset</button>
			{#if chosenTemplate}
				<button class={small} on:click={() => { naming = 'rename'; stName = chosenTemplate?.name ?? ''; }}>Rename</button>
				{#if confirmDelete}
					<button class="{small} text-red-600" on:click={removeTemplate}>Delete “{chosenTemplate.name}”?</button>
				{:else}
					<button class={small} on:click={() => (confirmDelete = true)}>Delete</button>
				{/if}
			{/if}
		{/if}
	</div>

	{#if email && state !== 'preparing'}
		<div class="mt-4 rounded-xl border border-gray-100 dark:border-gray-800 p-3">
			{#if email.error && state !== 'unrecorded'}
				<p class="text-xs text-red-600 dark:text-red-400 mb-2">{email.error.message}</p>
			{/if}
			{#if state === 'unrecorded' || (email.maybeSent && !email.sent)}
				<p class="text-xs text-amber-700 dark:text-amber-300 mb-2">
					This email may already have gone out — check Sent Items before using Send again.
				</p>
			{/if}
			{#if state === 'stale'}<p class="text-xs text-amber-700 dark:text-amber-300 mb-2">{STALE}</p>{/if}
			{#if email.subject}
				<dl class="text-sm grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-1">
					<dt class="text-gray-400">From</dt>
					<dd>
						{email.planner?.name ?? ''}{#if onBehalf}<span class="text-gray-400">&nbsp;· sent by you for them</span>{/if}
					</dd>
					<dt class="text-gray-400">To</dt>
					<dd>
						{#if recipients.length > 1}
							<select bind:value={to} class={field} aria-label="Send to">
								{#each recipients as addr}<option value={addr}>{addr}</option>{/each}
							</select>
						{:else}
							{to || '(no email on file — add it in XPLAN)'}
						{/if}
						{#if email.testServer}
							<p class="text-xs text-amber-700 dark:text-amber-300 mt-1">
								Test server: this goes to {email.testTo ?? 'you'}, marked TEST, not to the client.
							</p>
						{/if}
					</dd>
					<dt class="text-gray-400">Subject</dt>
					<dd class="font-medium">{email.subject}</dd>
				</dl>
				<div class="mt-3 text-sm prose prose-sm dark:prose-invert max-w-none border-t border-gray-100 dark:border-gray-800 pt-3">
					{@html preview}
				</div>
				<ul class="mt-3 text-xs space-y-1">
					{#each email.attachments as att}
						<li>
							📎 {#if att.url.startsWith('https:')}<a href={att.url} target="_blank" rel="noopener" class="underline">{att.name}</a>{:else}{att.name}{/if}
							<span class="text-gray-400">· {sizeLabel(att.size)}{att.template ? ` · ${att.template.name}${att.template.versionNumber ? ` v${att.template.versionNumber}` : ''}` : ''}</span>
						</li>
					{/each}
				</ul>
				{#if email.emailTemplate}
					<p class="text-xs text-gray-400 mt-2">
						Email template: {email.emailTemplate.name} v{email.emailTemplate.versionNumber}
					</p>
				{/if}
				{#if email.sent}
					<p class="text-xs text-gray-400 mt-1">
						{#if email.sent.deliveredTo}Test copy sent to {email.sent.deliveredTo} (meant for {email.sent.to}){:else}Sent to {email.sent.to}{/if}
						· {new Date(email.sent.at).toLocaleString()}
					</p>
				{/if}
				<div class="flex justify-end items-center gap-2 mt-3">
					{#if confirmAgain}
						<span class="text-xs text-amber-700 dark:text-amber-300"
							>{email.sent?.deliveredTo ? 'A test copy already went out.' : 'The client already has this email.'}</span
						>
						<button class={small} on:click={() => (confirmAgain = false)}>Cancel</button>
					{/if}
					<button
						on:click={send}
						disabled={busy || !!working || !canSendEmail(email, to)}
						class="rounded-xl bg-black text-white dark:bg-white dark:text-black px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-40 transition"
					>
						{confirmAgain
							? `Send a second copy to ${email.testServer ? (email.testTo ?? 'you') : to}`
							: needsAgain(email)
								? 'Send again'
								: 'Send'}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</section>
