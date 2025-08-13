import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, createTRPCRouter } from '@/trpc/init';

const userSchema = z.object({
    name: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    city: z.string().optional(),
    area: z.string().optional(),
    profile_picture: z.string().url().optional(),
});

const roleRequestSchema = z.object({
    requested_role: z.literal('provider'),
});

const roleRequestUpdateSchema = z.object({
    request_id: z.string().uuid(),
    status: z.enum(['approved', 'rejected']),
    notes: z.string().optional(),
});

const updateUserRoleSchema = z.object({
    user_id: z.string().uuid(),
    role: z.enum(['customer', 'provider', 'admin']),
});

const updateSubscriptionSchema = z.object({
    user_id: z.string().uuid(),
    is_subscribed: z.boolean(),
    subscription_plan: z.string().optional(),
    subscription_expires_at: z.string().datetime().optional(),
});

export const usersRouter = createTRPCRouter({
    getProfile: protectedProcedure.query(async ({ ctx }) => {
        const { data, error } = await ctx.supabase
            .from('users')
            .select('id, name, email, phone, city, area, profile_picture, role, rating, review_count, is_subscribed, subscription_plan, subscription_expires_at, created_at, updated_at')
            .eq('auth_uid', ctx.auth.userId)
            .single();

        if (error) {
            throw new TRPCError({
                code: 'NOT_FOUND',
                message: 'User not found',
            });
        }
        return data;
    }),

    updateProfile: protectedProcedure
        .input(userSchema)
        .mutation(async ({ ctx, input }) => {
            const { data, error } = await ctx.supabase
                .from('users')
                .update(input)
                .eq('auth_uid', ctx.auth.userId)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }),

    requestProviderRole: protectedProcedure
        .input(roleRequestSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'User not found',
                });
            }

            if (user.role !== 'customer') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only customers can request to become providers',
                });
            }

            const { data: existingRequest } = await ctx.supabase
                .from('role_requests')
                .select('id')
                .eq('user_id', user.id)
                .eq('status', 'pending')
                .single();

            if (existingRequest) {
                throw new TRPCError({
                    code: 'CONFLICT',
                    message: 'You already have a pending provider role request',
                });
            }

            const { data, error } = await ctx.supabase
                .from('role_requests')
                .insert({ user_id: user.id, requested_role: input.requested_role })
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }),

    getRoleRequests: protectedProcedure.query(async ({ ctx }) => {
        const { data: user, error: userError } = await ctx.supabase
            .from('users')
            .select('id, role')
            .eq('auth_uid', ctx.auth.userId)
            .single();

        if (userError || !user) {
            throw new TRPCError({
                code: 'NOT_FOUND',
                message: 'User not found',
            });
        }

        if (user.role === 'admin') {
            const { data, error } = await ctx.supabase
                .from('role_requests')
                .select('id, user_id, requested_role, status, requested_at, reviewed_at, reviewed_by, notes, created_at, updated_at, users(name, email)')
                .in('status', ['pending', 'approved', 'rejected']);

            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        } else {
            const { data, error } = await ctx.supabase
                .from('role_requests')
                .select('id, user_id, requested_role, status, requested_at, reviewed_at, reviewed_by, notes, created_at, updated_at')
                .eq('user_id', user.id);

            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }
    }),

    updateRoleRequest: protectedProcedure
        .input(roleRequestUpdateSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: admin, error: adminError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (adminError || !admin || admin.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can update role requests',
                });
            }

            if (input.status === 'approved') {
                const { error } = await ctx.supabase.rpc('approve_provider_request', {
                    req_id: input.request_id,
                    admin_uid: ctx.auth.userId,
                });

                if (error) {
                    throw new TRPCError({
                        code: 'INTERNAL_SERVER_ERROR',
                        message: error.message,
                    });
                }
            } else {
                const { error } = await ctx.supabase.rpc('reject_provider_request', {
                    req_id: input.request_id,
                    admin_uid: ctx.auth.userId,
                    reason: input.notes || 'No reason provided',
                });

                if (error) {
                    throw new TRPCError({
                        code: 'INTERNAL_SERVER_ERROR',
                        message: error.message,
                    });
                }
            }

            const { data, error } = await ctx.supabase
                .from('role_requests')
                .select('id, user_id, requested_role, status, requested_at, reviewed_at, reviewed_by, notes, created_at, updated_at, users(name, email)')
                .eq('id', input.request_id)
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Role request not found',
                });
            }
            return data;
        }),

    listUsers: protectedProcedure.query(async ({ ctx }) => {
        const { data: user, error: userError } = await ctx.supabase
            .from('users')
            .select('id, role')
            .eq('auth_uid', ctx.auth.userId)
            .single();

        if (userError || !user || user.role !== 'admin') {
            throw new TRPCError({
                code: 'FORBIDDEN',
                message: 'Only admins can list users',
            });
        }

        const { data, error } = await ctx.supabase
            .from('users')
            .select('id, name, email, role, city, area, phone, profile_picture, rating, review_count, is_subscribed, subscription_plan, subscription_expires_at, created_at, updated_at');

        if (error) {
            throw new TRPCError({
                code: 'INTERNAL_SERVER_ERROR',
                message: error.message,
            });
        }
        return data;
    }),

    updateUserRole: protectedProcedure
        .input(updateUserRoleSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: admin, error: adminError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (adminError || !admin || admin.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can update user roles',
                });
            }

            const { data, error } = await ctx.supabase
                .from('users')
                .update({ role: input.role })
                .eq('id', input.user_id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'User not found',
                });
            }
            return data;
        }),

    updateSubscription: protectedProcedure
        .input(updateSubscriptionSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: admin, error: adminError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (adminError || !admin || admin.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can update subscriptions',
                });
            }

            const { data, error } = await ctx.supabase
                .from('users')
                .update({
                    is_subscribed: input.is_subscribed,
                    subscription_plan: input.subscription_plan,
                    subscription_expires_at: input.subscription_expires_at,
                })
                .eq('id', input.user_id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'User not found',
                });
            }
            return data;
        }),

    listActiveSubscriptions: protectedProcedure.query(async ({ ctx }) => {
        const { data: user, error: userError } = await ctx.supabase
            .from('users')
            .select('id, role')
            .eq('auth_uid', ctx.auth.userId)
            .single();

        if (userError || !user || user.role !== 'admin') {
            throw new TRPCError({ code: 'FORBIDDEN', message: 'Only admins can list subscriptions' });
        }

        const { data, error } = await ctx.supabase
            .from('users')
            .select('id, name, email, subscription_plan, subscription_expires_at')
            .eq('is_subscribed', true)
            .gt('subscription_expires_at', new Date().toISOString());

        if (error) {
            throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: error.message });
        }
        return data;
    }),
});