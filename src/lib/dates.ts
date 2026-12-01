// Date du jour au format AAAA-MM-JJ en heure LOCALE, pour comparer avec les
// colonnes `date` (ex: activities.activity_date). `toISOString().slice(0, 10)`
// donne la date UTC : en France, entre minuit et 1-2h du matin, c'est encore
// "hier", et les activités du jour disparaissaient ou s'affichaient à tort.
export function localDateKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
