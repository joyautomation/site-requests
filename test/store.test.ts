import { runStoreContract } from '../src/lib/contract.js';
import { memoryStore } from '../src/lib/memory-store.js';

runStoreContract(() => memoryStore());
