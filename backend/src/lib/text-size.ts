import { z } from "zod";

// Banner text size picked in the admin (Prisma enum TextSize). AUTO = the
// storefront's default sizing.
export const textSizeSchema = z.enum(["AUTO", "SMALL", "MEDIUM", "LARGE"]);
export type TextSizeInput = z.infer<typeof textSizeSchema>;
