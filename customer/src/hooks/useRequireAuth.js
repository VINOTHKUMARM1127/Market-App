import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { showLoginPrompt } from '../store/slices/authSlice';

export function useRequireAuth() {
  const dispatch = useDispatch();
  const userId = useSelector((s) => s.auth.user?.id);
  return useCallback((message, pending, action) => {
    if (userId) return action();
    dispatch(showLoginPrompt({ message, pending }));
  }, [userId, dispatch]);
}

export default useRequireAuth;
