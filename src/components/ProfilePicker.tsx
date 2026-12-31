import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { MAIN_PROFILE_ID, MAX_PROFILES, type ViewerProfile } from '../utils/viewing';
import { useTvLocalDialog } from '../utils/tvLocalDialog';

interface ProfilePickerProps {
  profiles: ViewerProfile[];
  activeId: string;
  /** A parental PIN protects the way out of a kids profile */
  hasPin: boolean;
  onSelect: (profile: ViewerProfile) => void;
  onSave: (profile: ViewerProfile) => void;
  onDelete: (profileId: string) => void;
  onCreatePin: () => void;
  onClose: () => void;
}

const COLORS = ['#D9381E', '#1F6F78', '#7A5C1E', '#4B5AA8', '#7B3F6E', '#3F7A46'];
export const profileColor = (profiles: ViewerProfile[], id: string): string =>
  COLORS[Math.max(0, profiles.findIndex((p) => p.id === id)) % COLORS.length];

/** "Qui regarde ?": each person has their own favourites, channels and unfinished films. */
export const ProfilePicker: React.FC<ProfilePickerProps> = ({ profiles, activeId, hasPin, onSelect, onSave, onDelete, onCreatePin, onClose }) => {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ViewerProfile | null>(null);
  const inKids = Boolean(profiles.find((p) => p.id === activeId)?.kids);
  const isNew = form !== null && !profiles.some((p) => p.id === form.id);
  useTvLocalDialog(true, () => (form ? setForm(null) : onClose()));

  const tile = 'w-[128px] flex flex-col items-center gap-2.5 p-3 text-base font-medium hover:bg-[#171B22]';
  const action = 'h-11 px-5 text-sm font-semibold inline-flex items-center gap-2 bg-[#171B22] hover:bg-[#1E232C]';

  return (
    <div
      role="dialog"
      aria-label="Qui regarde ?"
      data-local-dialog="true"
      data-testid="profile-picker"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0A0C0F] text-[#F3F2EE] px-4 sm:px-[5vw] py-5 sm:py-[4.5vh] flex flex-col items-center justify-center gap-6"
    >
      <button type="button" aria-label="Fermer" onClick={onClose} className="absolute top-5 right-[5vw] w-11 h-11 inline-flex items-center justify-center bg-[#171B22]">
        <X className="w-5 h-5" />
      </button>

      {form ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.name.trim()) return;
            onSave({ ...form, name: form.name.trim() });
            setForm(null);
            setEditing(false);
          }}
          className="w-full max-w-md space-y-4"
        >
          <h2 className="font-display text-2xl font-semibold">{isNew ? 'Nouveau profil' : 'Modifier le profil'}</h2>
          <input
            aria-label="Prénom"
            data-tv-autofocus="true"
            placeholder="Prénom"
            maxLength={18}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full h-12 px-3 text-base border border-[#2A2D34] bg-[#0B0C0E] placeholder:text-[#7E828C] focus:outline-none"
          />
          {form.id !== MAIN_PROFILE_ID && (
            <label className="flex items-start gap-3 text-sm text-[#C8CBD2]">
              <input type="checkbox" checked={form.kids} onChange={(e) => setForm({ ...form, kids: e.target.checked })} className="w-5 h-5 mt-0.5 accent-[#D9381E]" />
              <span>Profil enfants : seulement les chaînes jeunesse et les films pour enfants, sans les réglages.</span>
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={!form.name.trim()} className="h-11 px-6 text-sm font-semibold bg-[#D9381E] text-white disabled:opacity-40">
              {isNew ? 'Créer' : 'Enregistrer'}
            </button>
            <button type="button" onClick={() => setForm(null)} className={action}>
              Annuler
            </button>
            {!isNew && form.id !== MAIN_PROFILE_ID && form.id !== activeId && (
              <button
                type="button"
                onClick={() => {
                  onDelete(form.id);
                  setForm(null);
                  setEditing(false);
                }}
                className={`${action} text-amber-400`}
              >
                <Trash2 className="w-4 h-4" /> Supprimer
              </button>
            )}
          </div>
        </form>
      ) : (
        <>
          <h2 className="font-display text-3xl font-semibold">{editing ? 'Quel profil modifier ?' : 'Qui regarde ?'}</h2>
          <div className="flex flex-wrap justify-center gap-3">
            {profiles.map((p) => (
              <button
                key={p.id}
                type="button"
                data-tv-autofocus={p.id === activeId ? 'true' : undefined}
                onClick={() => (editing ? setForm(p) : onSelect(p))}
                className={tile}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: profileColor(profiles, p.id) }}
                  className="relative w-[88px] h-[88px] inline-flex items-center justify-center font-display text-4xl font-bold text-white"
                >
                  {p.name.slice(0, 1).toUpperCase()}
                  {editing && <Pencil className="absolute bottom-1.5 right-1.5 w-5 h-5" />}
                </span>
                <span className="max-w-full truncate">{p.name}</span>
                <span className="text-xs text-[#9BA0AB] -mt-2 h-4">{p.kids ? 'Enfants' : ''}</span>
              </button>
            ))}
            {!inKids && !editing && profiles.length < MAX_PROFILES && (
              <button type="button" onClick={() => setForm({ id: `p${Date.now().toString(36)}`, name: '', kids: false })} className={tile}>
                <span aria-hidden="true" className="w-[88px] h-[88px] inline-flex items-center justify-center bg-[#171B22] text-[#B5B9C2]">
                  <Plus className="w-9 h-9" />
                </span>
                <span>Ajouter</span>
              </button>
            )}
          </div>
          {!inKids && (
            <button type="button" onClick={() => setEditing((v) => !v)} className={action}>
              {editing ? 'Terminé' : 'Modifier les profils'}
            </button>
          )}
          {!inKids && !hasPin && profiles.some((p) => p.kids) && (
            <div className="max-w-lg text-center text-sm text-[#C8CBD2] space-y-3">
              <p>Sans code parental, un enfant peut sortir de son profil.</p>
              <button type="button" onClick={onCreatePin} className={action}>
                Créer un code parental
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
