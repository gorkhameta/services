export const analyticsRouter = createTRPCRouter({
  getBookingStats: protectedProcedure.query(async ({ ctx }) => {
    const { data: user, error: userError } = await ctx.supabase
      .from('users')
      .select('id, role')
      .eq('auth_uid', ctx.auth.userId)
      .single();

    if (userError || !user || user.role !== 'admin') {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Only admins can view analytics' });
    }

    const { count: totalBookings } = await ctx.supabase.from('bookings').select('id', { count: 'exact' });
    const { data: revenue } = await ctx.supabase.from('payments').select('amount').eq('status', 'completed');
    const totalRevenue = revenue?.reduce((sum, p) => sum + p.amount, 0) || 0;

    return { totalBookings, totalRevenue };
  });
});