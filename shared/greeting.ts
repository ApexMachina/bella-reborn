import type { ShopConfig } from "./types";

/**
 * The line Twilio plays as welcomeGreeting and the line the browser speaks
 * on the greeting state. One sentence, so the phone path and the browser
 * path don't greet twice and don't drift apart.
 */
export function buildSpokenGreeting(shop: ShopConfig): string {
  const greeting = shop.greeting.trim() || "Thank you for calling!";
  const name = shop.name.trim() || "the shop";
  return `${greeting} I'm Bella, the AI receptionist for ${name}. How can I help you today?`;
}
