// Contexte d'authentification (valeur seule) : le composant AuthProvider est
// dans ./AuthContext.tsx, le hook useAuth dans ./useAuth.ts. Séparé du
// composant pour que le rechargement à chaud de Vite fonctionne (règle
// react-refresh/only-export-components), comme preferencesContextValue.ts.
import { createContext } from 'react';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '../../shared/supabase';
import type { AuthNotice } from '../../features/auth/authRedirect';

// Type du contexte d'authentification exposé aux composants
export interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  /** true tant que la session ou le profil de l'utilisateur sont en cours de chargement */
  loading: boolean;
  /** Message d'erreur si le profil n'a pas pu être chargé (≠ « pas encore de profil ») */
  profileError: string | null;
  signUp: (email: string, password: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  /** Déconnexion de cet appareil uniquement */
  signOut: () => Promise<void>;
  /** Déconnexion de tous les appareils (révoque toutes les sessions) */
  signOutEverywhere: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** true quand l'utilisateur arrive depuis le lien « mot de passe oublié » */
  passwordRecovery: boolean;
  /** Envoie l'email de réinitialisation du mot de passe */
  requestPasswordReset: (email: string) => Promise<{ error: Error | null }>;
  /** Définit un nouveau mot de passe pour l'utilisateur connecté */
  updatePassword: (password: string) => Promise<{ error: Error | null }>;
  /** Quitte l'écran « nouveau mot de passe » sans le changer */
  dismissPasswordRecovery: () => void;
  /** Supprime définitivement le compte et toutes ses données, puis déconnecte */
  deleteAccount: () => Promise<{ error: Error | null }>;
  /** Demande le changement d'adresse email (effectif après confirmation par lien) */
  updateEmail: (email: string) => Promise<{ error: Error | null }>;
  /** Message affiché au retour d'un lien d'authentification (lien expiré…) */
  authNotice: AuthNotice | null;
  dismissAuthNotice: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
