// The two lists the browser needs by name rather than by type.
//
// They live apart from schema.ts because that file is built on zod, and the browser has
// no business downloading a validation library to know that there are twenty-eight kinds
// of place. schema.ts imports them back, so there is still one list of each.
export const placeTypes = [
  "worship", "library", "cafe", "food", "nightlife", "museum", "gallery", "theatre", "music", "cinema", "park",
  "view", "gym", "courts", "climbing", "pool", "books", "community", "campus", "bank", "work", "thrift", "market",
  "dealer", "garage", "fuel", "bikes", "maker",
] as const;
export type PlaceType = (typeof placeTypes)[number];

/**
 * The notes the AI keeps in front of itself. "avoid" is the one it learns the hard way:
 * what he has turned down and why, so a suggestion he has already rejected never comes
 * back wearing a different hat.
 */
export const coreBlocks = ["about", "people", "now", "style", "avoid"] as const;
export type CoreBlock = (typeof coreBlocks)[number];
