/**
 * Split Bella's line into Conversation Relay text tokens.
 * Whitespace stays attached to the preceding word so Twilio doesn't run
 * words together. The last token is the one with last:true.
 */
export function tokenizeForRelay(text: string): string[] {
  const parts = text.split(/(\s+)/).filter((part) => part.length > 0);
  const tokens: string[] = [];
  for (const part of parts) {
    if (/^\s+$/.test(part)) {
      if (tokens.length > 0) tokens[tokens.length - 1] += part;
    } else {
      tokens.push(part);
    }
  }
  return tokens.length > 0 ? tokens : [text];
}
