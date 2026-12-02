import { organizerPrice } from './config';

export function OrganizerPrice({ price = organizerPrice, promotional = true }: { price?: string; promotional?: boolean }) {
  return <div className="organizer-price">
    <span className="organizer-price-label">{promotional ? 'Preço promocional' : 'Pagamento único'}</span>
    <strong>{price}</strong>
    <span>Pagamento único · Licença vitalícia</span>
  </div>;
}
