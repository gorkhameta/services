import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { publicProcedure, createTRPCRouter } from '@/trpc/init';

export const providerRatingsRouter = createTRPCRouter({
    get: publicProcedure
        .input(z.object({ provider_id: z.string().uuid() }))
        .query(async ({ ctx, input }) => {
            const { data, error } = await ctx.supabase
                .from('provider_ratings')
                .select('provider_id, average_rating, review_count')
                .eq('provider_id', input.provider_id)
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Provider rating not found',
                });
            }
            return data;
        }),

    list: publicProcedure
        .input(z.object({
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
            let query = ctx.supabase
                .from('provider_ratings')
                .select('provider_id, average_rating, review_count, users(name)')
                .order('average_rating', { ascending: false });

            if (input.limit) {
                query = query.limit(input.limit);
            }
            if (input.offset) {
                query = query.range(input.offset, input.offset + (input.limit || 10) - 1);
            }

            const { data, error } = await query;
            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }),
});