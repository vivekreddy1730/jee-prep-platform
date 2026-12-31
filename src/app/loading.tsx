/** Shown instantly while a page's data loads, so every tap responds at once. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="loadbar" />
      <div className="aurora" aria-hidden="true" />
      <div className="mx-auto max-w-6xl px-4 py-5">
        <div className="skel mb-6 h-14 w-full" />
        <div className="skel mb-4 h-44 w-full rounded-3xl" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="skel h-40" />
            <div className="skel h-64" />
          </div>
          <div className="space-y-4">
            <div className="skel h-32" />
            <div className="skel h-48" />
          </div>
        </div>
      </div>
    </div>
  );
}
