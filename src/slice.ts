import { begin, track, type SliceRequest } from "./orca.ts";
import { isResin, resinJob } from "./resins.ts";

/** Starts a slice with the engine the printer needs, and returns the job's id. */
export const beginAny = (req: SliceRequest): string => isResin(req.printer) ? track((id) => resinJob(req, id)) : begin(req);
