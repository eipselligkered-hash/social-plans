// The 12 months of 2027 (blank). Added on first sign-in if the account has none of them yet.
import { YEAR } from './logic.js?v=1';
export const MONTH_SEED = Array.from({ length: 12 }, (_, i) => ({ year: YEAR, month: i + 1 }));
