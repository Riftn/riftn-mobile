import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import GlassModal from '../ui/GlassModal';
import type { PersonView } from '../../services/person-view.service';
import HidePersonPanel, { type HidePerson } from './HidePersonPanel';

/** The Hide sheet, for the menus about a person. Open while `person` is set. */
export default function HidePersonSheet({ person, onClose, onChange }: {
  person: HidePerson | null;
  onClose: () => void;
  onChange?: (change: Partial<PersonView>) => void;
}) {
  // The person stays while the sheet slides away.
  const [shown, setShown] = useState(person);
  useEffect(() => { if (person) setShown(person); }, [person]);
  if (!shown) return null;
  return (
    <GlassModal visible={!!person} onClose={onClose} presentation="bottom" dragFromContent blurIntensity={30}>
      <View className="px-5 pt-5 pb-8">
        <HidePersonPanel key={shown.address} person={shown} onChange={onChange} />
      </View>
    </GlassModal>
  );
}
