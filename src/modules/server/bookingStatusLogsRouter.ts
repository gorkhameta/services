import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, createTRPCRouter } from '@/trpc/init';

export const bookingStatusLogsRouter = createTRPCRouter({
    list: protectedProcedure
        .input(z.object({
            booking_id: z.string().uuid().optional(),
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can view booking status logs',
                });
            }

            let query = ctx.supabase
                .from('booking_status_logs')
                .select('id, booking_id, old_status, new_status, changed_at')
                .order('changed_at', { ascending: false });

            if (input.booking_id) {
                query = query.eq('booking_id', input.booking_id);
            }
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