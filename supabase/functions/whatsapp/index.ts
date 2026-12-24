import { criaServidor } from './servidor.js';
Deno.serve(criaServidor({ env: (k: string) => Deno.env.get(k) }));
