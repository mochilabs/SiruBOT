import { CircuitBreaker } from '@sirubot/app-kit';
import { getLogger } from './logger.ts';

export const breaker = new CircuitBreaker(5, 60_000, getLogger('breaker'));
