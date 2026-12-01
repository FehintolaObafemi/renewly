import { useEffect } from 'react';

const APP_NAME = 'Renewly';

/** Sets the browser tab title to "<title> · Renewly" while the calling screen is shown. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);
}
