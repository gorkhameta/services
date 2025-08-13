import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, publicProcedure, createTRPCRouter } from '@/trpc/init';

const reviewSchema = z.object({
  booking_id: z.string().uuid(),
  rating: z.number().min(1).max(5),
  comment: z.string().optional(),
});

export const reviewsRouter = createTRPCRouter({
  create: protectedProcedure
    .input(reviewSchema)
    .mutation(async ({ ctx, input }) => {
      const { data: user, error: userError } = await ctx.supabase
        .from('users')
        .select('id, role')
        .eq('auth_uid', ctx.auth.userId)
        .single();

      if (userError || !user || user.role !== 'customer') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Only customers can create reviews',
        });
      }

      const { data: booking, error: bookingError } = await ctx.supabase
        .from('bookings')
        .select('customer_id, provider_id, status')
        .eq('id', input.booking_id)
        .single();

      if (bookingError || !booking || booking.customer_id !== user.id || booking.status !== 'completed') {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Booking not found, not completed, or unauthorized',
        });
      }

      const { data: existingReview } = await ctx.supabase
        .from('reviews')
        .select('id')
        .eq('booking_id', input.booking_id)
        .single();

      if (existingReview) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'Review already exists for this booking',
        });
      }

      const { data, error } = await ctx.supabase
        .from('reviews')
        .insert({
          booking_id: input.booking_id,
          provider_id: booking.provider_id,
          customer_id: user.id,
          rating: input.rating,
          comment: input.comment,
        })
        .select()
        .single();

      if (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error.message,
        });
      }

      // Update provider rating and review count
      await ctx.supabase.rpc('refresh_provider_ratings');
      return data;
    }),

  list: publicProcedure
    .input(z.object({
      provider_id: z.string().uuid().optional(),
      limit: z.number().min(1).max(100).optional(),
      offset: z.number().min(0).optional(),
    }))
    .query(async ({ ctx, input }) => {
      let query = ctx.supabase
        .from('reviews')
        .select('id, booking_id, provider_id, customer_id, rating, comment, created_at, updated_at, users!customer_id(name)')
        .order('created_at', { ascending: false });

      if (input.provider_id) {
        query = query.eq('provider_id', input.provider_id);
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