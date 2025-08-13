import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, publicProcedure, createTRPCRouter } from '@/trpc/init';
import { v4 as uuidv4 } from 'uuid';

const serviceSchema = z.object({
    category: z.string().min(1, 'Category is required'),
    title: z.string().min(1, 'Title is required'),
    description: z.string().min(1, 'Description is required'),
    price: z.number().min(0, 'Price must be non-negative'),
    price_unit: z.string().min(1, 'Price unit is required'),
    city: z.string().min(1, 'City is required'),
    area: z.string().optional(),
    is_premium: z.boolean().optional(),
});

const fileSchema = z.custom<File>((val) => val instanceof File, 'Must be a valid file')
    .refine((file) => ['image/jpeg', 'image/png'].includes(file.type), 'Only JPEG or PNG files are allowed')
    .refine((file) => file.size <= 5 * 1024 * 1024, 'File size must be less than 5MB');

export const servicesRouter = createTRPCRouter({
    create: protectedProcedure
        .input(serviceSchema)
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'provider') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only providers can create services',
                });
            }

            const { data, error } = await ctx.supabase
                .from('services')
                .insert({ ...input, provider_id: user.id })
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
        .input(serviceSchema.extend({ id: z.string().uuid() }))
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'provider') {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only providers can update services',
                });
            }

            const { data, error } = await ctx.supabase
                .from('services')
                .update(input)
                .eq('id', input.id)
                .eq('provider_id', user.id)
                .select()
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Service not found or you are not authorized to modify it',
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

            if (userError || !user || (user.role !== 'provider' && user.role !== 'admin')) {
                throw new TRPCError({
                    code: 'FORBIDDEN',
                    message: 'Only providers or admins can delete services',
                });
            }

            const { error } = await ctx.supabase
                .from('services')
                .delete()
                .eq('id', input.id)
                .eq('provider_id', user.id);

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Service not found or you are not authorized to delete it',
                });
            }
            return { success: true };
        }),

    list: publicProcedure
        .input(z.object({
            category: z.string().optional(),
            city: z.string().optional(),
            area: z.string().optional(),
            search: z.string().optional(),
            limit: z.number().min(1).max(100).optional(),
            offset: z.number().min(0).optional(),
        }))
        .query(async ({ ctx, input }) => {
            let query = ctx.supabase
                .from('services')
                .select('id, provider_id, category, title, description, price, price_unit, images, city, area, is_premium, created_at, updated_at, users(name), provider_ratings(average_rating, review_count)')
                .order('created_at', { ascending: false });

            if (input.category) query = query.eq('category', input.category);
            if (input.city) query = query.eq('city', input.city);
            if (input.area) query = query.eq('area', input.area);
            if (input.search) query = query.textSearch('title,description', input.search);
            if (input.limit) query = query.limit(input.limit);
            if (input.offset) query = query.range(input.offset, input.offset + (input.limit || 10) - 1);

            const { data, error } = await query;
            if (error) {
                throw new TRPCError({
                    code: 'INTERNAL_SERVER_ERROR',
                    message: error.message,
                });
            }
            return data;
        }),

    get: publicProcedure
        .input(z.object({ id: z.string().uuid() }))
        .query(async ({ ctx, input }) => {
            const { data, error } = await ctx.supabase
                .from('services')
                .select('id, provider_id, category, title, description, price, price_unit, images, city, area, is_premium, created_at, updated_at, users(name), provider_ratings(average_rating, review_count)')
                .eq('id', input.id)
                .single();

            if (error) {
                throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Service not found',
                });
            }
            return data;
        }),

    uploadServiceImage: protectedProcedure
        .input(z.object({ service_id: z.string().uuid(), file: fileSchema }))
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'provider') {
                throw new TRPCError({ code: 'FORBIDDEN', message: 'Only providers can upload service images' });
            }

            const { data: service, error: serviceError } = await ctx.supabase
                .from('services')
                .select('id, provider_id, images')
                .eq('id', input.service_id)
                .eq('provider_id', user.id)
                .single();

            if (serviceError || !service) {
                throw new TRPCError({ code: 'NOT_FOUND', message: 'Service not found or you are not authorized to modify it' });
            }

            if ((service.images || []).length >= 5) {
                throw new TRPCError({ code: 'BAD_REQUEST', message: 'Maximum 5 images allowed per service' });
            }

            const fileExt = input.file.type === 'image/png' ? '.png' : '.jpg';
            const filePath = `${user.id}/${input.service_id}/${uuidv4()}${fileExt}`;
            const { data, error } = await ctx.supabase.storage
                .from('service-images')
                .upload(filePath, input.file, { contentType: input.file.type });

            if (error) {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: error.message });
            }

            const { data: { publicUrl } } = ctx.supabase.storage
                .from('service-images')
                .getPublicUrl(data.path);

            const updatedImages = [...(service.images || []), publicUrl];
            const { data: updatedService, error: updateError } = await ctx.supabase
                .from('services')
                .update({ images: updatedImages })
                .eq('id', input.service_id)
                .select('id, provider_id, category, title, description, price, price_unit, images, city, area, is_premium, created_at, updated_at')
                .single();

            if (updateError) {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: updateError.message });
            }
            return updatedService;
        }),

    deleteServiceImage: protectedProcedure
        .input(z.object({
            service_id: z.string().uuid(),
            image_url: z.string().url()
        }))
        .mutation(async ({ ctx, input }) => {
            const { data: user, error: userError } = await ctx.supabase
                .from('users')
                .select('id, role')
                .eq('auth_uid', ctx.auth.userId)
                .single();

            if (userError || !user || user.role !== 'provider') {
                throw new TRPCError({ code: 'FORBIDDEN', message: 'Only providers can delete service images' });
            }

            const { data: service, error: serviceError } = await ctx.supabase
                .from('services')
                .select('id, provider_id, images')
                .eq('id', input.service_id)
                .eq('provider_id', user.id)
                .single();

            if (serviceError || !service) {
                throw new TRPCError({ code: 'NOT_FOUND', message: 'Service not found or you are not authorized to modify it' });
            }

            if (!service.images || !service.images.includes(input.image_url)) {
                throw new TRPCError({ code: 'BAD_REQUEST', message: 'Image URL not found in service' });
            }

            const path = input.image_url.split('/').slice(-3).join('/');
            const { error: deleteError } = await ctx.supabase.storage
                .from('service-images')
                .remove([path]);

            if (deleteError) {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: deleteError.message });
            }

            const updatedImages = (service.images || []).filter((url: string) => url !== input.image_url);
            const { data: updatedService, error: updateError } = await ctx.supabase
                .from('services')
                .update({ images: updatedImages })
                .eq('id', input.service_id)
                .select()
                .single();

            if (updateError) {
                throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: updateError.message });
            }
            return updatedService;
        }),
});