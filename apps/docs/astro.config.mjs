import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// Served from GitHub Pages at https://pixel-jam.github.io/ar-design-system/
export default defineConfig({
  site: 'https://pixel-jam.github.io',
  base: '/ar-design-system',
  integrations: [
    starlight({
      title: 'AR Design System',
      description: 'Tokens, components and docs for the AR Design System.',
      // Order matters: the built tokens come first, then the docs styles that consume them.
      customCss: ['@ar/tokens/tokens.css', './src/styles/docs.css'],
      components: {
        // Light/dark switch that sets data-theme on <html>.
        ThemeSelect: './src/components/ThemeSwitch.astro',
      },
      sidebar: [
        { label: 'Foundations', items: [{ autogenerate: { directory: 'foundations' } }] },
        { label: 'Components', items: [{ autogenerate: { directory: 'components' } }] },
      ],
    }),
  ],
});
