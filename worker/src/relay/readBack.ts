import type { TurnResponse } from "../../../shared/types";

/**
 * Spell a callback number digit by digit for TTS.
 * "555-1234" becomes "5 5 5 1 2 3 4".
 */
export function spellPhone(phone: string): string {
  const digits: string[] = [];
  for (const char of phone) {
    if (char >= "0" && char <= "9") digits.push(char);
  }
  return digits.join(" ");
}

/**
 * When Bella is confirming a callback number, the spoken line reads the
 * digits separately. The stored extract.phone stays in its original form.
 */
export function spokenForTurn(response: TurnResponse): string {
  const phone = response.extract.phone?.trim() ?? "";
  if (response.intent !== "confirming_number" || phone.length === 0) {
    return response.bellaText;
  }
  const spelled = spellPhone(phone);
  if (!spelled) return response.bellaText;
  if (response.bellaText.includes(phone)) {
    return response.bellaText.replace(phone, spelled);
  }
  return `${response.bellaText} I have ${spelled}. Does that sound right?`;
}
