import React from 'react';
import { appPath } from '../coco/paths';

interface CardLinkProps {
  to: string;
  onOpen: () => void;
  children: React.ReactNode;
}

/** A card's name as a real link: the keyboard, «open in a new tab» and search engines reach the page; a plain click stays in the app. */
export const CardLink: React.FC<CardLinkProps> = ({ to, onOpen, children }) => (
  <a
    href={appPath(to)}
    onClick={(e) => {
      e.stopPropagation(); // the card around it opens the same page
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      onOpen();
    }}
  >
    {children}
  </a>
);
