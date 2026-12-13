// Keep the original JSON in one transaction, separate from taxpayer profiles.
// A failed or interrupted write leaves the previous snapshot available.
export function releaseSnapshot<T>(database: string, storeName: string, key: string, replacement?: T): Promise<T | undefined> {
	if (replacement === undefined) {
		return releaseRequest<T | undefined>(database, storeName, 'readonly', store => store.get(key));
	}
	return releaseRequest(database, storeName, 'readwrite', store => store.put(replacement, key)).then(() => undefined);
}

export function releaseKeys(database: string, storeName: string) {
	return releaseRequest(database, storeName, 'readonly', store => store.getAllKeys());
}

function releaseRequest<T>(
	database: string, storeName: string, mode: IDBTransactionMode,
	request: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(database, 1);
		open.onupgradeneeded = () => open.result.createObjectStore(storeName);
		open.onerror = () => reject(open.error);
		open.onsuccess = () => {
			const db = open.result;
			try {
				const transaction = db.transaction(storeName, mode);
				const operation = request(transaction.objectStore(storeName));
				transaction.oncomplete = () => resolve(operation.result);
				transaction.onabort = () => reject(transaction.error);
			} catch (error) {
				reject(error);
			} finally {
				db.close();
			}
		};
	});
}
