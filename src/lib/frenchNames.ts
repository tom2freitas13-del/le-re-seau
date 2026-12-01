// "à" and "de" in front of the name of a commune: "au Bois-Plage-en-Ré",
// "des Portes-en-Ré", "d'Ars-en-Ré". Communes starting with H are left with
// "de": the dictionary decides ("de Honfleur", "d'Hyères"), not the spelling.

/** "à Loix", "au Bois-Plage-en-Ré", "aux Portes-en-Ré". */
export function atPlace(name: string): string {
  if (name.startsWith('Le ')) return `au ${name.slice(3)}`;
  if (name.startsWith('Les ')) return `aux ${name.slice(4)}`;
  return `à ${name}`;
}

/** "de Loix", "du Bois-Plage-en-Ré", "des Portes-en-Ré", "d'Ars-en-Ré". */
export function ofPlace(name: string): string {
  if (name.startsWith('Le ')) return `du ${name.slice(3)}`;
  if (name.startsWith('Les ')) return `des ${name.slice(4)}`;
  const initial = name.normalize('NFD').charAt(0).toUpperCase();
  return 'AEIOUŒÆ'.includes(initial) ? `d'${name}` : `de ${name}`;
}
