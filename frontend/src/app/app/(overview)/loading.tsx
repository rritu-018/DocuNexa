export default function AppLoading() {
  return (
    <div className="space-y-5">
      <div className="skeleton h-10 w-44 rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="skeleton h-56 rounded-xl" />
        <div className="skeleton h-56 rounded-xl" />
      </div>
      <div className="skeleton h-96 rounded-xl" />
    </div>
  );
}
