import { inject, Service } from '@angular/core';
import { FirebaseService } from '../firebase/firebase.service';

/** Exercise id to whether the latest answer was right. */
export type ExerciseResults = Record<string, boolean>;

/**
 * What is kept for a user in Firestore, under `users/{uid}/progress`. Rules: firestore.rules.
 * Results are always merged with the saved copy in a transaction, so a failed read or another device can never
 * make an older copy replace a newer one. When that fails, the result is `null` and this browser keeps its own copy.
 */
@Service()
export class UserDataService {
	private readonly _firebase = inject(FirebaseService);

	/** Adds exercise results to the saved ones; a saved answer stays. Gives back everything that is saved now. */
	async mergeResults(uid: string, results: ExerciseResults): Promise<ExerciseResults | null> {
		return this._merge<ExerciseResults>(
			uid,
			'cooking-practice',
			'scores',
			{},
			(saved) => ({ ...results, ...saved }),
			(a, b) => Object.keys(a).length === Object.keys(b).length,
		);
	}

	/** Keeps the latest answer to one exercise, leaving the other saved results alone. */
	async setResult(uid: string, id: string, correct: boolean): Promise<void> {
		try {
			const db = await this._firebase.firestore();
			if (!db) return;
			const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');
			await setDoc(
				doc(db, 'users', uid, 'progress', 'cooking-practice'),
				{ scores: { [id]: correct }, updatedAt: serverTimestamp() },
				{ merge: true },
			);
		} catch (error) {
			console.error('Could not save the result.', error);
		}
	}

	/** Adds lessons marked as read to the saved ones. Gives back everything that is saved now. */
	async mergeReading(uid: string, read: string[]): Promise<string[] | null> {
		return this._merge<string[]>(
			uid,
			'cooking-reading',
			'read',
			[],
			(saved) => [...new Set([...saved, ...read])],
			(a, b) => a.length === b.length,
		);
	}

	/** Marks one lesson as read, or takes the mark off, leaving the other saved marks alone. */
	async setRead(uid: string, slug: string, read: boolean): Promise<void> {
		try {
			const db = await this._firebase.firestore();
			if (!db) return;
			const { arrayRemove, arrayUnion, doc, serverTimestamp, setDoc } = await import('firebase/firestore');
			await setDoc(
				doc(db, 'users', uid, 'progress', 'cooking-reading'),
				{ read: read ? arrayUnion(slug) : arrayRemove(slug), updatedAt: serverTimestamp() },
				{ merge: true },
			);
		} catch (error) {
			console.error('Could not save the lessons read.', error);
		}
	}

	private async _merge<T>(
		uid: string,
		id: string,
		field: string,
		empty: T,
		merge: (saved: T) => T,
		same: (a: T, b: T) => boolean,
	): Promise<T | null> {
		try {
			const db = await this._firebase.firestore();
			if (!db) return null;
			const { doc, runTransaction, serverTimestamp } = await import('firebase/firestore');
			const ref = doc(db, 'users', uid, 'progress', id);
			return await runTransaction(db, async (transaction) => {
				const saved = ((await transaction.get(ref)).data()?.[field] as T | undefined) ?? empty;
				const merged = merge(saved);
				if (!same(merged, saved)) transaction.set(ref, { [field]: merged, updatedAt: serverTimestamp() });
				return merged;
			});
		} catch (error) {
			console.error(`Could not save the progress (${id}).`, error);
			return null;
		}
	}
}
