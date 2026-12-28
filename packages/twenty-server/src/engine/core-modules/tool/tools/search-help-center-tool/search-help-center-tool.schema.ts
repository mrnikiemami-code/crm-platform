import { z } from 'zod';

export const SearchHelpCenterInputZodSchema = z.object({
  query: z.string().describe('Search the built-in CRM help centre'),
});

export type SearchHelpCenterInput = z.infer<
  typeof SearchHelpCenterInputZodSchema
>;
