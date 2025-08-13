
import { usersRouter } from '@/modules/server/userRouter';
import { createTRPCRouter } from '../init';
import { servicesRouter } from '@/modules/server/servicesRouter';
import { bookingStatusLogsRouter } from '@/modules/server/bookingStatusLogsRouter';
import { reviewsRouter } from '@/modules/server/reviewsRouter';
import { categoriesRouter } from '@/modules/server/categoriesRouter';
import { providerRatingsRouter } from '@/modules/server/providerRatingsRouter';


export const appRouter = createTRPCRouter({

  user: usersRouter,
  service: servicesRouter,
  booking: bookingStatusLogsRouter,
  review: reviewsRouter,
  category: categoriesRouter,
  providerRating: providerRatingsRouter,
  bookingStatusLog: bookingStatusLogsRouter,

});
// export type definition of API
export type AppRouter = typeof appRouter;
