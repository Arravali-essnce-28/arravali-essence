import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as authService from '../../services/auth.service';

const GoogleCallback: React.FC = () => {
  const navigate = useNavigate();
  // Google auth codes are single-use; React StrictMode runs effects twice in dev.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const handleCallback = async () => {
      const params = new URLSearchParams(window.location.search);
      const googleError = params.get('error');
      if (googleError || !params.get('code')) {
        navigate('/login', {
          replace: true,
          state: { error: 'Google sign in was cancelled or failed. Please try again.' },
        });
        return;
      }

      try {
        const data = await authService.handleGoogleCallback(window.location.search);
        const u = data.user;
        const isStaff = Boolean(
          u?.is_admin || u?.role === 'admin' || u?.role === 'employee' ||
          (Array.isArray(u?.permissions) && u.permissions.length > 0)
        );
        // Full reload so AuthContext picks up the freshly stored user.
        window.location.replace(isStaff ? '/admin/dashboard' : '/');
      } catch (error: any) {
        console.error('Google callback error:', error);
        navigate('/login', {
          replace: true,
          state: { error: error.message || 'Google login failed. Please try again.' },
        });
      }
    };

    handleCallback();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-600 mx-auto"></div>
        <p className="mt-4 text-gray-600">Completing Google sign in...</p>
      </div>
    </div>
  );
};

export default GoogleCallback;
