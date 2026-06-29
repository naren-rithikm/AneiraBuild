/**
 * Single source of truth for the store's WhatsApp contact number.
 * E.164 digits only, no "+". Used by the footer social icon and the
 * site-wide floating chat button.
 */
export const WHATSAPP_NUMBER = '919962322883';

/** Build a wa.me click-to-chat link with an optional prefilled message. */
export function whatsappUrl(text = "Hello Aneira, I'm interested in"): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
