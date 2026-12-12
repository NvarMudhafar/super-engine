/**
 * WhatsApp links for numbers as people type them ("0750 123 4567", "+964 750…"),
 * the same rules as the iPhone app's (FolioKit/Reminders.swift): an Iraqi number
 * written locally gets 964 in front.
 */
export function whatsAppNumber(phone: string | null | undefined): string | null {
  let n = (phone ?? '').replace(/[^\d+]/g, '').replace(/\+/g, '');
  if (n.length < 5) return null;
  if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = `964${n.slice(1)}`;
  return n;
}

/** A wa.me link that opens the chat with `text` typed in; nothing is sent until they press send. */
export function whatsAppLink(phone: string | null | undefined, text?: string): string | null {
  const n = whatsAppNumber(phone);
  if (!n) return null;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
