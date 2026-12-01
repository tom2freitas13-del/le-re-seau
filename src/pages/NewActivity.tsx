import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Calendar, Camera, Map as MapIcon } from 'lucide-react';
import BottomNav from '@/components/BottomNav';
import { cn } from '@/lib/utils';
import { ACTIVITY_CATEGORIES, MAX_AGE } from '@/lib/constants';
import { ADULT_THEME, outingCategoriesFor } from '@/lib/salons';
import { ADULT_AGE } from '@/lib/minors';
import LocationPicker from '@/components/LocationPicker';
import MapLocationPicker from '@/components/MapLocationPicker';

const MAX_PHOTO_SIZE_MB = 5;

export default function NewActivity() {
  const { t } = useTranslation();
  const { user, zone, isMinor } = useAuth();
  const categories = outingCategoriesFor(ACTIVITY_CATEGORIES, zone, isMinor);
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('autre');
  const [location, setLocation] = useState('');
  const [coords, setCoords] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [minAge, setMinAge] = useState('');
  const [minAgeError, setMinAgeError] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/activities'));

  // BUG FIX (#6) : âge minimum strictement positif, pas de négatif, pas de lettres.
  const handleMinAgeChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, '').slice(0, 3);
    setMinAge(cleaned);
    if (cleaned === '') { setMinAgeError(''); return; }
    const num = parseInt(cleaned, 10);
    if (num < 0) setMinAgeError(t('newActivity.minAgeNegativeError'));
    else if (num > MAX_AGE) setMinAgeError(t('newActivity.minAgeMaxError', { max: MAX_AGE }));
    else setMinAgeError('');
  };

  const handleMaxParticipantsChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, '').slice(0, 4);
    setMaxParticipants(cleaned);
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error(t('newActivity.photoTypeError')); return; }
    if (file.size > MAX_PHOTO_SIZE_MB * 1024 * 1024) { toast.error(t('newActivity.photoSizeError', { max: MAX_PHOTO_SIZE_MB })); return; }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!title.trim()) { toast.error(t('newActivity.titleRequiredError')); return; }
    if (minAgeError) { toast.error(minAgeError); return; }
    if (!maxParticipants || parseInt(maxParticipants, 10) <= 0) {
      toast.error(t('newActivity.maxParticipantsRequiredError'));
      return;
    }

    setLoading(true);
    try {
      let photo_url: string | null = null;
      if (photoFile) {
        const ext = photoFile.name.split('.').pop();
        const path = `${user.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('activity-photos').upload(path, photoFile);
        if (upErr) throw upErr;
        const { data: { publicUrl } } = supabase.storage.from('activity-photos').getPublicUrl(path);
        photo_url = publicUrl;
      }

      const { data: newActivity, error } = await supabase.from('activities').insert({
        title: title.trim(),
        description: description.trim() || null,
        category,
        location: location.trim() || null,
        latitude: coords.lat,
        longitude: coords.lng,
        activity_date: date || null,
        activity_time: time.trim() || null,
        min_age: minAge ? parseInt(minAge, 10) : null,
        max_participants: maxParticipants ? parseInt(maxParticipants, 10) : null,
        photo_url,
        author_id: user.id,
      }).select('id').single();
      if (error) throw error;

      // BUG FIX : l'organisateur n'était jamais ajouté comme participant —
      // la carte affichait "0/5" alors qu'il y a forcément au moins lui.
      if (newActivity) {
        await supabase.from('activity_participants').insert({ activity_id: newActivity.id, user_id: user.id });
      }

      toast.success(t('newActivity.createdSuccess'));
      navigate('/activities');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('newActivity.genericError'));
    } finally {
      setLoading(false);
    }
  };

  const inputClass = "w-full px-4 py-3.5 rounded-xl border border-border bg-background text-sm outline-none focus:ring-2 focus:ring-primary/20 transition-all";
  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="min-h-screen pb-28 bg-background">
      <div className="sticky top-0 z-40 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <button onClick={handleBack} className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-pine" strokeWidth={1.5} />
            <h1 className="font-display text-2xl font-semibold">{t('newActivity.title')}</h1>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-6 space-y-5">
        <form onSubmit={handleSubmit} className="space-y-4">

          {/* Photo */}
          <label className="block cursor-pointer">
            <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-muted border-2 border-dashed border-border flex items-center justify-center group hover:border-primary/40 transition-colors">
              {photoPreview ? (
                <img src={photoPreview} alt={t('newActivity.photoPreview')} className="h-full w-full object-cover" />
              ) : (
                <div className="text-center">
                  <Camera className="h-8 w-8 text-muted-foreground mx-auto mb-2" strokeWidth={1.5} />
                  <p className="text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
                    {t('newActivity.addPhoto')}
                  </p>
                </div>
              )}
            </div>
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoSelect} />
          </label>

          <div className="card-premium p-5 space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.titleLabel')}</label>
              <input className={inputClass} style={{ fontFamily: 'Jost, sans-serif' }} maxLength={100}
                placeholder={t('newActivity.titlePlaceholder')} value={title} onChange={e => setTitle(e.target.value)} required />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.descriptionLabel')}</label>
              <textarea className={`${inputClass} resize-none`} style={{ fontFamily: 'Jost, sans-serif' }} maxLength={1000} rows={4}
                placeholder={t('newActivity.descriptionPlaceholder')} value={description} onChange={e => setDescription(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.categoryLabel')}</label>
              <div className="flex flex-wrap gap-2">
                {categories.map(c => (
                  <button key={c.value} type="button" onClick={() => setCategory(c.value)}
                    className={cn(
                      'rounded-full px-3.5 py-2 text-sm font-medium transition-all border',
                      category === c.value ? 'border-primary bg-ocean-light text-primary' : 'border-border bg-background hover:bg-secondary'
                    )}
                    style={{ fontFamily: 'Jost, sans-serif' }}>
                    {c.emoji} {t(`activityCategories.${c.value}`)}
                  </button>
                ))}
              </div>
              {category === ADULT_THEME && (
                <p className="text-xs text-muted-foreground mt-2" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.adultsOnly', { age: ADULT_AGE })}</p>
              )}
            </div>
          </div>

          <div className="card-premium p-5 space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.locationLabel')}</label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <LocationPicker
                    value={location}
                    onChange={(label, lat, lng) => { setLocation(label); setCoords({ lat, lng }); }}
                    placeholder={t('newActivity.locationPlaceholder')}
                  />
                </div>
                <button type="button" onClick={() => setShowMapPicker(true)} title={t('newActivity.pickOnMap')}
                  className="h-[46px] w-[46px] flex-shrink-0 rounded-xl border border-border bg-background flex items-center justify-center hover:bg-secondary transition-colors">
                  <MapIcon className="h-4 w-4" />
                </button>
              </div>
              {coords.lat && coords.lng ? (
                <p className="text-xs text-pine mt-1.5 flex items-center gap-1" style={{ fontFamily: 'Jost, sans-serif' }}>
                  {t('newActivity.locationSet')}
                </p>
              ) : location.trim() ? (
                <p className="text-xs text-muted-foreground mt-1.5" style={{ fontFamily: 'Jost, sans-serif' }}>
                  {t('newActivity.locationHint')}
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.dateLabel')}</label>
                <input type="date" min={today} className={inputClass} style={{ fontFamily: 'Jost, sans-serif' }} value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.timeLabel')}</label>
                <input type="time" className={inputClass} style={{ fontFamily: 'Jost, sans-serif' }} value={time} onChange={e => setTime(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.minAgeLabel')}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className={cn(inputClass, minAgeError && 'border-destructive focus:ring-destructive/20')}
                  style={{ fontFamily: 'Jost, sans-serif' }}
                  placeholder={t('newActivity.minAgePlaceholder')}
                  value={minAge}
                  onChange={e => handleMinAgeChange(e.target.value)}
                />
                {minAgeError && <p className="text-xs text-destructive mt-1" style={{ fontFamily: 'Jost, sans-serif' }}>{minAgeError}</p>}
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 block" style={{ fontFamily: 'Jost, sans-serif' }}>{t('newActivity.maxParticipantsLabel')}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className={inputClass}
                  style={{ fontFamily: 'Jost, sans-serif' }}
                  placeholder={t('newActivity.maxParticipantsPlaceholder')}
                  value={maxParticipants}
                  onChange={e => handleMaxParticipantsChange(e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          <button type="submit" disabled={loading || !title.trim() || !!minAgeError || !maxParticipants}
            className="btn-ocean w-full py-4 text-base font-semibold disabled:opacity-50">
            {loading ? t('newActivity.creating') : t('newActivity.submit')}
          </button>
        </form>
      </div>

      {showMapPicker && (
        <MapLocationPicker
          initialPosition={coords.lat && coords.lng ? { lat: coords.lat, lng: coords.lng } : null}
          onConfirm={(label, lat, lng) => { setLocation(label); setCoords({ lat, lng }); setShowMapPicker(false); }}
          onClose={() => setShowMapPicker(false)}
        />
      )}
      <BottomNav />
    </div>
  );
}
