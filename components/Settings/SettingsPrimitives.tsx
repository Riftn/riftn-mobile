/**
 * Shared settings row primitives — the mobile counterparts of web's
 * `SettingToggle` and `SettingDrawerSelect` (dehubweb
 * src/pages/app/SettingsPage.tsx, src/components/app/settings/).
 *
 * Every settings panel builds from these so the two clients stay identical:
 * web's `SettingsRow` grid (bare 20px icon, 16px title, 14px description,
 * control centred on the right), rows 16px apart under a plain grey heading,
 * all inside the one page bento that SettingsScrollView draws. No card per
 * group and no icon chips — web has neither.
 *
 * `comingSoon` matches web exactly — the control is inert and tapping it
 * toasts instead of writing anything.
 */
import React, { useContext, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, View, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon, { type IconName } from '../ui/Icon';
import CustomSwitch from '../ui/CustomSwitch';
import GlassModal from '../ui/GlassModal';
import { useOpenedOnce } from '../ui/WhenOpened';
import { InSettingsBento, SettingsAnchor } from './SettingsAnchor';
import { toastInfo } from '../../libs';
import { getSettingsHighlight, subscribeSettingsHighlight } from '../../libs/settings-search';
import { useAppTheme, useThemeRootStyle } from '../../context/ThemeContext';
import { MINIMAL_HAIRLINE } from '../../theme/colors';
import { useRtlRows, RTL_ALIGN, onwardChevron } from '../../libs/rtl-rows';
import LateArrival from '../common/LateArrival';

/** What an (i) button explains: one paragraph, or several. */
export type SettingInfo = string | string[];

/**
 * The (i) beside a setting's name. Rare on purpose: only where someone could
 * lose money, privacy or their account, or could not guess from the name. If a
 * name needs explaining, fix the name. Web's `SettingInfo`.
 */
export const SettingInfoButton: React.FC<{ label: string; info: SettingInfo }> = ({ label, info }) => {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const rootStyle = useThemeRootStyle();
  const [open, setOpen] = useState(false);
  const openedOnce = useOpenedOnce(open);
  const rtl = useRtlRows();
  const lines = Array.isArray(info) ? info : [info];
  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('common.moreInfo')}: ${label}`}
        // 18pt drawn on the title's own line, 44pt to tap.
        hitSlop={{ top: 14, bottom: 14, left: 8, right: 20 }}
        style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
      >
        <Icon name="Info" size={18} color={colors.neutrals[400]} />
      </TouchableOpacity>
      {openedOnce ? (
        <GlassModal scrollable visible={open} onClose={() => setOpen(false)} presentation="bottom" maxHeight="60%">
          <View className="px-5 pt-3 pb-6" style={[rootStyle, { gap: 8 }]}>
            <Text className="text-base font-semibold" style={[{ color: '#FFFFFF' }, rtl ? RTL_ALIGN : null]}>{label}</Text>
            {lines.map((line) => (
              <Text key={line} className="text-sm leading-5" style={[{ color: '#D4D4D8' }, rtl ? RTL_ALIGN : null]}>{line}</Text>
            ))}
          </View>
        </GlassModal>
      ) : null}
    </>
  );
};

/** A hand-drawn row's title with its (i), the same line RowShell draws. */
export const SettingTitle: React.FC<{ label: string; info?: SettingInfo }> = ({ label, info }) => {
  const rtl = useRtlRows();
  return (
    <View className={`${rtl ? 'flex-row-reverse' : 'flex-row'} items-center`} style={{ gap: 6 }}>
      <Text className="flex-shrink text-white text-base leading-5 font-medium" style={rtl ? RTL_ALIGN : undefined}>{label}</Text>
      {info ? <SettingInfoButton label={label} info={info} /> : null}
    </View>
  );
};

/** The one small button a settings row carries (Connect, Copy, Remove). */
export const SettingsButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}> = ({ label, onPress, disabled, busy }) => {
  const { colors } = useAppTheme();
  const off = disabled || busy;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={off}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      hitSlop={{ top: 4, bottom: 4 }}
      className="h-9 px-3 items-center justify-center bg-white/5 border border-theme-neutrals-700"
      style={{ borderRadius: 10, minWidth: 56, opacity: off ? 0.45 : 1 }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.neutrals[400]} />
      ) : (
        <Text numberOfLines={1} className="text-white text-sm font-medium">{label}</Text>
      )}
    </TouchableOpacity>
  );
};

/** Icon-only twin of SettingsButton, for copy and show beside a field. */
export const SettingsIconButton: React.FC<{ icon: IconName; label: string; onPress: () => void }> = ({ icon, label, onPress }) => {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      className="items-center justify-center bg-white/5 border border-theme-neutrals-700"
      style={{ width: 40, height: 40, borderRadius: 10 }}
    >
      <Icon name={icon} size={16} color={colors.foreground} />
    </TouchableOpacity>
  );
};

/** A field's name inside a fold, with its own (i) when it needs one. */
export const SettingsFieldLabel: React.FC<{ label: string; info?: SettingInfo }> = ({ label, info }) => {
  const rtl = useRtlRows();
  return (
    <View className={`${rtl ? 'flex-row-reverse' : 'flex-row'} items-center mb-1.5`} style={{ gap: 6 }}>
      <Text className="text-theme-neutrals-400 text-[13px] font-medium flex-shrink">{label}</Text>
      {info ? <SettingInfoButton label={label} info={info} /> : null}
    </View>
  );
};

/**
 * Web's section heading (`font-medium text-zinc-400 text-sm`). `icon` is
 * accepted so callers need not change, but web's headings carry none.
 */
export const SectionLabel: React.FC<{ label: string; icon?: IconName }> = ({ label, icon }) => {
  const { colors } = useAppTheme();
  const inBento = useContext(InSettingsBento);
  if (inBento) {
    return <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">{label}</Text>;
  }
  return (
    <View className="flex-row items-center mb-2 ml-1">
      {icon ? <Icon name={icon} size={13} color={colors.neutrals[500]} /> : null}
      <Text
        className={`text-theme-neutrals-500 text-xs font-semibold ${icon ? 'ml-1.5' : ''}`}
      >
        {label}
      </Text>
    </View>
  );
};

/**
 * A group of rows. Web has no box here — the rows sit straight on the page
 * bento. Rows keep their own 16px side padding (they are also tap targets),
 * so the group bleeds 16px each side to put their content flush with the
 * heading above.
 */
export const SectionCard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isMinimal, theme, colors } = useAppTheme();
  const inBento = useContext(InSettingsBento);
  if (inBento) return <View className="-mx-4">{children}</View>;
  if (isMinimal) {
    return (
      <View style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: MINIMAL_HAIRLINE }}>
        {children}
      </View>
    );
  }
  return (
    <View className="bg-theme-neutrals-800 rounded-xl overflow-hidden border border-theme-neutrals-700"
      style={theme === 'scroller' ? { backgroundColor: colors.card, borderRadius: 10, borderWidth: 0 } : undefined}>
      {children}
    </View>
  );
};

/** In a bento rows are spaced by their own padding, as web's `space-y-4`; no rule between them. */
export const Divider = () => {
  const inBento = useContext(InSettingsBento);
  return inBento ? null : <View className="h-px bg-theme-neutrals-700 ml-12" />;
};

/**
 * Section wrapper: label + card, with the spacing web uses between blocks.
 *
 * `anchor` opts the section into settings search — it becomes the thing a
 * search hit scrolls to and flashes. It has to wrap the outermost view: the
 * anchor reports its `y` with onLayout, which is only in scroll coordinates
 * while it is a direct child of the panel's ScrollView.
 */
export const SettingsSection: React.FC<{
  /** Left out when the tab or page title already says it. */
  label?: string;
  icon?: IconName;
  note?: string;
  children: React.ReactNode;
  className?: string;
  anchor?: string;
  collapsible?: boolean;
}> = ({ label, icon, note, children, className, anchor, collapsible }) => {
  const [open, setOpen] = React.useState(false);
  const expanded = !collapsible || open;
  const rtl = useRtlRows();
  const { colors } = useAppTheme();
  const inBento = useContext(InSettingsBento);
  const body = (
    // One top margin only: with two, the larger one wins whatever the caller asked for.
    <View className={`${/\bmt-/.test(className ?? '') ? '' : 'mt-6'} ${inBento ? '' : 'mx-4'} ${className ?? ''}`}>
      {collapsible ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded }}
          onPress={() => setOpen(value => !value)}
          className={`min-h-12 ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center gap-2`}
        >
          <View className="flex-1">
            <SectionLabel label={label ?? ''} icon={icon} />
          </View>
          <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
            <Icon name="ChevronDown" size={18} color={colors.neutrals[400]} />
          </View>
        </TouchableOpacity>
      ) : !label ? null : (
        <SectionLabel label={label} icon={icon} />
      )}
      {expanded && <SectionCard>{children}</SectionCard>}
      {/* Small, so it reads as a footnote of the rows above and not as the
          heading of the next section (both are grey and right-aligned in
          Arabic). */}
      {expanded && note ? (
        <Text className="text-theme-neutrals-500 text-xs mt-1.5">{note}</Text>
      ) : null}
    </View>
  );
  return anchor ? <SettingsAnchor id={anchor}>{body}</SettingsAnchor> : body;
};

type BaseRowProps = {
  icon: IconName | React.ReactElement;
  iconColor?: string;
  label: string;
  /** State worth reading at a glance (a handle, a count), never what the label already says. */
  description?: React.ReactNode;
  /** An (i) beside the title: money, privacy or account safety only. */
  info?: SettingInfo;
  disabled?: boolean;
  destructive?: boolean;
};

const RowShell: React.FC<BaseRowProps & { right?: React.ReactNode }> = ({
  icon,
  iconColor = '#A6A9AC',
  label,
  description,
  info,
  disabled,
  destructive,
  right,
}) => {
  const { colors } = useAppTheme();
  const inBento = useContext(InSettingsBento);
  const rtl = useRtlRows();
  const resolvedIconColor = iconColor === '#A6A9AC' ? colors.neutrals[500] : iconColor;
  // The second line of some rows is only known once the server answers (a
  // linked number, a name): it opens under the title instead of pushing in.
  const [oneLine] = useState(!description);
  // Web's grid: icon on the title's line, text column, control centred.
  // Right-to-left languages flip the row: icon beside the words on the
  // right, the control at the left end (libs/rtl-rows).
  return (
    <View className={`px-4 ${inBento ? 'min-h-[46px] py-2' : 'py-3.5'} ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center ${disabled ? 'opacity-40' : ''}`}>
      <View className={`flex-1 ${rtl ? 'pr-8 ml-2' : 'pl-8 mr-2'}`}>
        <View className={`absolute top-0 ${rtl ? 'right-0' : 'left-0'} w-5 h-5 items-center justify-center`}>
          {typeof icon === "string" ? <Icon name={icon} size={20} color={destructive ? colors.foreground : resolvedIconColor} /> : icon}
        </View>
        <View className={`${rtl ? 'flex-row-reverse' : 'flex-row'} items-center`} style={{ gap: 6 }}>
          <Text
            className={`flex-shrink text-base leading-5 font-medium ${destructive ? 'text-white/80' : 'text-white'}`}
            style={rtl ? RTL_ALIGN : undefined}
          >
            {label}
          </Text>
          {info ? <SettingInfoButton label={label} info={info} /> : null}
        </View>
        {description ? (
          <LateArrival late={oneLine}>
            <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5" style={rtl ? RTL_ALIGN : undefined}>
              {description}
            </Text>
          </LateArrival>
        ) : null}
      </View>
      {right ? <View className={`${rtl ? 'mr-2' : 'ml-2'} self-center`}>{right}</View> : null}
    </View>
  );
};

/** Tappable row that opens something else (modal, screen, external link). */
export const SettingsLinkRow: React.FC<
  BaseRowProps & {
    onPress: () => void;
    value?: string;
    external?: boolean;
    /** Small attention dot beside the chevron (something here needs doing). */
    dot?: boolean;
    /** Short state shown before the chevron. */
    aside?: React.ReactNode;
  }
> = ({ onPress, value, external, dot, aside, ...rest }) => {
  const { colors } = useAppTheme();
  const rtl = useRtlRows();
  const chevron = (
    <Icon
      name={external ? 'ExternalLink' : onwardChevron(rtl)}
      size={18}
      color={rest.destructive ? colors.foreground : colors.neutrals[500]}
    />
  );
  return (
    <TouchableOpacity onPress={onPress} disabled={rest.disabled} activeOpacity={0.7}>
      <RowShell
        {...rest}
        right={
          value ? (
            // Web's select trigger (SETTINGS_CONTROL_CLASS): the value in a
            // 36px pill with a chevron, not loose grey text.
            <View
              className={`h-9 px-3 rounded-xl ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center bg-white/5 border border-theme-neutrals-700`}
              style={{ gap: 6, maxWidth: 160 }}
            >
              <Text numberOfLines={1} className="text-white text-sm font-medium flex-shrink">
                {value}
              </Text>
              <Icon name="ChevronDown" size={16} color={colors.neutrals[400]} />
            </View>
          ) : dot ? (
            <View className={rtl ? 'flex-row-reverse items-center' : 'flex-row items-center'} style={{ gap: 8 }}>
              <View
                style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              {chevron}
            </View>
          ) : aside ? (
            <View className={rtl ? 'flex-row-reverse items-center' : 'flex-row items-center'} style={{ gap: 8 }}>
              {aside}
              {chevron}
            </View>
          ) : (
            chevron
          )
        }
      />
    </TouchableOpacity>
  );
};

/** Static row that only displays state (badges, counts). */
export const SettingsInfoRow: React.FC<BaseRowProps & { right?: React.ReactNode }> = (props) => (
  <RowShell {...props} />
);

/**
 * A row that opens in place. For the few settings with real fields behind
 * them (stream key, own keys), so the page stays a list of short rows.
 * `anchor` opens it when settings search lands on it.
 */
export const SettingsFold: React.FC<BaseRowProps & { children: React.ReactNode; anchor?: string }> = ({
  children,
  anchor,
  ...rest
}) => {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const jumped = useSyncExternalStore(subscribeSettingsHighlight, () => {
    const hit = getSettingsHighlight();
    return anchor && hit?.anchor === anchor ? hit.nonce : 0;
  });
  const [seen, setSeen] = useState(0);
  if (jumped && jumped !== seen) {
    setSeen(jumped);
    setOpen(true);
  }
  const body = (
    <View>
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={rest.label}
        accessibilityState={{ expanded: open }}
      >
        <RowShell
          {...rest}
          right={
            <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
              <Icon name="ChevronDown" size={18} color={colors.neutrals[500]} />
            </View>
          }
        />
      </TouchableOpacity>
      {open ? <View className="px-4 pt-2 pb-3" style={{ gap: 16 }}>{children}</View> : null}
    </View>
  );
  return anchor ? <SettingsAnchor id={anchor}>{body}</SettingsAnchor> : body;
};

/**
 * Switch row. `comingSoon` mirrors web: the switch renders in its default
 * position and toasting replaces any write.
 */
export const SettingsToggleRow: React.FC<
  BaseRowProps & {
    value: boolean;
    onValueChange?: (v: boolean) => void;
    comingSoon?: boolean;
    busy?: boolean;
  }
> = ({ value, onValueChange, comingSoon, busy, ...rest }) => {
  const { t } = useTranslation();
  const handleChange = comingSoon
    ? () => toastInfo(t('settings.comingSoon'))
    : onValueChange ?? (() => {});
  // The whole row flips the switch, as a native settings list does — the
  // label is the obvious thing to tap and used to do nothing. The row itself
  // stays out of the accessibility tree so the switch, named after the row,
  // is the one control a screen reader lands on.
  return (
    <TouchableOpacity
      onPress={() => handleChange(!value)}
      disabled={rest.disabled}
      activeOpacity={0.7}
      accessible={false}
    >
      <RowShell
        {...rest}
        disabled={rest.disabled || comingSoon}
        right={
          <CustomSwitch
            value={value}
            onValueChange={handleChange}
            disabled={rest.disabled}
            accessibilityLabel={rest.label}
            busy={busy}
          />
        }
      />
    </TouchableOpacity>
  );
};

export type SettingOption = {
  value: string;
  label: string;
  description?: string;
};

/**
 * Bottom-sheet option picker — the mobile shape of web's
 * `SettingDrawerSelect`. Same contract: current value, options with optional
 * descriptions, a check on the selected one.
 */
export const SettingsOptionModal: React.FC<{
  visible: boolean;
  onClose: () => void;
  title: string;
  value: string;
  options: SettingOption[];
  onSelect: (value: string) => void;
  maxHeight?: string;
}> = ({ visible, onClose, title, value, options, onSelect, maxHeight = '50%' }) => {
  // The modal draws outside the themed root, so its text would fall back to
  // white on System Light's pale sheet without the theme's variables here.
  const rootStyle = useThemeRootStyle();
  // A screen can hold several of these (Appearance has seven, the live player
  // has one) and they are almost always closed. GlassModal draws nothing
  // until first shown, so don't build the option rows before that either.
  const openedOnce = useOpenedOnce(visible);
  if (!openedOnce) return null;
  return (
  <GlassModal scrollable
    visible={visible}
    onClose={onClose}
    presentation="bottom"
    maxHeight={maxHeight}
    blurIntensity={30}
  >
    <View className="pb-4 pt-2" style={rootStyle}>
      {/* Inline dark values on purpose: the colour pass (libs/jsx/tone.js)
          turns them for System Light, which class colours missed on Android
          (labels came out white on the pale sheet in Global Chat). */}
      <Text className="text-xs text-center py-3 font-semibold" style={{ color: '#A1A1AA' }}>
        {title}
      </Text>
      {options.map((opt) => (
        <TouchableOpacity
          key={opt.value}
          onPress={() => {
            onSelect(opt.value);
            onClose();
          }}
          activeOpacity={0.7}
          className="flex-row items-center px-5 py-3.5"
        >
          <View className="flex-1">
            <Text className="text-[15px] font-medium" style={{ color: '#FFFFFF' }}>{opt.label}</Text>
            {opt.description ? (
              <Text className="text-xs mt-0.5" style={{ color: '#71717A' }}>{opt.description}</Text>
            ) : null}
          </View>
          {value === opt.value ? <Icon name="Check" size={18} color="#D4D4D8" /> : null}
        </TouchableOpacity>
      ))}
    </View>
  </GlassModal>
  );
};

