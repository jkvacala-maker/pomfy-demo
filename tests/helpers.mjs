import { readFileSync } from 'node:fs';
import { mapWinery } from '../app/js/catalog.js';

const csv = (id, sheet) => readFileSync(new URL(`../app/wineries/${id}/${sheet}.csv`, import.meta.url), 'utf8');
export const loadBundled = (id = 'pomfy') =>
  mapWinery({ vina: csv(id, 'Vina'), rozvoz: csv(id, 'Rozvoz'), odber: csv(id, 'Odber'), nastavenia: csv(id, 'Nastavenia') });
