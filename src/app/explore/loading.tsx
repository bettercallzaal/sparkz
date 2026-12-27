import "./explore.css";

export default function ExploreLoading() {
  return (
    // data-page-loading: the app does not save a page that has only got this far (useLastPage.ts).
    <main data-page-loading className="wallpage">
      <div className="wall-top">
        <div>
          <div className="skeleton h-20 w-4/5 rounded-2xl" />
          <div className="skeleton mt-6 h-[62px] w-full rounded-[20px]" />
        </div>
        <div className="skeleton h-60 w-60 rounded-[28px]" />
      </div>
      <div className="wall mt-6">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="skeleton aspect-square rounded-[22px]" />
        ))}
      </div>
    </main>
  );
}
