import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import supabase from '../../lib/supabase';
import { PageLoading } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';

export default function AdminStoreRedirect() {
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    async function fetchAdminStore() {
      try {
        const { data, error } = await supabase
          .from('stores')
          .select('id')
          .eq('is_admin_store', true)
          .single();

        if (error) throw error;
        
        if (data?.id) {
          navigate(`/stores/${data.id}`, { replace: true });
        } else {
          throw new Error('Admin store not found');
        }
      } catch (err) {
        console.error('Failed to find admin store:', err);
        if (toast.error) {
          toast.error('Could not locate the Admin Store');
        } else if (toast.addToast) {
          toast.addToast('error', 'Could not locate the Admin Store');
        }
        navigate('/settings', { replace: true });
      }
    }

    fetchAdminStore();
  }, [navigate, toast]);

  return <PageLoading />;
}
