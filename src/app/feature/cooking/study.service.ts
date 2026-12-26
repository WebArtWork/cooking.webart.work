import { afterNextRender, Service } from '@angular/core';
import { SyncedStore } from '../account/synced-store';
import { READING_STORAGE_KEY } from '../reading/reading.model';

/** The lessons marked as studied: kept in this browser and, for the current user, in Firestore. */
@Service()
export class CookingStudyService {
	private readonly _store = new SyncedStore<string[], boolean>({
		key: READING_STORAGE_KEY,
		doc: 'cooking-reading',
		field: 'read',
		empty: [],
		apply: (marked, changes) => [
			...marked.filter((slug) => changes[slug] !== false),
			...Object.keys(changes).filter((slug) => changes[slug] && !marked.includes(slug)),
		],
		changesOf: (marked) => Object.fromEntries(marked.map((slug) => [slug, true])),
	});

	readonly marked = this._store.value;

	constructor() {
		// read after the first render, so the prerendered page and the browser start with the same markup
		afterNextRender(() => this._store.load());
	}

	toggle(slug: string) {
		this._store.change({ [slug]: !this.marked().includes(slug) });
	}
}
