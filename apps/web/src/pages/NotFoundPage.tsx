/** An address the web app does not know (WEB-21 in specs/product/web.md). */
export function NotFoundPage({ path }: { path: string }) {
  return (
    <section>
      <h1>Page not found</h1>
      <p>There is no page at {path}.</p>
    </section>
  );
}
