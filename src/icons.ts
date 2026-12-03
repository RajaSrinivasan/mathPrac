function icon(body: string): string {
  return `<svg viewBox="0 0 24 24" class="icon-svg" aria-hidden="true" focusable="false">${body}</svg>`;
}

export const micIcon = icon(
  `<path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm-5-3a5 5 0 0 0 4 4.9V19H9v2h6v-2h-2v-3.1a5 5 0 0 0 4-4.9h-2a3 3 0 0 1-6 0H7z"/>`,
);

export const stopIcon = icon(`<rect fill="currentColor" x="6" y="6" width="12" height="12" rx="2"/>`);

export const speakerIcon = icon(
  `<path fill="currentColor" d="M4 9h3.2L12 4.5v15L7.2 15H4V9zm10.2.2a4.5 4.5 0 0 1 0 5.6l1.4 1.2a6.5 6.5 0 0 0 0-8l-1.4 1.2z"/>`,
);

export const playIcon = icon(`<path fill="currentColor" d="M8 5.2v13.6L19 12 8 5.2z"/>`);

export const starIcon = icon(
  `<path fill="currentColor" d="M12 2.4l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 8.7l6-.8L12 2.4z"/>`,
);

export const houseIcon = icon(
  `<path fill="currentColor" d="M12 3.5 3 11h2v8h5.2v-5h3.6v5H19v-8h2L12 3.5z"/>`,
);

export const upIcon = icon(
  `<path fill="currentColor" d="M12 5l6 6h-4v8h-4v-8H6l6-6z"/>`,
);
