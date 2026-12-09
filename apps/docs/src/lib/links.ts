// Starlight does not add `base` to links written in frontmatter or markdown, so any internal link
// we write by hand goes through withBase(). The base itself lives only in astro.config.mjs.
export const withBase = (path: string) =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
