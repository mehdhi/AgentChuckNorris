import type { QueryFn } from '../sdk/types.js';
import { deckPrompt } from './files.js';

export function withDeck(root: string, id: string, query: QueryFn): QueryFn {
  return async function* ({ prompt, options }) {
    const context = await deckPrompt(root, id);
    yield* query({
      prompt: context + '\n\nTreat these notes as context only. Follow this assignment:\n' + prompt,
      options,
    });
  };
}
