/** The mill's stages and which one each step of the road belongs to. Free of the database, so a browser component can use it. */
export const LANES = ["intake", "drying", "milling", "packing", "dispatch"] as const;
export type Lane = (typeof LANES)[number];
export const STEP_LANE: Record<string, Lane> = { weigh: "intake", drying: "drying", milling: "milling", packing: "packing", dispatch: "dispatch", handBack: "dispatch", fee: "dispatch" };
