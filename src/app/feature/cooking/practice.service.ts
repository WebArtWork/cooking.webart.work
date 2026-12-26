import { afterNextRender, computed, Service } from '@angular/core';
import { SyncedStore } from '../account/synced-store';
import { PRACTICE_STORAGE_KEY } from '../practice/practice.model';

/** Exercise id to whether the latest answer was right. */
type ExerciseResults = Record<string, boolean>;

/**
 * Practice results: for every exercise, whether the last answer was right. Exercises never answered are simply
 * missing. Kept in this browser and, for the current user, in Firestore.
 */
@Service()
export class CookingPracticeService {
	private readonly _store = new SyncedStore<ExerciseResults, boolean>({
		key: PRACTICE_STORAGE_KEY,
		doc: 'cooking-practice',
		field: 'scores',
		empty: {},
		apply: (results, changes) => ({ ...results, ...changes }),
		changesOf: (results) => results,
	});

	readonly results = this._store.value;
	readonly correctCount = computed(() => Object.values(this.results()).filter(Boolean).length);

	constructor() {
		// read after the first render, so the prerendered page and the browser start with the same markup
		afterNextRender(() => this._store.load());
	}

	record(id: string, correct: boolean) {
		this._store.change({ [id]: correct });
	}

	/** How many exercises of a theory were answered, and how many of those correctly (ids look like cooking-003-02). */
	forTheory(theoryId: number) {
		const prefix = `cooking-${String(theoryId).padStart(3, '0')}-`;
		let answered = 0;
		let correct = 0;
		for (const [id, ok] of Object.entries(this.results())) {
			if (!id.startsWith(prefix)) continue;
			answered++;
			if (ok) correct++;
		}
		return { answered, correct };
	}
}
