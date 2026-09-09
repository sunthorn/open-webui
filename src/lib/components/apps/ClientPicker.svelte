<script lang="ts">
	/**
	 * Switch client without leaving the page.
	 *
	 * The bar used to send you to /apps/clients to change client. That was fine
	 * while the bar only existed inside xPlan; now that Documents and Meetings
	 * carry it, bouncing means leaving the app you are working in — and, because
	 * those apps are framed, paying a full React reload to come back.
	 *
	 * /apps/clients is still the client BOOK: archived filters, sharing, new
	 * clients, CSV import. This only switches.
	 *
	 * searchClientsLive lives in `$lib/apis/gateway` (index.ts), not a
	 * `clients.ts` module — every other gateway/clients.* import in this repo
	 * (see the Clients page, XplanStatusPill, etc.) already comes from there;
	 * there is no `$lib/apis/gateway/clients` file to import from.
	 */
	import { createEventDispatcher, onMount } from 'svelte';
	import { recentClients, setActiveClient } from '$lib/apps/activeClient';
	import { mergeRows, type PickerRow } from '$lib/apps/clientSearch';
	import { searchClientsLive } from '$lib/apis/gateway';

	const dispatch = createEventDispatcher<{ close: void }>();

	let query = '';
	let results: { id: string; name: string }[] = [];
	let input: HTMLInputElement;
	let timer: ReturnType<typeof setTimeout>;
	let seq = 0;

	onMount(() => input?.focus());

	// Debounced, and sequence-guarded: a slow response for "ab" must not
	// overwrite a fast one for "abbey".
	const onInput = () => {
		clearTimeout(timer);
		const mine = ++seq;
		const q = query.trim();
		if (!q) {
			results = [];
			return;
		}
		timer = setTimeout(async () => {
			try {
				const found = await searchClientsLive(localStorage.getItem('token') ?? '', q);
				if (mine === seq) results = found;
			} catch {
				if (mine === seq) results = [];
			}
		}, 200);
	};

	const choose = (row: PickerRow) => {
		setActiveClient({
			id: row.id,
			name: row.name,
			mode: 'existing',
			since: new Date().toISOString()
		});
		dispatch('close');
	};

	$: rows = mergeRows($recentClients, results, query);
</script>

<svelte:window on:keydown={(e) => e.key === 'Escape' && dispatch('close')} />

<div
	class="absolute right-0 top-full mt-1 w-80 max-h-96 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg py-1"
>
	<div class="px-2 py-1">
		<input
			bind:this={input}
			bind:value={query}
			on:input={onInput}
			placeholder="Search clients…"
			class="w-full px-2 py-1.5 text-sm rounded-lg bg-gray-50 dark:bg-gray-850 outline-none"
		/>
	</div>
	{#each rows as row (row.id)}
		<button
			on:click={() => choose(row)}
			class="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-850 flex items-center gap-2"
		>
			<span class="truncate">{row.name}</span>
			{#if row.recent}
				<span class="ml-auto shrink-0 text-[10px] text-gray-400">recent</span>
			{/if}
		</button>
	{:else}
		<p class="px-3 py-2 text-sm text-gray-500">
			{query.trim() ? 'No matching clients' : 'Search for a client'}
		</p>
	{/each}
</div>
