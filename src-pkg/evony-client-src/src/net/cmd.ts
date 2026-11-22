// ActionFactory: send a command and get its reply, typed from the protocol (CommandResponse: ok 1 = success,
// otherwise errorMsg says why).
import { net } from './socket';
import type { Requests, Replies } from './protocol';

export type Reply<K extends string> = (K extends keyof Replies ? Replies[K] : any) & { ok: number; errorMsg?: string; msg?: string };
export function cmd<K extends keyof Requests>(c: K, data: Requests[K]): Promise<Reply<K & string>> { return net.call(c as string, data); }
export const OK = 1;
