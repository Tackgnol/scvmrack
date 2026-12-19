import type { z } from "zod";
import type { obrApprovalSchema } from "./ObrApproval.schemas";

export type ObrApprovalFields = z.infer<typeof obrApprovalSchema>;
