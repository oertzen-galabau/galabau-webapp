import { Pencil, X } from 'lucide-react';

type Props = {
  /** Bearbeiten offen → Schließen-Icon statt Stift. */
  open?: boolean;
  /** false, wenn der Eltern-Button bereits aria-label setzt (kein doppeltes Vorlesen). */
  announceForScreenReader?: boolean;
};

/** Stift / X für Icon-Toggle-Buttons in Tabellen. */
export function EditToggleLabel({ open = false, announceForScreenReader = true }: Props) {
  const Icon = open ? X : Pencil;
  return (
    <>
      <Icon size={18} className="edit-toggle-label-icon" aria-hidden />
      {announceForScreenReader ? (
        <span className="sr-only">{open ? 'Schließen' : 'Bearbeiten'}</span>
      ) : null}
    </>
  );
}
