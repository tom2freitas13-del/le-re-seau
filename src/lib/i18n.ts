import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import fr from '@/locales/fr.json';

export const LANGUAGE_STORAGE_KEY = 'app-language';

type Language = 'fr' | 'en';

const stored = typeof window !== 'undefined' ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;

i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
});

// English is only downloaded by those who read it: French visitors (nearly
// everyone) no longer load both languages at first visit.
async function load(lang: Language): Promise<void> {
  if (lang === 'fr' || i18n.hasResourceBundle(lang, 'translation')) return;
  const { default: translation } = await import('@/locales/en.json');
  i18n.addResourceBundle(lang, 'translation', translation, true, true);
}

/** Resolves once the language chosen on this device is ready (main.tsx waits for it). */
export const languageReady: Promise<void> = stored === 'en'
  ? load('en').then(() => { i18n.changeLanguage('en'); }, () => undefined)
  : Promise.resolve();

// Change la langue affichée et mémorise le choix localement. La synchro
// avec profiles.language (pour un compte connecté) se fait à l'appelant
// (Profile.tsx), pas ici, pour garder ce module indépendant de Supabase.
export async function setLanguage(lang: Language) {
  localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  await load(lang);
  await i18n.changeLanguage(lang);
}

export default i18n;
