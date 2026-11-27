// Owner: P2 — stubs from skeleton.
import { stub } from './registry.js';
import { CLOTHING } from '../../config.js';

stub('wash:hall', { label: 'Wash your clothes', costCr: CLOTHING.wash.hall.costCr, minutes: CLOTHING.wash.hall.minutes, pose: 'wash', detail: () => 'Clean → 100' });
stub('wash:trough', { label: 'Wash at the trough', minutes: CLOTHING.wash.trough.minutes, pose: 'wash', detail: () => 'Clean → 80, wet 6 h' });
stub('mend:kit', { label: 'Mend your clothes', minutes: CLOTHING.mend.minutes, anywhere: true });
stub('outfit:change', { label: 'Change clothes', minutes: CLOTHING.outfitMinutes });
