import { z } from 'zod';

export const deskIdSchema = z.enum([
  'indian-female',
  'indian-male',
  'foreign-female',
  'foreign-male',
]);

export const zoneKindSchema = z.enum(['tent', 'dorm']);

export const releaseReasonSchema = z.enum(['mistake', 'user-request']);

export const groupCategorySchema = z.enum([
  'Standard Group',
  'Senior Citizen',
  'Medical Priority',
  'Foreign Delegation',
]);

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid admin email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid admin email address.'),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

export const enterDeskSchema = z.object({
  deskId: deskIdSchema,
  deviceName: z.string().trim().min(1).max(80).optional(),
  confirmTakeover: z.boolean().optional().default(false),
});

export const allocateBedsSchema = z.object({
  zoneId: z.string().trim().min(1, 'Zone ID is required.'),
  slotKeys: z.array(z.string().trim().min(1)).min(1, 'Select at least one available bed.'),
  repName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : 'Walk-In Group')),
  repId: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : '—')),
  category: groupCategorySchema.optional().default('Standard Group'),
});

export const releaseBedSchema = z
  .object({
    zoneId: z.string().trim().min(1, 'Zone ID is required.'),
    slotKey: z.string().trim().min(1).optional(),
    slotKeys: z.array(z.string().trim().min(1)).min(1).max(500).optional(),
    reason: releaseReasonSchema,
  })
  .refine((d) => Boolean(d.slotKey) || Boolean(d.slotKeys && d.slotKeys.length > 0), {
    message: 'Select at least one occupied bed to release.',
    path: ['slotKeys'],
  });

export const upsertZoneSchema = z
  .object({
    name: z.string().trim().min(1, 'Zone name cannot be empty.').max(80),
    deskId: deskIdSchema,
    kind: zoneKindSchema,
    bunkCount: z.number().int().min(0).max(500).default(0),
    floorCount: z.number().int().min(0).max(2000).optional(),
    capacity: z.number().int().min(0).max(2000),
  })
  .superRefine((data, ctx) => {
    const allowsZero =
      (data.deskId === 'foreign-female' || data.deskId === 'foreign-male') &&
      data.kind === 'dorm';
    if (!allowsZero && data.capacity < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capacity'],
        message: 'Total beds must be at least 1 for tents and non-foreign sections.',
      });
    }
  });

export const updateMapPositionSchema = z.object({
  zoneId: z.string().trim().min(1),
  left: z.number().int().min(10).max(1040),
  top: z.number().int().min(10).max(700),
});

export const clearOccupancySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('zones'),
    zoneIds: z
      .array(z.string().trim().min(1))
      .min(1, 'Select at least one tent or dormitory.')
      .max(200),
  }),
  z.object({
    mode: z.literal('groups'),
    zoneId: z.string().trim().min(1, 'Zone ID is required.'),
    groupIds: z
      .array(z.string().uuid('Invalid group identifier.'))
      .min(1, 'Select at least one representative group.')
      .max(500),
  }),
  z.object({
    mode: z.literal('slots'),
    zoneId: z.string().trim().min(1, 'Zone ID is required.'),
    slotIds: z
      .array(z.string().uuid('Invalid bed slot identifier.'))
      .min(1, 'Select at least one bed.')
      .max(2000),
  }),
]);

export type ClearOccupancyInput = z.infer<typeof clearOccupancySchema>;
