import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { LANGUAGE_STORAGE_KEY, setLanguage } from '@/lib/i18n';
import { isMinor as isMinorAge } from '@/lib/minors';
import { secondStepPending as needsSecondStep, type AssuranceLevel } from '@/lib/mfa';

export type Zone = Database['public']['Tables']['zones']['Row'];

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  // True until the roles below are known for the signed-in member.
  rolesLoading: boolean;
  isAdmin: boolean;
  isBanned: boolean;
  // Exploitant unique du site (profiles.is_owner). Distinct de isAdmin :
  // seul lui peut consulter toutes les conversations privées pour la modération.
  isOwner: boolean;
  // Communauté locale dont l'utilisateur voit et alimente les contenus
  // (calculée côté serveur : sa zone si elle est ouverte, sinon la zone par
  // défaut). Null tant qu'elle n'est pas chargée.
  zone: Zone | null;
  refreshZone: () => Promise<void>;
  // Signed-in member who never declared an age (see AgeGate).
  needsAge: boolean;
  // Declared age under 18 (see lib/minors).
  isMinor: boolean;
  ageSaved: (age: number) => void;
  // Zones dont l'utilisateur est modérateur (nommé par un admin, migration zone_moderators).
  moderatedZoneIds: string[];
  isModerator: boolean;
  // Peut supprimer les contenus publics / traiter les signalements de cette
  // zone : admin, ou modérateur de la zone. Simple aide d'affichage : la RLS
  // reste la vraie barrière.
  canModerate: (zoneId: string | null | undefined) => boolean;
  // An authenticator app is set up and this session has not given its code
  // (see SecondStepScreen): staff powers stay closed until it does.
  secondStepPending: boolean;
  refreshSecondStep: () => Promise<void>;
  signOut: () => Promise<void>;
}

/** What someone without an account gets (also used by the build-time rendering). */
export const VISITOR: AuthContextType = {
  user: null,
  session: null,
  loading: false,
  rolesLoading: false,
  isAdmin: false,
  isBanned: false,
  isOwner: false,
  zone: null,
  refreshZone: async () => {},
  needsAge: false,
  isMinor: false,
  ageSaved: () => {},
  moderatedZoneIds: [],
  isModerator: false,
  canModerate: () => false,
  secondStepPending: false,
  refreshSecondStep: async () => {},
  signOut: async () => {},
};

export const AuthContext = createContext<AuthContextType>({ ...VISITOR, loading: true, rolesLoading: true });

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isBanned, setIsBanned] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  // undefined: not known yet (or the profile could not be read).
  const [age, setAge] = useState<number | null | undefined>(undefined);
  const [rolesKnownFor, setRolesKnownFor] = useState<string | null>(null);
  const [zone, setZone] = useState<Zone | null>(null);
  const [moderatedZoneIds, setModeratedZoneIds] = useState<string[]>([]);
  const [assurance, setAssurance] = useState<AssuranceLevel | null>(null);

  // Read from the session itself: no request in most cases.
  const refreshSecondStep = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setAssurance(data ?? null);
  }, []);

  useEffect(() => {
    if (!session) { setAssurance(null); return; }
    refreshSecondStep();
  }, [session, refreshSecondStep]);

  const refreshZone = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_zone');
    if (error) { console.warn('my_zone', error.message); return; }
    const next = data?.[0] ?? null;
    // Évite de re-rendre toute l'appli (et de relancer les requêtes filtrées
    // par zone) quand la zone n'a pas changé.
    setZone(prev => (prev?.id === next?.id && prev?.salons?.join() === next?.salons?.join() ? prev : next));
  }, []);

  // Rechargée à chaque connexion / déconnexion (un visiteur a la zone par défaut).
  useEffect(() => {
    if (loading) return;
    refreshZone();
  }, [user?.id, loading, refreshZone]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Vérifie le statut admin/banni/propriétaire dès qu'un utilisateur est
  // connecté, PUIS le re-vérifie quand l'onglet reprend le focus : sans ça,
  // un bannissement (ou une promotion admin) prononcé en cours de session ne
  // prenait effet qu'au rechargement complet de la page — l'écran de blocage
  // ne s'affichait pas tant que la personne gardait l'appli ouverte.
  useEffect(() => {
    if (!user) { setIsAdmin(false); setIsBanned(false); setIsOwner(false); setAge(undefined); setModeratedZoneIds([]); return; }

    let cancelled = false;

    const refreshModeration = async () => {
      const { data } = await supabase.from('zone_moderators').select('zone_id').eq('user_id', user.id);
      if (cancelled) return;
      const ids = (data ?? []).map(r => r.zone_id).sort();
      setModeratedZoneIds(prev => (prev.join() === ids.join() ? prev : ids));
    };

    const refreshFlags = async () => {
      const { data } = await supabase.from('profiles').select('is_admin, is_banned, is_owner, age').eq('user_id', user.id).single();
      if (cancelled) return;
      setIsAdmin(!!data?.is_admin);
      setIsBanned(!!data?.is_banned);
      setIsOwner(!!data?.is_owner);
      setAge(data?.age);
      refreshModeration();
    };

    // Premier chargement : les drapeaux + la langue du compte.
    const firstFlags = supabase.from('profiles').select('is_admin, is_banned, is_owner, age, language').eq('user_id', user.id).single().then(({ data }) => {
      if (cancelled) return;
      setIsAdmin(!!data?.is_admin);
      setIsBanned(!!data?.is_banned);
      setIsOwner(!!data?.is_owner);
      setAge(data?.age);
      if (data?.language) {
        const localChoice = localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (!localChoice) {
          // Pas de préférence locale explicite sur cet appareil : on applique celle du compte.
          setLanguage(data.language as 'fr' | 'en');
        } else if (localChoice !== data.language) {
          // Un choix explicite existe déjà sur cet appareil (ex: visiteur qui a
          // changé la langue avant de se connecter) : il gagne, on le remonte sur le compte.
          supabase.from('profiles').update({ language: localChoice as 'fr' | 'en' }).eq('user_id', user.id).then();
        }
      }
    });

    Promise.allSettled([refreshModeration(), firstFlags]).then(() => { if (!cancelled) setRolesKnownFor(user.id); });

    const onVisible = () => { if (document.visibilityState === 'visible') refreshFlags(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refreshFlags);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refreshFlags);
    };
  }, [user]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const rolesLoading = loading || (!!user && rolesKnownFor !== user.id);

  // Un membre banni perd ses droits de modération (même règle qu'en base).
  const isModerator = !isBanned && moderatedZoneIds.length > 0;
  const canModerate = useCallback(
    (zoneId: string | null | undefined) => isAdmin || (!isBanned && !!zoneId && moderatedZoneIds.includes(zoneId)),
    [isAdmin, isBanned, moderatedZoneIds],
  );

  return (
    <AuthContext.Provider value={{ user, session, loading, rolesLoading, isAdmin, isBanned, isOwner, zone, refreshZone, needsAge: !!user && age === null, isMinor: !!user && isMinorAge(age), ageSaved: setAge, moderatedZoneIds, isModerator, canModerate, secondStepPending: !!user && needsSecondStep(assurance), refreshSecondStep, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
