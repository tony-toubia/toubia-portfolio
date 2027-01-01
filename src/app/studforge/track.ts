import { track as send } from '@vercel/analytics';

// The six steps of the funnel. Counts and kit numbers only, never what
// someone owns, types or photographs.
export type Step =
  | 'explode'
  | 'set_claimed'
  | 'gap_viewed'
  | 'get_pieces_clicked'
  | 'offer_or_order_started'
  | 'order_completed';
export function track(step: Step, data?: Record<string, string | number | boolean>) {
  try {
    send(step, data);
  } catch {
    /* Analytics must never interrupt a click. */
  }
}
