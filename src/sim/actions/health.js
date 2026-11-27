// Owner: P1 — stubs from skeleton.
import { stub } from './registry.js';
import { HEALTH } from '../../config.js';

stub('infirmary:queue', { label: 'Take a number' });
stub('hospital:consult', { label: 'Hospital consult', costCr: HEALTH.hospital.costCr, minutes: HEALTH.hospital.minutes });
stub('hospital:payDebt', { label: 'Pay hospital debt' });
