import { formatRupiah } from "@/lib/format";

/** Ticket price + admin fee lines inside a `<dl>` (only when a fee was charged); the total row follows. */
export function AmountRows({ ticketPriceIdr, adminFeeIdr }: { ticketPriceIdr: number; adminFeeIdr: number }) {
  if (!(adminFeeIdr > 0)) return null;
  return (
    <>
      <div>
        <dt>Harga tiket</dt>
        <dd>{formatRupiah(ticketPriceIdr)}</dd>
      </div>
      <div>
        <dt>Biaya admin</dt>
        <dd>{formatRupiah(adminFeeIdr)}</dd>
      </div>
    </>
  );
}
