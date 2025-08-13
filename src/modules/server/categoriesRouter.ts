import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, publicProcedure, createTRPCRouter } from '@/trpc/init';

const categorySchema = z.object({
    name: z.string().min(1, 'Category name is required'),
    icon: z.string().optional(),
});

export const categoriesRouter = createTRPCRouter({
    create: protectedProcedure
        .input(categorySchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can create categories',
                });
            }

            // Check for duplicate category name
            const { data: existingCategory, error: existingError } = await ctx.supabase
                .from('categories')
                .select('id')
                .eq('name', input.name)
                .single();

            if (existingCategory) {
                throw new TRPCError({
                    code: 'CONFLICT',
                    message: 'A category with this name already exists',
                });
            }

            if (existingError && existingError.code !== 'PGRST116') { // PGRST116: No rows found
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: existingError.message,
                });
            }

            const { data, error } = await ctx.supabase
                .from('categories')
                .insert(input)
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

    update: protectedProcedure
        .input(categorySchema.extend({ id: z.string().uuid() }))
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can update categories',
                });
            }

            // Check for duplicate category name (excluding the current category)
            const { data: existingCategory, error: existingError } = await ctx.supabase
                .from('categories')
                .select('id')
                .eq('name', input.name)
                .neq('id', input.id)
                .single();

            if (existingCategory) {
                throw new TRPCError({
                    code: 'CONFLICT',
                    message: 'A category with this name already exists',
                });
            }

            if (existingError && existingError.code !== 'PGRST116') { // PGRST116: No rows found
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: existingError.message,
                });
            }

            const { data, error } = await ctx.supabase
                .from('categories')
                .update({ name: input.name, icon: input.icon })
                .eq('id', input.id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Category not found',
                });
            }
            return data;
        }),

    delete: protectedProcedure
        .input(z.object({ id: z.string().uuid() }))
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'admin') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only admins can delete categories',
                });
            }

            // Fetch the category name to check if it's used in services
            const { data: category, error: categoryError } = await ctx.supabase
                .from('categories')
                .select('name')
                .eq('id', input.id)
                .single();

            if (categoryError || !category) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Category not found',
                });
            }

            // Check if the category is used by any services
            const { count } = await ctx.supabase
                .from('services')
                .select('id', { count: 'exact' })
                .eq('category', category.name);

            if (count && count > 0) {
                throw new TRPCError({
                    code: 'BAD_REQUEST',
                    message: 'Cannot delete category because it is in use by services',
                });
            }

            // Proceed with deletion
            const { error } = await ctx.supabase
                .from('categories')
                .delete()
                .eq('id', input.id);

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Category not found',
                });
            }
            return { success: true };
        }),

    list: publicProcedure
        .input(z.object({
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
            let query = ctx.supabase
                .from('categories')
                .select('id, name, icon, created_at, updated_at')
                .order('name', { ascending: true });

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