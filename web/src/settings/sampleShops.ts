import type { ShopConfig } from "../../../shared/types";

/**
 * Three preset ShopConfig objects.
 * Each can be loaded with one tap ("Load this shop") in the settings drawer,
 * which writes the preset to localStorage key "bella.shop".
 */

export const SAMPLE_SHOPS: ShopConfig[] = [
  {
    name: "Ridgeline Auto Repair",
    hours: "Mon–Fri 8 am–5 pm, Sat 9 am–2 pm",
    services: ["oil change", "brakes", "tires", "diagnostics"],
    greeting: "Thanks for calling Ridgeline Auto Repair!",
  },
  {
    name: "Main Street Salon",
    hours: "Tue–Sat 9 am–6 pm",
    services: ["cut", "color", "highlights", "blowout"],
    greeting: "Thank you for calling Main Street Salon!",
  },
  {
    name: "Valley Feed Store",
    hours: "Mon–Sat 7 am–6 pm",
    services: ["hay", "grain", "livestock feed", "fencing supplies"],
    greeting: "Thanks for calling Valley Feed Store!",
  },
];
