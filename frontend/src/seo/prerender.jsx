import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import PublicPage from '../pages/public/PublicPage';

// Used only by the build (seo-plugin.js) to write each public page as ready HTML.
export const render = (page) =>
  renderToString(
    <StaticRouter location={page.path}>
      <PublicPage page={page} />
    </StaticRouter>
  );
