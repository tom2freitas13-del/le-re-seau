import { useTranslation } from 'react-i18next';

/** Source of the imported places, asked by their open licence (Etalab 2.0) wherever they are shown. */
export default function PlaceCredit() {
  const { t } = useTranslation();
  return <p className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{t('places.credit')}</p>;
}
