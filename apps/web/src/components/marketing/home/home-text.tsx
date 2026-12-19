import { createContext, useContext } from 'react';
import { HOME_DEFAULT } from '@/content/site/pages/home';

export type HomeText = typeof HOME_DEFAULT;

const HomeTextContext = createContext<HomeText>(HOME_DEFAULT);

/** Supplies the Home page's text (Website › Site content › Home page) to its sections. */
export const HomeTextProvider = HomeTextContext.Provider;

/** The Home page's text; the starting text outside a provider. */
export function useHomeText(): HomeText {
  return useContext(HomeTextContext);
}
