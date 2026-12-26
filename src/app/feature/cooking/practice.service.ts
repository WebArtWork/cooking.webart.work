import { afterNextRender, computed, effect, inject, Service, signal, untracked } from '@angular/core';
import type { User } from 'firebase/auth';
import { ExerciseResults, UserDataService } from '../account/user-data.service';
import { AuthService } from '../auth/auth.service';
import { PRACTICE_STORAGE_KEY } from '../practice/practice.model';

/**
 * Practice results: for every exercise, whether the last answer was right. Exercises never answered are simply
 * missing. Kept in this browser and, for the current user, in Firestore.
 */
@Service()
export class CookingPracticeService {
	private readonly _auth = inject(AuthService);
	private readonly _data = inject(UserDataService);
	private _current: { uid: string; guest: boolean } | null = null;
	private _loaded = false;

	/** Exercise id to whether the latest answer was correct. */
	readonly results = signal<ExerciseResults>({});
	readonly correctCount = computed(() => Object.values(this.results()).filter(Boolean).length);

	constructor() {
		// read after the first render, so the prerendered page and the browser start with the same markup
		afterNextRender(() => this._load());
		effect(() => {
			const user = this._auth.user();
			if (user) untracked(() => void this._adopt(user));
		});
	}

	record(id: string, correct: boolean) {
		this._setLocal({ ...this.results(), [id]: correct });
		if (this._current) void this._data.setResult(this._current.uid, id, correct);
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

	/** A user arrived. Only a guest's results move on, into the account they sign in with. */
	private async _adopt(user: User) {
		this._load();
		const previous = this._current;
		this._current = { uid: user.uid, guest: user.isAnonymous };
		if (previous?.uid === user.uid) return;
		if (previous && (user.isAnonymous || !previous.guest)) this._setLocal({});

		const before = this.results();
		const saved = await this._data.mergeResults(user.uid, before);
		if (!saved || this._current.uid !== user.uid) return;
		// answers given while this loaded are newer than the saved ones
		const fresh = Object.entries(this.results()).filter(([id, ok]) => before[id] !== ok);
		this._setLocal({ ...this.results(), ...saved, ...Object.fromEntries(fresh) });
	}

	private _setLocal(results: ExerciseResults) {
		this.results.set(results);
		try {
			localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(results));
		} catch {
			// storage full or blocked: the results last for this visit only
		}
	}

	private _load() {
		if (this._loaded) return;
		this._loaded = true;
		try {
			const raw: unknown = JSON.parse(localStorage.getItem(PRACTICE_STORAGE_KEY) ?? '{}');
			if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
			const clean: ExerciseResults = {};
			for (const [id, value] of Object.entries(raw)) if (typeof value === 'boolean') clean[id] = value;
			this.results.set(clean);
		} catch {
			// nothing readable: start empty
		}
	}
}
