import { organizerPrice } from './config';

export function OrganizerPrice({ price = organizerPrice, promotional = true, offer }: { price?: string; promotional?: boolean; offer?: { label: string; regularPrice: string } }) {
  return <div className="organizer-price">
    <span className="organizer-price-label">{offer?.label ?? (promotional ? 'Preço promocional' : 'Pagamento único')}</span>
    {offer && <span>Preço regular previsto <s>{offer.regularPrice}</s></span>}
    <strong>{price}</strong>
    <span>Pagamento único · Licença vitalícia</span>
  </div>;
}
