import { useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { reverseGeocode } from '@/lib/geocoding';
import ErrorBoundary from '@/components/ErrorBoundary';
import { useAuth } from '@/lib/auth-context';

// Centre de la France métropolitaine, si la zone n'est pas encore chargée.
const FRANCE_CENTER: [number, number] = [46.6, 2.4];

const pinIcon = L.divIcon({
  className: 'custom-map-marker',
  html: `<div style="background:#2b8fb3;width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);border:2px solid white;"><span style="transform:rotate(45deg);font-size:16px;">📍</span></div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 36],
});

interface MapLocationPickerProps {
  initialPosition?: { lat: number; lng: number } | null;
  onConfirm: (label: string, lat: number, lng: number) => void;
  onClose: () => void;
}

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) { onPick(e.latlng.lat, e.latlng.lng); },
  });
  return null;
}

/**
 * Modale plein écran : l'utilisateur touche/clique un point sur la carte
 * pour placer un marqueur exactement à cet endroit, sans passer par la
 * recherche d'adresse. On tente un géocodage inverse pour proposer un nom
 * de lieu lisible, avec repli sur les coordonnées brutes si ça échoue.
 */
export default function MapLocationPicker({ initialPosition, onConfirm, onClose }: MapLocationPickerProps) {
  const { t } = useTranslation();
  const { zone } = useAuth();
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(initialPosition || null);
  const [label, setLabel] = useState('');
  const [resolving, setResolving] = useState(false);
  const mapKey = useRef(`picker-map-${Date.now()}`).current;

  const selectedPointLabel = (lat: number, lng: number) => t('mapLocationPicker.selectedPoint', { lat: lat.toFixed(4), lng: lng.toFixed(4) });

  const handlePick = async (lat: number, lng: number) => {
    setPicked({ lat, lng });
    setResolving(true);
    const found = await reverseGeocode(lat, lng);
    setLabel(found || selectedPointLabel(lat, lng));
    setResolving(false);
  };

  const handleConfirm = () => {
    if (!picked) return;
    onConfirm(label || selectedPointLabel(picked.lat, picked.lng), picked.lat, picked.lng);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-background flex flex-col">
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur-md border-b border-border/50 px-4 py-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">{t('mapLocationPicker.title')}</h2>
        <button aria-label={t('a11y.close')} onClick={onClose} className="text-muted-foreground hover:text-foreground">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 relative">
        <ErrorBoundary fallbackTitle={t('mapLocationPicker.mapErrorTitle')} fallbackMessage={t('mapLocationPicker.mapErrorMessage')}>
          <MapContainer key={mapKey} center={picked ? [picked.lat, picked.lng] : zone ? [zone.latitude, zone.longitude] : FRANCE_CENTER} zoom={picked ? 13 : zone ? zone.default_zoom + 1 : 6}
            style={{ position: 'absolute', inset: 0, zIndex: 0 }} scrollWheelZoom>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <ClickHandler onPick={handlePick} />
            {picked && <Marker position={[picked.lat, picked.lng]} icon={pinIcon} />}
          </MapContainer>
        </ErrorBoundary>
      </div>

      <div className="sticky bottom-0 bg-background/95 backdrop-blur-md border-t border-border/50 px-4 py-3 safe-area-bottom">
        {picked ? (
          <p className="text-sm mb-2 flex items-center gap-1.5" style={{ fontFamily: 'Jost, sans-serif' }}>
            {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '📍'} {resolving ? t('mapLocationPicker.resolvingName') : label}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground mb-2" style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('mapLocationPicker.tapMap')}
          </p>
        )}
        <button onClick={handleConfirm} disabled={!picked || resolving}
          className="btn-ocean w-full py-3 text-sm font-semibold disabled:opacity-50">
          {t('mapLocationPicker.confirm')}
        </button>
      </div>
    </div>
  );
}
