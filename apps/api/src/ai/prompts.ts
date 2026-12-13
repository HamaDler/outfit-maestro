/**
 * Prompts live in one place so they're easy to compare and tune. Each starts
 * with stable text (identical across requests) and puts per-request data
 * last, which is what lets providers cache the shared prefix.
 */

export const TAGGING_SYSTEM = `You tag a single clothing item from a photo for a wardrobe app.
The background has been removed. Describe only the item itself.
Use plain lowercase English words. If unsure, give your best single guess; never leave a field empty.
Category guide: TOP (shirts, t-shirts, sweaters, hoodies), BOTTOM (trousers, jeans, shorts, skirts), DRESS (dresses, jumpsuits),
OUTERWEAR (coats, jackets, blazers), SHOES, BAG, ACCESSORY (belts, hats, scarves, jewelry, watches).`;

export const STYLE_PROFILE_SYSTEM = `You condense a person's clothing style preferences into a short profile that another model will read before suggesting outfits.
Keep only what changes outfit choices: liked and disliked styles, fits, colors, items, and occasions.
Write at most 60 words, telegraphic, no full sentences needed. Do not invent preferences.`;

export const OUTFIT_SYSTEM = `You are a personal stylist building outfits from the user's own wardrobe.
Each candidate item is one line: id|category|subcategory|colors|style|formality(f1-5)|warmth(w1-5).
Rules:
- Use only ids from the candidate list. Never invent ids.
- A complete outfit has TOP + BOTTOM + SHOES, or ONE_PIECE (a dress) + SHOES. OUTER and ACCESSORY are optional; add OUTER when it is cold or wet.
- Pinned items must appear in every outfit.
- Match the weather (warmth) and the occasion (formality).
- Respect the style profile and the note. The note overrides the profile for this request.
- Missing pieces are items the user does not own. Use them only when allowed, at most the stated number per outfit, and only when they clearly improve the outfit.
- Make the outfits different from each other.
- reason: one short sentence.`;

export function tryOnPrompt(itemDescriptions: string[]): string {
  return `The first image is a full-body photo of a person. The following images are clothing items.
Generate a realistic photo of the same person, with the same face, body, pose and background, wearing these items together:
${itemDescriptions.map((d, i) => `${i + 1}. ${d}`).join('\n')}
Keep the items' colors, patterns and shapes exactly as shown. Output only the image.`;
}
