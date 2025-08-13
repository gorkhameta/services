// import { z } from 'zod';
// import { TRPCError } from '@trpc/server';
// import { protectedProcedure, createTRPCRouter } from '@/trpc/init';
// import Stripe from 'stripe';

// const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2024-04-10' });

// const paymentSchema = z.object({
//     booking_id: z.string().uuid(),
//     amount: z.number().positive(),
//     method: z.enum(['online', 'offline']),
// });

// const confirmPaymentSchema = z.object({
//     payment_id: z.string().uuid(),
//     transaction_ref: z.string().optional(),
// });

// export const paymentsRouter = createTRPCRouter({
//     createPayment: protectedProcedure
//         .input(paymentSchema)
//         .mutation(async ({ ctx, input }) => {
//             const { data: user, error: userError } = await ctx.supabase
//                 .from('users')
//                 .select('id, role')
//                 .eq('auth_uid', ctx.auth.userId)
//                 .single();

//             if (userError || !user || user.role !== 'customer') {
//                 throw new TRPCError({
//                     code: 'FORBIDDEN',
//                     message: 'Only customers can create payments',
//                 });
//             }

//             const { data: booking, error: bookingError } = await ctx.supabase
//                 .from('bookings')
//                 .select('customer_id, provider_id, total_amount')
//                 .eq('id', input.booking_id)
//                 .single();

//             if (bookingError || !booking || booking.customer_id !== user.id) {
//                 throw new TRPCError({
//                     code: 'NOT_FOUND',
//                     message: 'Booking not found or unauthorized',
//                 });
//             }

//             let transaction_ref = null;
//             if (input.method === 'online') {
//                 const paymentIntent = await stripe.paymentIntents.create({
//                     amount: input.amount * 100, // in cents
//                     currency: 'usd',
//                     metadata: { booking_id: input.booking_id },
//                 });
//                 transaction_ref = paymentIntent.id;
//             }

//             const { data, error } = await ctx.supabase
//                 .from('payments')
//                 .insert({
//                     booking_id: input.booking_id,
//                     provider_id: booking.provider_id,
//                     customer_id: user.id,
//                     amount: input.amount,
//                     method: input.method,
//                     transaction_ref,
//                 })
//                 .select()
//                 .single();

//             if (error) {
//                 throw new TRPCError({
//                     code: 'INTERNAL_SERVER_ERROR',
//                     message: error.message,
//                 });
//             }

//             // Calculate fees based on provider subscription
//             const { data: provider } = await ctx.supabase
//                 .from('users')
//                 .select('is_subscribed')
//                 .eq('id', booking.provider_id)
//                 .single();

//             const commission_amount = input.method === 'online' ? booking.total_amount * 0.1 : 0; // 10% commission for online
//             const subscription_discount = provider?.is_subscribed ? booking.total_amount * 0.05 : 0; // 5% discount for subscribed
//             const platform_fee = input.method === 'offline' && !provider?.is_subscribed ? 10 : 0; // $10 fee for offline, non-subscribed

//             await ctx.supabase
//                 .from('bookings')
//                 .update({
//                     payment_method: input.method,
//                     commission_amount,
//                     subscription_discount,
//                     platform_fee,
//                 })
//                 .eq('id', input.booking_id);

//             return {
//                 ...data,
//                 client_secret: input.method === 'online' ? (await stripe.paymentIntents.retrieve(transaction_ref!)).client_secret : null,
//             };
//         }),

//     confirmPayment: protectedProcedure
//         .input(confirmPaymentSchema)
//         .mutation(async ({ ctx, input }) => {
//             const { data: user, error: userError } = await ctx.supabase
//                 .from('users')
//                 .select('id, role')
//                 .eq('auth_uid', ctx.auth.userId)
//                 .single();

//             if (userError || !user || user.role !== 'admin') {
//                 throw new TRPCError({
//                     code: 'FORBIDDEN',
//                     message: 'Only admins can confirm payments',
//                 });
//             }

//             const { data: payment, error: paymentError } = await ctx.supabase
//                 .from('payments')
//                 .select('method, transaction_ref')
//                 .eq('id', input.payment_id)
//                 .single();

//             if (paymentError || !payment) {
//                 throw new TRPCError({
//                     code: 'NOT_FOUND',
//                     message: 'Payment not found',
//                 });
//             }

//             let status = 'completed';
//             if (payment.method === 'online' && input.transaction_ref) {
//                 const paymentIntent = await stripe.paymentIntents.retrieve(input.transaction_ref);
//                 if (paymentIntent.status !== 'succeeded') {
//                     status = 'failed';
//                 }
//             }

//             const { data, error } = await ctx.supabase
//                 .from('payments')
//                 .update({ status })
//                 .eq('id', input.payment_id)
//                 .select()
//                 .single();

//             if (error) {
//                 throw new TRPCError({
//                     code: 'INTERNAL_SERVER_ERROR',
//                     message: error.message,
//                 });
//             }
//             return data;
//         }),

//     list: protectedProcedure
//         .input(z.object({
//             limit: z.number().min(1).max(100).optional(),
//             offset: z.number().min(0).optional(),
//         }))
//         .query(async ({ ctx, input }) => {
//             const { data: user, error: userError } = await ctx.supabase
//                 .from('users')
//                 .select('id, role')
//                 .eq('auth_uid', ctx.auth.userId)
//                 .single();

//             if (userError || !user) {
//                 throw new TRPCError({
//                     code: 'NOT_FOUND',
//                     message: 'User not found',
//                 });
//             }

//             let query = ctx.supabase
//                 .from('payments')
//                 .select('id, booking_id, provider_id, customer_id, amount, method, status, transaction_ref, created_at')
//                 .order('created_at', { ascending: false });

//             if (user.role === 'customer') {
//                 query = query.eq('customer_id', user.id);
//             } else if (['provider', 'admin'].includes(user.role)) {
//                 query = query.eq('provider_id', user.id);
//             }

//             if (input.limit) {
//                 query = query.limit(input.limit);
//             }
//             if (input.offset) {
//                 query = query.range(input.offset, input.offset + (input.limit || 10) - 1);
//             }

//             const { data, error } = await query;
//             if (error) {
//                 throw new TRPCError({
//                     code: 'INTERNAL_SERVER_ERROR',
//                     message: error.message,
//                 });
//             }
//             return data;
//         }),
// });