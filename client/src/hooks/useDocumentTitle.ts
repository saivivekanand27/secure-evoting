import { useEffect } from 'react';

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | SecureVote`;

    return () => {
      document.title = previousTitle;
    };
  }, [title]);
}
