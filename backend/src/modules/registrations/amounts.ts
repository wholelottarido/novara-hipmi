/**
 * Ticket price snapshot vs. the payment attempt amount: the difference is the flat admin fee charged
 * at registration time (registrations created before the fee existed have none).
 */
export function registrationAmounts(ticketPriceIdr: number, attemptAmountIdr: number | undefined) {
  const amountIdr = attemptAmountIdr ?? ticketPriceIdr;
  return { amountIdr, ticketPriceIdr, adminFeeIdr: Math.max(0, amountIdr - ticketPriceIdr) };
}
