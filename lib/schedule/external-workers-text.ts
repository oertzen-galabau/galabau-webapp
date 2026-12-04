export type SubcontractorContactOption = {
  id: string;
  name: string;
};

export type SubcontractorOption = {
  id: string;
  name: string;
  contact_person?: string | null;
  contacts?: SubcontractorContactOption[];
};

/** Checkbox-Wert: Firma allein oder Firma+Ansprechpartner. */
export type ExternalSelectionKey = `partner:${string}` | `contact:${string}`;

const ENTRY_SEP = ' · ';

export function partnerSelectionKey(partnerId: string): ExternalSelectionKey {
  return `partner:${partnerId}`;
}

export function contactSelectionKey(contactId: string): ExternalSelectionKey {
  return `contact:${contactId}`;
}

export function parseSelectionKey(raw: string): { kind: 'partner' | 'contact'; id: string } | null {
  if (raw.startsWith('partner:')) return { kind: 'partner', id: raw.slice('partner:'.length) };
  if (raw.startsWith('contact:')) return { kind: 'contact', id: raw.slice('contact:'.length) };
  return null;
}

function activeContacts(partner: SubcontractorOption): SubcontractorContactOption[] {
  return (partner.contacts ?? []).filter((c) => c.name.trim());
}

/** Anzeigezeile: „Firma, Ansprechpartner“ bzw. nur Firma. */
export function formatExternalWorkerEntry(
  partnerName: string,
  contactName?: string | null,
): string {
  const firm = partnerName.trim();
  const person = contactName?.trim();
  if (firm && person) return `${firm}, ${person}`;
  return firm || person || '';
}

function segmentMatchesPartner(segment: string, name: string): boolean {
  return segment === name || segment.startsWith(`${name} `) || segment.startsWith(`${name}+`);
}

type LabeledSelection = {
  key: ExternalSelectionKey;
  partnerId: string;
  label: string;
};

function labeledSelections(subcontractors: SubcontractorOption[]): LabeledSelection[] {
  const out: LabeledSelection[] = [];
  for (const p of subcontractors) {
    const contacts = activeContacts(p);
    if (contacts.length > 0) {
      for (const c of contacts) {
        out.push({
          key: contactSelectionKey(c.id),
          partnerId: p.id,
          label: formatExternalWorkerEntry(p.name, c.name),
        });
      }
    } else {
      out.push({
        key: partnerSelectionKey(p.id),
        partnerId: p.id,
        label: formatExternalWorkerEntry(p.name, p.contact_person),
      });
      if (p.contact_person?.trim()) {
        out.push({
          key: partnerSelectionKey(p.id),
          partnerId: p.id,
          label: p.name,
        });
      }
    }
  }
  return out.sort((a, b) => b.label.length - a.label.length);
}

/** Zerlegt gespeicherten Text in Auswahl-Keys und freien Zusatz. */
export function parseExternalWorkersText(
  text: string | null | undefined,
  subcontractors: SubcontractorOption[],
): { selectedKeys: ExternalSelectionKey[]; selectedPartnerIds: string[]; extra: string } {
  const raw = text?.trim();
  if (!raw) return { selectedKeys: [], selectedPartnerIds: [], extra: '' };

  const partnersByLength = [...subcontractors].sort((a, b) => b.name.length - a.name.length);
  const labels = labeledSelections(subcontractors);
  const useDotSep = raw.includes(' · ');

  const selectedKeys: ExternalSelectionKey[] = [];
  const selectedPartnerIds: string[] = [];
  const extraParts: string[] = [];

  function pushSelection(hit: LabeledSelection) {
    if (!selectedKeys.includes(hit.key)) selectedKeys.push(hit.key);
    if (!selectedPartnerIds.includes(hit.partnerId)) selectedPartnerIds.push(hit.partnerId);
  }

  if (useDotSep) {
    for (const segment of raw.split(ENTRY_SEP).map((s) => s.trim()).filter(Boolean)) {
      const labelHit = labels.find((m) => m.label === segment);
      if (labelHit) {
        pushSelection(labelHit);
        continue;
      }
      const partnerHit = partnersByLength.find((p) => segmentMatchesPartner(segment, p.name));
      if (partnerHit) {
        pushSelection({
          key: partnerSelectionKey(partnerHit.id),
          partnerId: partnerHit.id,
          label: partnerHit.name,
        });
        if (segment !== partnerHit.name) extraParts.push(segment);
        continue;
      }
      extraParts.push(segment);
    }
    return {
      selectedKeys,
      selectedPartnerIds,
      extra: extraParts.join(ENTRY_SEP),
    };
  }

  // Legacy / ohne · : längste Labels zuerst aus dem Reststring konsumieren
  let rest = raw;
  while (rest.trim()) {
    const trimmed = rest.trim().replace(/^,\s*/, '');
    if (!trimmed) break;
    const labelHit = labels.find(
      (m) => trimmed === m.label || trimmed.startsWith(`${m.label},`) || trimmed.startsWith(`${m.label} ·`),
    );
    if (labelHit) {
      pushSelection(labelHit);
      rest = trimmed.slice(labelHit.label.length).replace(/^,\s*/, '');
      continue;
    }
    const partnerHit = partnersByLength.find((p) => segmentMatchesPartner(trimmed.split(',')[0]!.trim(), p.name));
    if (partnerHit) {
      const firstSeg = trimmed.split(',')[0]!.trim();
      pushSelection({
        key: partnerSelectionKey(partnerHit.id),
        partnerId: partnerHit.id,
        label: partnerHit.name,
      });
      if (firstSeg !== partnerHit.name) extraParts.push(firstSeg);
      rest = trimmed.slice(firstSeg.length).replace(/^,\s*/, '');
      continue;
    }
    const nextComma = trimmed.indexOf(',');
    if (nextComma < 0) {
      extraParts.push(trimmed);
      break;
    }
    extraParts.push(trimmed.slice(0, nextComma).trim());
    rest = trimmed.slice(nextComma + 1);
  }

  return {
    selectedKeys,
    selectedPartnerIds,
    extra: extraParts.join(', '),
  };
}

export function buildExternalWorkersText(
  selectedKeys: string[],
  subcontractors: SubcontractorOption[],
  extra: string,
): string {
  const parts: string[] = [];
  const usedPartnerIds = new Set<string>();

  for (const raw of selectedKeys) {
    const parsed = parseSelectionKey(raw);
    if (!parsed) continue;

    if (parsed.kind === 'contact') {
      const partner = subcontractors.find((p) => activeContacts(p).some((c) => c.id === parsed.id));
      const contact = partner ? activeContacts(partner).find((c) => c.id === parsed.id) : undefined;
      if (!partner || !contact) continue;
      parts.push(formatExternalWorkerEntry(partner.name, contact.name));
      usedPartnerIds.add(partner.id);
      continue;
    }

    const partner = subcontractors.find((p) => p.id === parsed.id);
    if (!partner) continue;
    const fallbackPerson =
      activeContacts(partner).length === 0 ? partner.contact_person : null;
    parts.push(formatExternalWorkerEntry(partner.name, fallbackPerson));
    usedPartnerIds.add(partner.id);
  }

  // Legacy-Aufrufer: reine Partner-IDs ohne Prefix
  for (const raw of selectedKeys) {
    if (parseSelectionKey(raw)) continue;
    const partner = subcontractors.find((p) => p.id === raw);
    if (!partner || usedPartnerIds.has(partner.id)) continue;
    const fallbackPerson =
      activeContacts(partner).length === 0 ? partner.contact_person : null;
    parts.push(formatExternalWorkerEntry(partner.name, fallbackPerson));
    usedPartnerIds.add(partner.id);
  }

  const extraTrim = extra.trim();
  if (extraTrim) {
    const extraSegments = extraTrim.includes(' · ')
      ? extraTrim
          .split(ENTRY_SEP)
          .map((s) => s.trim())
          .filter(Boolean)
      : extraTrim
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

    const usedExtra = new Set<number>();
    const merged: string[] = [];

    for (const part of parts) {
      const partnerName = part.split(',')[0]?.trim() ?? part;
      const idx = extraSegments.findIndex(
        (seg, i) => !usedExtra.has(i) && segmentMatchesPartner(seg, partnerName),
      );
      if (idx >= 0) {
        merged.push(extraSegments[idx]!);
        usedExtra.add(idx);
      } else {
        merged.push(part);
      }
    }

    extraSegments.forEach((seg, i) => {
      if (!usedExtra.has(i)) merged.push(seg);
    });

    return merged.join(ENTRY_SEP);
  }

  return parts.join(ENTRY_SEP);
}

/** Anzeige im Plan/PDF: Einträge trennen (neu · / legacy ,). */
export function splitExternalWorkerDisplayLines(text: string | null | undefined): string[] {
  const raw = text?.trim();
  if (!raw) return [];
  if (raw.includes(' · ')) {
    return raw
      .split(ENTRY_SEP)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
