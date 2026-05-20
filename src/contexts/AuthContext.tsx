// ============================================
// MediStock - Contexto de Autenticação
// Autenticação real
// TODOS os IDs são UUID strings
// ============================================
//
// ==================== SECURITY MODEL ====================
// IMPORTANT: This file provides CLIENT-SIDE role checks (hasRole, canAccessDepartment)
// These checks are for UX/UI purposes ONLY - they control what users see, not what they can do.
//
// ACTUAL SECURITY is enforced by:
// 1. Row Level Security (RLS) policies in Supabase database
// 2. Server-side has_role() function (SECURITY DEFINER) that RLS policies use
// 3. All database operations are validated server-side via RLS
//
// Client-side role checks CAN be bypassed via browser DevTools, but this only
// affects the UI - actual data access is still protected by RLS policies.
//
// Never trust client-side role information for security decisions.
// All sensitive operations must be validated server-side via RLS.
// ==========================================================

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { User as SupabaseUser, Session } from '@supabase/supabase-js';
import type { QueryData } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type AppRole = Database['public']['Enums']['app_role'] | 'director';

// Roles suportados pelo sistema
export type UserRole = 'super_admin' | 'director' | 'admin' | 'manager' | 'pharmacy_manager' | 'pharmacy_technician' | 'department_technician';

// Mapeamento de roles do banco para roles do sistema
const roleMapping: Record<AppRole, UserRole> = {
  'super_admin': 'super_admin',
  'director': 'director',
  'admin': 'admin',
  'manager': 'manager',
  'pharmacy_manager': 'pharmacy_manager',
  'pharmacy_technician': 'pharmacy_technician',
  'department_technician': 'department_technician',
  'user': 'department_technician',
};

// Interface do utilizador - TODOS os IDs são UUID string
export interface UserProfile {
  id: string; // UUID do auth.users
  username: string;
  name: string;
  full_name: string | null;
  avatar_url: string | null;
  email: string;
  role: UserRole;
  department_ids: string[]; // UUIDs dos departamentos associados
  primary_department_id: string | null; // UUID do departamento primário
  primary_department_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface AuthContextType {
  user: UserProfile | null;
  session: Session | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (email: string, password: string, fullName: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
  hasRole: (roles: UserRole | UserRole[]) => boolean;
  canAccessDepartment: (departmentId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const userDepartmentsQuery = supabase
  .from('user_departments')
  .select(`
    department_id,
    is_primary,
    departments:department_id (
      id,
      name
    )
  `);
type UserDepartmentRow = QueryData<typeof userDepartmentsQuery>[number];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch user profile, role and department associations from database
  const fetchUserProfile = async (supabaseUser: SupabaseUser): Promise<UserProfile | null> => {
    try {
      // Fetch profile
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', supabaseUser.id)
        .single();

      if (profileError) {
        console.error('Error fetching profile:', profileError);
        return null;
      }

      // Fetch role
      const { data: roleData, error: roleError } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', supabaseUser.id)
        .single();

      if (roleError) {
        console.error('Error fetching role:', roleError);
      }

      // Fetch department associations
      const { data: userDepartments, error: deptError } = await supabase
        .from('user_departments')
        .select(`
          department_id,
          is_primary,
          departments:department_id (
            id,
            name
          )
        `)
        .eq('user_id', supabaseUser.id);

      if (deptError) {
        console.error('Error fetching user departments:', deptError);
      }

      const dbRole = roleData?.role || 'user';
      const mappedRole = roleMapping[dbRole];
      const displayName = profile.full_name || supabaseUser.email?.split('@')[0] || 'Utilizador';
      const username = supabaseUser.email?.split('@')[0] || 'user';

      // Process department associations
      const departmentIds: string[] = [];
      let primaryDepartmentId: string | null = null;
      let primaryDepartmentName: string | null = null;

      const departmentRows: UserDepartmentRow[] = userDepartments ?? [];
      if (departmentRows.length > 0) {
        for (const ud of departmentRows) {
          departmentIds.push(ud.department_id);
          if (ud.is_primary) {
            primaryDepartmentId = ud.department_id;
            primaryDepartmentName = ud.departments?.name || null;
          }
        }
      }

      return {
        id: supabaseUser.id, // UUID nativo
        username: username,
        name: displayName,
        full_name: profile.full_name,
        avatar_url: profile.avatar_url,
        email: supabaseUser.email || '',
        role: mappedRole,
        department_ids: departmentIds,
        primary_department_id: primaryDepartmentId,
        primary_department_name: primaryDepartmentName,
        is_active: true,
        created_at: profile.created_at,
        updated_at: profile.updated_at,
      };
    } catch (err) {
      console.error('Error in fetchUserProfile:', err);
      return null;
    }
  };

  // Set up auth state listener BEFORE checking session
  useEffect(() => {
    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        setSession(currentSession);
        
        if (currentSession?.user) {
          // Defer profile fetch to avoid blocking
          setTimeout(async () => {
            const profile = await fetchUserProfile(currentSession.user);
            setUser(profile);
            setIsLoading(false);
          }, 0);
        } else {
          setUser(null);
          setIsLoading(false);
        }
      }
    );

    // Check for existing session
    supabase.auth.getSession().then(async ({ data: { session: existingSession } }) => {
      setSession(existingSession);
      
      if (existingSession?.user) {
        const profile = await fetchUserProfile(existingSession.user);
        setUser(profile);
      }
      setIsLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        if (signInError.message.includes('Invalid login credentials')) {
          setError('Email ou senha incorretos');
        } else {
          setError(signInError.message);
        }
        return false;
      }

      if (data.user) {
        const profile = await fetchUserProfile(data.user);
        setUser(profile);
        return true;
      }

      return false;
    } catch (err) {
      console.error('Login error:', err);
      setError('Erro ao efectuar login');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signup = useCallback(async (email: string, password: string, fullName: string): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: fullName,
          },
        },
      });

      if (signUpError) {
        if (signUpError.message.includes('User already registered')) {
          setError('Este email já está registado');
        } else {
          setError(signUpError.message);
        }
        return false;
      }

      if (data.user) {
        // Profile is created by trigger, just fetch it
        const profile = await fetchUserProfile(data.user);
        setUser(profile);
        return true;
      }

      return false;
    } catch (err) {
      console.error('Signup error:', err);
      setError('Erro ao criar conta');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const hasRole = useCallback((roles: UserRole | UserRole[]): boolean => {
    if (!user) return false;
    const roleArray = Array.isArray(roles) ? roles : [roles];
    // Admin tem acesso a tudo que super_admin tem neste sistema
    if (user.role === 'admin' && roleArray.includes('super_admin')) {
      return true;
    }
    return roleArray.includes(user.role);
  }, [user]);

  const canAccessDepartment = useCallback((departmentId: string): boolean => {
    if (!user) return false;
    
    // Admin e super_admin têm acesso global
    if (['admin', 'super_admin'].includes(user.role)) {
      return true;
    }
    
    // Outros roles só podem aceder aos seus departamentos associados
    return user.department_ids.includes(departmentId);
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isAuthenticated: !!user && !!session,
        error,
        login,
        signup,
        logout,
        clearError,
        hasRole,
        canAccessDepartment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Role-based route protection
export function useRequireAuth(requiredRoles?: UserRole | UserRole[]) {
  const { user, isAuthenticated, isLoading, hasRole } = useAuth();

  const isAuthorized = !requiredRoles || (isAuthenticated && hasRole(requiredRoles));

  return {
    user,
    isLoading,
    isAuthenticated,
    isAuthorized,
  };
}
