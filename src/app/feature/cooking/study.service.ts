import { afterNextRender, effect, inject, Service, signal, untracked } from '@angular/core';
import type { User } from 'firebase/auth';
import { UserDataService } from '../account/user-data.service';
import { AuthService } from '../auth/auth.service';
import { READING_STORAGE_KEY } from '../reading/reading.model';

/** The lessons marked as studied: kept in this browser and, for the current user, in Firestore. */
@Service()
export class CookingStudyService {
	private readonly _auth = inject(AuthService);
	private readonly _data = inject(UserDataService);
	private _current: { uid: string; guest: boolean } | null = null;
	private _loaded = false;
	/** Marks taken off while the saved ones were loading, so they do not come back. */
	private readonly _unmarked = new Set<string>();

	readonly marked = signal<string[]>([]);

	constructor() {
		// read after the first render, so the prerendered page and the browser start with the same markup
		afterNextRender(() => this._load());
		effect(() => {
			const user = this._auth.user();
			if (user) untracked(() => void this._adopt(user));
		});
	}

	toggle(slug: string) {
		const marked = this.marked();
		const read = !marked.includes(slug);
		this._setLocal(read ? [...marked, slug] : marked.filter((item) => item !== slug));
		if (read) this._unmarked.delete(slug);
		else this._unmarked.add(slug);
		if (this._current) void this._data.setRead(this._current.uid, slug, read);
	}

	/** A user arrived. Only a guest's marks move on, into the account they sign in with. */
	private async _adopt(user: User) {
		this._load();
		const previous = this._current;
		this._current = { uid: user.uid, guest: user.isAnonymous };
		if (previous?.uid === user.uid) return;
		if (previous && (user.isAnonymous || !previous.guest)) this._setLocal([]);

		this._unmarked.clear();
		const saved = await this._data.mergeReading(user.uid, this.marked());
		if (!saved || this._current.uid !== user.uid) return;
		this._setLocal([...new Set([...this.marked(), ...saved])].filter((slug) => !this._unmarked.has(slug)));
		// the merge may have saved them again
		for (const slug of this._unmarked) void this._data.setRead(user.uid, slug, false);
	}

	private _setLocal(slugs: string[]) {
		this.marked.set(slugs);
		try {
			localStorage.setItem(READING_STORAGE_KEY, JSON.stringify(slugs));
		} catch {
			// storage full or blocked: the marks last for this visit only
		}
	}

	private _load() {
		if (this._loaded) return;
		this._loaded = true;
		try {
			const raw: unknown = JSON.parse(localStorage.getItem(READING_STORAGE_KEY) ?? '[]');
			if (Array.isArray(raw)) this.marked.set(raw.filter((v): v is string => typeof v === 'string'));
		} catch {
			// nothing readable: start empty
		}
	}
}
