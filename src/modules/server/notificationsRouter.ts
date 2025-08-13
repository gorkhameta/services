import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, createTRPCRouter } from '@/trpc/init';

const markReadSchema = z.object({
    notification_ids: z.array(z.string().uuid()),
});

export const notificationsRouter = createTRPCRouter({
    list: protectedProcedure
        .input(z.object({
            is_read: z.boolean().optional(),
            type: z.string().optional(),
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'User not found',
                });
            }

            let query = ctx.supabase
                .from('notifications')
                .select('id, type, message, is_read, read_at, metadata, created_at')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (input.is_read !== undefined) {
                query = query.eq('is_read', input.is_read);
            }
            if (input.type) {
                query = query.eq('type', input.type);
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

    markAsRead: protectedProcedure
        .input(markReadSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'User not found',
                });
            }

            const { data, error } = await ctx.supabase
                .from('notifications')
                .update({ is_read: true, read_at: new Date().toISOString() })
                .in('id', input.notification_ids)
                .eq('user_id', user.id)
                .select();

            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }),

    markAllAsRead: protectedProcedure.mutation(async ({ ctx }) => {
        const { data: user, error: userError } = await ctx.supabase
            .from('users')
            .select('id')
            .eq('auth_uid', ctx.auth.userId)
            .single();

        if (userError || !user) {
            throw new TRPCError({
                code: 'NOT_FOUND',
                message: 'User not found',
            });
        }

        const { data, error } = await ctx.supabase
            .from('notifications')
            .update({ is_read: true, read_at: new Date().toISOString() })
            .eq('user_id', user.id)
            .eq('is_read', false)
            .select();

        if (error) {
            throw new TRPCError({
                code: 'INTERNAL_SERVER_ERROR',
                message: error.message,
            });
        }
        return data;
    }),
});