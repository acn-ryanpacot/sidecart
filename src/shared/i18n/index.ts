import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './en.json';

/** All user-facing strings live in translation files. English first. */
if (!i18next.isInitialized) {
  // eslint-disable-next-line import/no-named-as-default-member
  void i18next.use(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

export default i18next;
