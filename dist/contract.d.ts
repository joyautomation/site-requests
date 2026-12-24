import type { AuthorRef, RequestStore } from './store.js';
export declare function runStoreContract(makeStore: () => RequestStore | Promise<RequestStore>, authors?: [AuthorRef, AuthorRef]): void;
