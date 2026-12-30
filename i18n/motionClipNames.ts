import i18n from './index';

/** Clip names come from the library in English; these are the ones people have translated. */
const MOTION_CLIP_NAMES: Record<string, Record<string, string>> = {
  ku: {
    'Convertible Head Bob': 'Tevgera serê di otomobîla vekirî de',
    'Boutique Terrace Dance': 'Dansa terasa butikê',
    'Magenta Routine': 'Rûtîna Magenta',
    'Dance Duo': 'Cotê dansê',
    'Cash Stack Recast': 'Ji nû ve çêkirina komek pereyan',
    'Passenger Rap Session': 'Rapê di otomobîlê de',
    'Dynamic Studio Duo': 'Duya stûdyoyê ya çalak',
    'Studio Duo Exchange': 'Guherîna du kesên stûdyoyê',
  },
};

export const clipName = (name: string): string => MOTION_CLIP_NAMES[(i18n.language || '').split('-')[0]]?.[name] ?? name;
