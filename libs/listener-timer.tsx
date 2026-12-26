import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { activeAlarm, alarmLabel, type ListenerAlarm } from './listener-alarm';
import { roomLabels } from './community-extras';
import { AppState, Pressable, Text, View } from 'react-native';

const Timer = createContext<{ at: number; choose: (minutes: number) => void } | null>(null);

// The room provider outlives the expanded panel. Leaving or becoming a speaker
// discards the alarm so a previous session can never end a new one.
export function ListenerTimerProvider({ room, role, leave, children }: {
  room?: string; role?: string | null; leave: () => Promise<void>; children: ReactNode;
}) {
  const [alarm, setAlarm] = useState<ListenerAlarm | null>(null);
  const current = activeAlarm(alarm, room, role);
  const latest = useRef({ current, leave });
  latest.current = { current, leave };
  useEffect(() => {
    if (!current) {
      if (alarm) setAlarm(null);
      return;
    }
    let finished = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (finished || latest.current.current !== current) return;
      clearTimeout(timer);
      const left = current.at - Date.now();
      if (left > 0) { timer = setTimeout(check, left); return; }
      finished = true;
      setAlarm(null);
      void latest.current.leave().catch(() => undefined);
    };
    check();
    const resume = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => {
      finished = true;
      clearTimeout(timer);
      resume.remove();
    };
  }, [alarm, current]);
  const choose = (minutes: number) => {
    setAlarm(room && role === 'listener' && minutes > 0 ? { room, at: Date.now() + minutes * 60000 } : null);
  };
  return <Timer.Provider value={{ at: current?.at ?? 0, choose }}>{children}</Timer.Provider>;
}

export function ListenerTimer() {
  const timer = useContext(Timer);
  const { i18n } = useTranslation();
  if (!timer) return null;
  const labels = roomLabels(i18n.language);
  const label = timer.at ? '⏲ ' + alarmLabel(timer.at) : labels.leave;
  const choices = timer.at ? [0] : [15, 30, 60];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 8 }}>
      <Text style={{ color: '#e4e4e7', fontSize: 13 }}>{label}</Text>
      {choices.map(n => <Pressable key={n} accessibilityRole="button"
        style={{ borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.10)', padding: 10 }}
        onPress={() => timer.choose(n)}>
        <Text style={{ color: '#f4f4f5', fontSize: 13 }}>{n ? n + '′' : labels.cancel}</Text>
      </Pressable>)}
    </View>
  );
}
