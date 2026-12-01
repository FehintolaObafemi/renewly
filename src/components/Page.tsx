import type { ReactNode, Ref } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { mutedTextClass } from './styles';

interface PageProps {
  /** Shown as the page heading and in the browser tab. */
  title: string;
  description?: string;
  /** Buttons or links for the main actions, shown beside the heading. */
  actions?: ReactNode;
  /** Lets a screen move the keyboard focus to its heading, say after deleting a row. */
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}

/** The standard layout of a screen: a heading, a short description, then the content. */
export function Page({ title, description, actions, headingRef, children }: PageProps) {
  useDocumentTitle(title);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="rounded-sm text-2xl font-semibold tracking-tight md:text-3xl"
          >
            {title}
          </h1>
          {description ? <p className={`mt-1 ${mutedTextClass}`}>{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}
