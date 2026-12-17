import { limitMax } from '../../http/rate-limits.js';

export const roomRouteConfig = {
  rateLimit: { max: limitMax(50), timeWindow: '1 minute' },
};
