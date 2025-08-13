import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, createTRPCRouter } from '@/trpc/init';

const bookingSchema = z.object({
    service_id: z.string().uuid(),
    scheduled_date: z.string().datetime().optional(),
    payment_method: z.enum(['online', 'offline']).optional(),
    total_amount: z.number().positive(),
    notes: z.string().optional(),
});

const updateBookingStatusSchema = z.object({
    id: z.string().uuid(),
    status: z.enum(['pending', 'confirmed', 'completed', 'cancelled']),
});

const updateBookingPaymentSchema = z.object({
    id: z.string().uuid(),
    commission_amount: z.number().min(0).optional(),
    subscription_discount: z.number().min(0).optional(),
    platform_fee: z.number().min(0).optional(),
});

export const bookingsRouter = createTRPCRouter({
    
    create: protectedProcedure
        .input(bookingSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'customer') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only customers can create bookings',
                });
            }

            const { data: service, error: serviceError } = await ctx.supabase
                .from('services')
                .select('provider_id')
                .eq('id', input.service_id)
                .single();

            if (serviceError || !service) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Service not found',
                });
            }

            const { data, error } = await ctx.supabase
                .from('bookings')
                .insert({
                    customer_id: user.id,
                    provider_id: service.provider_id,
                    service_id: input.service_id,
                    scheduled_date: input.scheduled_date,
                    payment_method: input.payment_method || 'online',
                    total_amount: input.total_amount,
                    notes: input.notes,
                })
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

    updateStatus: protectedProcedure
        .input(updateBookingStatusSchema)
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

            const { data: booking, error: bookingError } = await ctx.supabase
                .from('bookings')
                .select('customer_id, provider_id')
                .eq('id', input.id)
                .single();

            if (bookingError || !booking || (user.role === 'customer' && booking.customer_id !== user.id) || (!['provider', 'admin'].includes(user.role) && booking.provider_id !== user.id)) {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Not authorized to update this booking',
                });
            }

            const { data, error } = await ctx.supabase
                .from('bookings')
                .update({ status: input.status })
                .eq('id', input.id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Booking not found',
                });
            }
            return data;
        }),

    updatePaymentDetails: protectedProcedure
        .input(updateBookingPaymentSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can update payment details',
                });
            }

            const { data: booking, error: bookingError } = await ctx.supabase
                .from('bookings')
                .select('customer_id, provider_id')
                .eq('id', input.id)
                .single();

            if (bookingError || !booking) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Booking not found',
                });
            }

            const { data, error } = await ctx.supabase
                .from('bookings')
                .update({
                    commission_amount: input.commission_amount,
                    subscription_discount: input.subscription_discount,
                    platform_fee: input.platform_fee,
                })
                .eq('id', input.id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Booking not found',
                });
            }

            await ctx.supabase
                .from('notifications')
                .insert([
                    {
                        user_id: booking.customer_id,
                        type: 'payment_details_updated',
                        message: 'Payment details for your booking have been updated.',
                        metadata: { booking_id: input.id },
                    },
                    {
                        user_id: booking.provider_id,
                        type: 'payment_details_updated',
                        message: 'Payment details for a booking have been updated.',
                        metadata: { booking_id: input.id },
                    },
                ]);

            return data;
        }),

    list: protectedProcedure
        .input(z.object({
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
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

            let query = ctx.supabase
                .from('bookings')
                .select('id, customer_id, provider_id, service_id, status, scheduled_date, payment_method, commission_amount, subscription_discount, platform_fee, total_amount, notes, created_at, updated_at, users!customer_id(name), users!provider_id(name), services(title)')
                .order('created_at', { ascending: false });

            if (user.role === 'customer') {
                query = query.eq('customer_id', user.id);
            } else if (['provider', 'admin'].includes(user.role)) {
                query = query.eq('provider_id', user.id);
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

    get: protectedProcedure
        .input(z.object({ id: z.string().uuid() }))
        .query(async ({ ctx, input }) => {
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

            const { data, error } = await ctx.supabase
                .from('bookings')
                .select('id, customer_id, provider_id, service_id, status, scheduled_date, payment_method, commission_amount, subscription_discount, platform_fee, total_amount, notes, created_at, updated_at, users!customer_id(name), users!provider_id(name), services(title)')
                .eq('id', input.id)
                .single();

            if (error || !data) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Booking not found',
                });
            }

            if (user.role === 'customer' && data.customer_id !== user.id) {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Not authorized to view this booking',
                });
            }
            if (!['provider', 'admin'].includes(user.role) && data.provider_id !== user.id) {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Not authorized to view this booking',
                });
            }

            return data;
        }),
});