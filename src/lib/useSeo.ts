import { useEffect } from 'react';

const SITE_URL = 'https://re-seau.fr';

// Pas de librairie dédiée (react-helmet...) : cette appli est une SPA sans
// rendu serveur, donc de toute façon le titre/la description ne comptent
// vraiment que pour l'onglet du navigateur et les moteurs qui exécutent le
// JS (Google le fait). Une fonction custom suffit, cohérent avec le reste du
// projet qui évite les dépendances pour ce genre de besoin ponctuel.

/** Sets one attribute of a <head> element and returns how to undo it. */
function setHead(selector: string, create: () => Element, attribute: string, value: string): () => void {
  const existing = document.head.querySelector(selector);
  const el = existing ?? document.head.appendChild(create());
  const previous = existing?.getAttribute(attribute) ?? null;
  el.setAttribute(attribute, value);
  return () => {
    if (!existing) el.remove();
    else if (previous !== null) el.setAttribute(attribute, previous);
  };
}

function metaElement(attribute: 'name' | 'property', value: string) {
  return () => {
    const el = document.createElement('meta');
    el.setAttribute(attribute, value);
    return el;
  };
}

/**
 * Title and description of a page. `path` adds a canonical link: the site
 * answers on both re-seau.fr and www.re-seau.fr.
 */
export function useSeo(title: string, description: string, path?: string) {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;
    const undo = [
      setHead('meta[name="description"]', metaElement('name', 'description'), 'content', description),
      setHead('meta[property="og:title"]', metaElement('property', 'og:title'), 'content', title),
      setHead('meta[property="og:description"]', metaElement('property', 'og:description'), 'content', description),
    ];
    if (path) {
      undo.push(setHead('link[rel="canonical"]', () => {
        const el = document.createElement('link');
        el.rel = 'canonical';
        return el;
      }, 'href', SITE_URL + path));
    }

    return () => {
      document.title = prevTitle;
      undo.forEach(f => f());
    };
  }, [title, description, path]);
}
