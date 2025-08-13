import { useTRPC } from '@/trpc/client';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react'; // Or your auth provider

export function useAuthRole() {
  const { data: session } = useSession();

  const trpc = useTRPC();

  const { data, isLoading, error } = useQuery(
    trpc.user.updateUserRole.useQuery({ auth_uid: session?.user?.id })
  );

  return {
    role: data?.role, // 'customer', 'provider', or 'admin'
    isAdmin: data?.role === 'admin',
    isProvider: data?.role === 'provider',
    isLoading,
    error,
  };
}