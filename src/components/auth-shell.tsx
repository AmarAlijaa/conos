export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <p className="mb-6 text-lg font-bold tracking-tight text-steel">ConOS</p>
      <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
      <div className="panel p-5">{children}</div>
    </main>
  );
}
