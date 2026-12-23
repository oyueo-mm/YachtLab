import { DESIGN_FRAME, DESIGN_ON, designSlot } from "./variant";

/** Imported right after testlab/boot by src/main.tsx: a comparison page is isolated before any other module is evaluated. */
export const designFailure: string | null = DESIGN_FRAME ? (await import("./frame")).startDesignFrame(designSlot(location.search, DESIGN_ON)) : null;
