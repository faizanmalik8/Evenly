/**
 * WhatsApp button (F4): opens WhatsApp with a ready message. Manual and free: a wa.me link,
 * no WhatsApp API. With a phone number it opens that chat; without one the user picks a chat
 * or a group chat. In Capacitor later the same https link opens the WhatsApp app.
 */
export function whatsappLink(text: string, phone?: string | null): string {
  const digits = phone?.replace(/\D/g, '') ?? '';
  const target = /^923\d{9}$/.test(digits) ? digits : '';
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
}
