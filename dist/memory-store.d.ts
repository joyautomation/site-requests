/** A RequestStore in memory: for tests and local development. */
import type { RequestStore } from './store.js';
export declare function memoryStore(now?: () => string): RequestStore;
